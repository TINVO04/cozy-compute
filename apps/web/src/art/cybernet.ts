import { CYBERNET_COLS, CYBERNET_ROWS, CYBERNET_STATIONS, TILE, type CyberNetStation } from '@cozy/game-data';
import { shade } from './pixel';

export const CYBERNET_W = CYBERNET_COLS * TILE; // 640
export const CYBERNET_H = CYBERNET_ROWS * TILE; // 416

/** Re-exported 1:1 station layout coordinates for CyberNetScene wiring */
export const CYBERNET_STATION_LAYOUT: readonly CyberNetStation[] = CYBERNET_STATIONS;

export type CyberNetPose = 'cashier' | 'captain' | 'serving' | 'gaming' | 'streamer';

export interface CyberNetPerson {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  dialogue: string;
  badgeAccent?: number;
  avatarStyle: {
    hairColor: string;
    shirtColor: string;
    accentColor?: string;
    pose: CyberNetPose;
  };
}

export const CYBERNET_PEOPLE: CyberNetPerson[] = [
  {
    id: 'kien_quan_ly',
    name: 'Kiên Quản Lý',
    role: 'Quản Lý Quầy CSM',
    x: 114,
    y: 116,
    dialogue:
      'Chào mừng anh em tới Cyber Game HNT Trảng Dài! Toàn bộ dàn VIP & Pro chạy RTX 4070, màn 240Hz cong combat bao mượt. Nạp 50k tặng 20k, ghé quầy hoặc bấm thẳng vào máy ngồi chiến ngay nhé!',
    badgeAccent: 0x22d3ee,
    avatarStyle: {
      hairColor: '#111827',
      shirtColor: '#0284c7',
      accentColor: '#22d3ee',
      pose: 'cashier',
    },
  },
  {
    id: 'hung_doi_truong',
    name: 'Hùng Đội Trưởng',
    role: 'Tuyển Thủ HNT',
    x: 408,
    y: 116,
    dialogue:
      'Team HNT Trảng Dài vừa ôm cúp vô địch giải Biên Hòa 5v5 tối qua! Muốn thử phản xạ tay 240Hz thì bấm vào Bảng Xếp Hạng HNT bên cạnh anh làm ván rank liền đi!',
    badgeAccent: 0xfbbf24,
    avatarStyle: {
      hairColor: '#272947',
      shirtColor: '#1e293b',
      accentColor: '#fbbf24',
      pose: 'captain',
    },
  },
  {
    id: 'bao_staff',
    name: 'Bảo Staff',
    role: 'Phục Vụ Mì Trứng & Nước',
    x: 528,
    y: 116,
    dialogue:
      'Mì xào bò 2 trứng ốp la lòng đào và chai Sting dâu ướp lạnh buốt vừa ra lò đây ạ! Anh em cứ tập trung leo rank, đồ ăn nước uống Bảo bưng tới tận bàn 24/7!',
    badgeAccent: 0x34d399,
    avatarStyle: {
      hairColor: '#1e293b',
      shirtColor: '#059669',
      accentColor: '#34d399',
      pose: 'serving',
    },
  },
  {
    id: 'duy_ganh_team',
    name: 'Duy Gánh Team',
    role: 'Cao Thủ Rank Thách Đấu',
    x: 222,
    y: 206,
    dialogue:
      'Penta kill tới nơi rồi anh em ơi! Màn cong 240Hz bên VIP 02 bắt từng pha tốc biến mượt không rớt một khung hình, tối nay kéo chuỗi thắng lên Top 1 Biên Hòa luôn!',
    badgeAccent: 0x38bdf8,
    avatarStyle: {
      hairColor: '#334155',
      shirtColor: '#dc2626',
      accentColor: '#38bdf8',
      pose: 'gaming',
    },
  },
  {
    id: 'linh_streamer',
    name: 'Linh Streamer',
    role: 'Nữ Streamer Trảng Dài',
    x: 123,
    y: 308,
    dialogue:
      'Hello cả nhà yêu đang xem live từ phòng Stream 01 Cyber HNT nha! Đèn ring light siêu lung linh, mic thu âm trong veo, thả tim cổ vũ Linh leo Cao Thủ tối nay nào!',
    badgeAccent: 0xf472b6,
    avatarStyle: {
      hairColor: '#4c1d4b',
      shirtColor: '#ec4899',
      accentColor: '#f9a8d4',
      pose: 'streamer',
    },
  },
];

const INK = '#090d1a';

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

/** 1. Precision dark obsidian-navy tech tile floor with recessed cyan & magenta LED runner strips */
function paintTechFloor(ctx: CanvasRenderingContext2D) {
  // Base deep obsidian fill covering interior + open 4-tile south doorway
  r(ctx, '#090e1c', 0, 0, CYBERNET_W, CYBERNET_H);
  r(ctx, '#0b1120', TILE, 96, CYBERNET_W - TILE * 2, CYBERNET_H - 96 - TILE);
  r(ctx, '#0b1120', 8 * TILE, CYBERNET_H - TILE, 4 * TILE, TILE);

  // Precision interlocking tech tiles across walkable interior
  for (let row = 3; row < CYBERNET_ROWS; row++) {
    for (let col = 1; col < CYBERNET_COLS - 1; col++) {
      if (row === CYBERNET_ROWS - 1 && (col < 8 || col >= 12)) continue;
      const x = col * TILE;
      const y = row * TILE;
      const isAlt = (row + col) % 2 === 0;
      r(ctx, isAlt ? '#0c1324' : '#101a30', x, y, TILE, TILE);
      // Subtle top/left micro-bevel & crisp obsidian grout seam
      r(ctx, '#162440', x, y, TILE - 1, 1);
      r(ctx, '#142038', x, y, 1, TILE - 1);
      r(ctx, '#070b15', x, y + TILE - 1, TILE, 1);
      r(ctx, '#070b15', x + TILE - 1, y, 1, TILE);
      // Subtle dark-tech inset bevel lines
      r(ctx, 'rgba(30, 48, 84, 0.42)', x + 4, y + 4, TILE - 9, 1);
      r(ctx, 'rgba(30, 48, 84, 0.42)', x + 4, y + TILE - 6, TILE - 9, 1);
    }
  }

  // Metallic micro-pins at tile intersections
  for (let row = 4; row < CYBERNET_ROWS - 1; row++) {
    for (let col = 2; col < CYBERNET_COLS - 1; col++) {
      const ix = col * TILE;
      const iy = row * TILE;
      r(ctx, '#1d2d4e', ix - 1, iy - 1, 2, 2);
    }
  }

  // CENTRAL NEON ESPORTS RUNWAY (cols 8.5..11.5 => x: 272..368, y: 98..384)
  r(ctx, 'rgba(8, 15, 32, 0.65)', 276, 98, 88, 286);
  // Subtle glow halos along runway rails
  r(ctx, 'rgba(34, 211, 238, 0.14)', 273, 98, 6, 286);
  r(ctx, 'rgba(34, 211, 238, 0.14)', 361, 98, 6, 286);
  // Crisp electric cyan outer LED strips
  r(ctx, '#22d3ee', 275, 98, 2, 286);
  r(ctx, '#22d3ee', 363, 98, 2, 286);
  // Inner neon magenta accent trim rails
  r(ctx, 'rgba(232, 121, 249, 0.5)', 281, 102, 1, 278);
  r(ctx, 'rgba(232, 121, 249, 0.5)', 358, 102, 1, 278);

  // Subtle glowing esports runway chevron guides pointing north toward Championship Stage
  for (const cy of [132, 314, 344, 370]) {
    for (let i = 0; i < 8; i++) {
      r(ctx, 'rgba(34, 211, 238, 0.5)', 320 - i * 2 - 2, cy + i, 3, 2);
      r(ctx, 'rgba(34, 211, 238, 0.5)', 320 + i * 2, cy + i, 3, 2);
    }
    r(ctx, 'rgba(232, 121, 249, 0.55)', 318, cy + 2, 4, 2);
  }

  // Mid-runway glowing HNT Esports Arena floor crest (centered at x: 320, y: 232)
  r(ctx, 'rgba(34, 211, 238, 0.12)', 294, 214, 52, 36);
  r(ctx, '#22d3ee', 298, 214, 44, 1);
  r(ctx, '#22d3ee', 298, 249, 44, 1);
  r(ctx, '#e879f9', 294, 218, 1, 28);
  r(ctx, '#e879f9', 345, 218, 1, 28);
  // Diagonal diamond circuit accent inside center crest
  for (let d = 0; d < 12; d++) {
    r(ctx, 'rgba(34, 211, 238, 0.45)', 320 - d, 220 + d, 2, 1);
    r(ctx, 'rgba(34, 211, 238, 0.45)', 319 + d, 220 + d, 2, 1);
    r(ctx, 'rgba(232, 121, 249, 0.45)', 320 - d, 243 - d, 2, 1);
    r(ctx, 'rgba(232, 121, 249, 0.45)', 319 + d, 243 - d, 2, 1);
  }
  r(ctx, '#67e8f9', 318, 230, 4, 4);

  // RECESSED LED ZONE BORDERS framing VIP Wings (Cyan) & PRO/STREAM Wings (Magenta/Violet)
  const paintZoneFrame = (x: number, y: number, w: number, h: number, color: string, glow: string) => {
    r(ctx, glow, x, y, w, 3);
    r(ctx, glow, x, y + h - 3, w, 3);
    r(ctx, glow, x, y, 3, h);
    r(ctx, glow, x + w - 3, y, 3, h);
    r(ctx, color, x + 1, y + 1, w - 2, 1);
    r(ctx, color, x + 1, y + h - 2, w - 2, 1);
    r(ctx, color, x + 1, y + 1, 1, h - 2);
    r(ctx, color, x + w - 2, y + 1, 1, h - 2);
    // Bright corner L-node accents
    r(ctx, '#ffffff', x + 1, y + 1, 4, 1);
    r(ctx, '#ffffff', x + w - 5, y + 1, 4, 1);
    r(ctx, '#ffffff', x + 1, y + h - 2, 4, 1);
    r(ctx, '#ffffff', x + w - 5, y + h - 2, 4, 1);
  };

  // Upper VIP Wings (Electric Cyan LED inlay — cleanly clears high-DPI station labels!)
  paintZoneFrame(88, 146, 184, 62, 'rgba(34, 211, 238, 0.65)', 'rgba(34, 211, 238, 0.14)');
  paintZoneFrame(368, 146, 184, 62, 'rgba(34, 211, 238, 0.65)', 'rgba(34, 211, 238, 0.14)');
  // Lower Pro + Streamer Wings (Neon Magenta/Violet LED inlay)
  paintZoneFrame(88, 250, 184, 62, 'rgba(232, 121, 249, 0.62)', 'rgba(232, 121, 249, 0.14)');
  paintZoneFrame(368, 250, 184, 62, 'rgba(232, 121, 249, 0.62)', 'rgba(232, 121, 249, 0.14)');

  // Subtle recessed baseboard LED line framing the outer walkways
  r(ctx, 'rgba(34, 211, 238, 0.25)', 36, 102, 236, 1);
  r(ctx, 'rgba(34, 211, 238, 0.25)', 368, 102, 236, 1);
  r(ctx, 'rgba(34, 211, 238, 0.2)', 36, 102, 1, 240);
  r(ctx, 'rgba(34, 211, 238, 0.2)', 603, 102, 1, 240);
}

/** 2. Soft monitor, stage & RGB pillar ambient light reflections on dark floor tiles */
function paintAmbientLightPools(ctx: CanvasRenderingContext2D) {
  const addPool = (cx: number, cy: number, radius: number, rgbaInner: string, rgbaOuter: string) => {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    grad.addColorStop(0, rgbaInner);
    grad.addColorStop(1, rgbaOuter);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // Monitor light pools projected onto the dark floor right in front of each gaming bank
  for (const st of CYBERNET_STATIONS) {
    const isStream = st.tier === 'stream';
    const isVip = st.tier === 'vip';
    addPool(
      st.x,
      st.rect.y + 28,
      isVip ? 44 : 34,
      isStream
        ? 'rgba(244, 114, 182, 0.16)'
        : isVip
          ? 'rgba(34, 211, 238, 0.15)'
          : 'rgba(168, 85, 247, 0.14)',
      'rgba(0, 0, 0, 0)',
    );
  }

  // Championship Stage warm gold & cyan spill onto top central runway
  addPool(320, 112, 82, 'rgba(34, 211, 238, 0.16)', 'rgba(0, 0, 0, 0)');
  addPool(230, 108, 42, 'rgba(251, 191, 36, 0.12)', 'rgba(0, 0, 0, 0)');
  addPool(410, 108, 42, 'rgba(232, 121, 249, 0.12)', 'rgba(0, 0, 0, 0)');

  // Wall RGB light pillar spills onto West & East outer walkways
  for (const [py, color] of [
    [92, 'rgba(34, 211, 238, 0.14)'],
    [220, 'rgba(232, 121, 249, 0.14)'],
    [340, 'rgba(34, 211, 238, 0.14)'],
  ] as const) {
    addPool(44, py, 36, color, 'rgba(0, 0, 0, 0)');
    addPool(596, py, 36, color, 'rgba(0, 0, 0, 0)');
  }
}

/** 3. Acoustic foam back wall, glowing RGB dado bar, and 3 crisp signage frames */
function paintBackWall(ctx: CanvasRenderingContext2D) {
  // Deep dark matte wall core (y: 0..56)
  r(ctx, '#060a14', 0, 0, CYBERNET_W, 56);
  // Brushed dark-titanium ceiling truss beam (y: 0..5)
  r(ctx, '#162036', 4, 0, CYBERNET_W - 8, 5);
  r(ctx, '#334155', 8, 1, CYBERNET_W - 16, 1);
  r(ctx, 'rgba(34, 211, 238, 0.5)', 8, 4, CYBERNET_W - 16, 1);

  // Soundproof acoustic foam panels across upper back wall (y: 5..42)
  r(ctx, '#0c1324', 8, 5, CYBERNET_W - 16, 37);
  for (let x = 12; x < CYBERNET_W - 16; x += 24) {
    r(ctx, '#121d35', x, 7, 20, 33);
    r(ctx, '#182645', x + 2, 9, 16, 29);
    // Subtle horizontal acoustic ribs
    for (let ry = 12; ry < 36; ry += 6) {
      r(ctx, '#0d1528', x + 3, ry, 14, 2);
    }
  }

  // Horizontal glowing RGB neon dado rail (y: 42..45)
  r(ctx, '#0f172a', 8, 42, CYBERNET_W - 16, 4);
  r(ctx, '#22d3ee', 12, 43, 186, 2);
  r(ctx, '#e879f9', 202, 43, 236, 2);
  r(ctx, '#22d3ee', 442, 43, 186, 2);

  // Lower dark metallic backsplash behind counters (y: 46..58)
  r(ctx, '#0b1222', 28, 46, CYBERNET_W - 56, 12);
  for (let tx = 32; tx < CYBERNET_W - 32; tx += 16) {
    r(ctx, '#152038', tx, 46, 1, 12);
  }

  // 3A. CENTER NEON ESPORTS MARQUEE FRAME (x: 164..476, y: 6..40, w: 312, h: 34)
  r(ctx, 'rgba(2, 6, 23, 0.65)', 166, 40, 310, 3); // drop shadow
  r(ctx, '#020617', 164, 6, 312, 34); // obsidian chassis
  r(ctx, '#0e172a', 166, 8, 308, 30); // inner glossy screen
  r(ctx, '#070d1d', 168, 10, 304, 26); // deep dark text canvas
  // Top glowing electric cyan neon tube & bottom glowing neon magenta tube
  r(ctx, '#22d3ee', 164, 6, 312, 2);
  r(ctx, '#a5f3fc', 176, 6, 288, 1);
  r(ctx, '#e879f9', 164, 38, 312, 2);
  r(ctx, '#fae8ff', 176, 39, 288, 1);
  // Vertical cyber-bevel side brackets
  r(ctx, '#22d3ee', 164, 6, 2, 16);
  r(ctx, '#e879f9', 164, 22, 2, 18);
  r(ctx, '#22d3ee', 474, 6, 2, 16);
  r(ctx, '#e879f9', 474, 22, 2, 18);
  // Subtle metallic corner bolts
  for (const [bx, by] of [
    [169, 11],
    [468, 11],
    [169, 32],
    [468, 32],
  ] as const) {
    r(ctx, '#38bdf8', bx, by, 3, 2);
  }
  // Twin glowing overhead micro-spotlights flanking the main marquee
  for (const sx of [157, 483]) {
    oval(ctx, 'rgba(34, 211, 238, 0.25)', sx, 22, 6, 10);
    r(ctx, '#1e293b', sx - 2, 10, 4, 24);
    r(ctx, '#22d3ee', sx - 1, 12, 2, 20);
    r(ctx, '#ffffff', sx, 15, 1, 14);
  }

  // 3B. LEFT UPPER BACK WALL — GLOWING GOLD PROMO FRAME (x: 36..148, y: 8..38, w: 112, h: 30)
  r(ctx, 'rgba(2, 6, 23, 0.55)', 38, 38, 110, 3);
  r(ctx, '#78350f', 36, 8, 112, 30);
  r(ctx, '#f59e0b', 37, 9, 110, 28); // vivid gold neon border
  r(ctx, '#090e1c', 39, 11, 106, 24); // dark high-contrast promo display
  r(ctx, '#fbbf24', 41, 12, 102, 1); // subtle top inner gleam
  r(ctx, '#d97706', 41, 33, 102, 1);
  // Tiny corner pixel gold diamonds
  r(ctx, '#fde047', 41, 14, 3, 3);
  r(ctx, '#fde047', 140, 14, 3, 3);

  // 3C. RIGHT UPPER BACK WALL — PANTRY NEON MENU FRAME (x: 492..604, y: 8..38, w: 112, h: 30)
  r(ctx, 'rgba(2, 6, 23, 0.55)', 494, 38, 110, 3);
  r(ctx, '#7f1d1d', 492, 8, 112, 30);
  r(ctx, '#ef4444', 493, 9, 110, 14); // crimson top rim (Sting red)
  r(ctx, '#22d3ee', 493, 23, 110, 14); // icy cyan bottom rim (cold drinks)
  r(ctx, '#090e1c', 495, 11, 106, 24); // dark high-contrast display
  // Tiny corner neon pixel accents
  r(ctx, '#f87171', 497, 14, 3, 3);
  r(ctx, '#67e8f9', 596, 14, 3, 3);
  // Note: High-DPI crisp Vietnamese signage text for all 3 back-wall boards is overlaid in CyberNetScene at resolution 3
}

/** 4. Continuous 3-Zone Service Counter & Esports Championship Stage (x: 32..608, y: 46..96) */
function paintServiceStageCounter(ctx: CanvasRenderingContext2D) {
  // Continuous grounded shadow & glowing under-counter RGB LED floor reflection
  r(ctx, 'rgba(2, 6, 23, 0.55)', 32, 96, 576, 5);
  r(ctx, 'rgba(34, 211, 238, 0.25)', 36, 95, 160, 3);
  r(ctx, 'rgba(232, 121, 249, 0.3)', 204, 95, 232, 3);
  r(ctx, 'rgba(34, 211, 238, 0.25)', 444, 95, 160, 3);

  // Base continuous counter hull (x: 32..608, y: 56..96)
  r(ctx, '#0f172a', 32, 56, 576, 40);
  r(ctx, '#1e293b', 34, 58, 572, 24); // brushed dark-slate countertop
  r(ctx, '#334155', 34, 58, 572, 3); // top rim specular
  r(ctx, '#0b1120', 34, 80, 572, 2); // counter lip bevel shadow

  // Front facade with vertical dark-titanium acoustic slats & recessed LED kickplate (y: 82..96)
  r(ctx, '#0b1222', 32, 82, 576, 14);
  for (let sx = 36; sx < 604; sx += 8) {
    r(ctx, '#18243d', sx, 83, 5, 10);
    r(ctx, '#243556', sx, 83, 1, 10);
  }
  // Glowing LED kickplate strip along bottom edge
  r(ctx, '#22d3ee', 34, 93, 162, 2);
  r(ctx, '#e879f9', 204, 93, 232, 2);
  r(ctx, '#22d3ee', 444, 93, 162, 2);

  // Sleek metallic zone dividers (Left: 32..198, Center Stage: 202..438, Right: 442..608)
  for (const dx of [198, 439]) {
    r(ctx, '#475569', dx, 54, 4, 42);
    r(ctx, '#22d3ee', dx + 1, 56, 2, 38);
  }

  // =========================================================================
  // ZONE 1 (LEFT, cols 1..6, x: 32..198): QUẦY THU NGÂN CSM
  // =========================================================================

  // 1a. Dual Illuminated CSM Admin Monitors (x: 40..108, y: 51..77)
  // Left Admin Screen: Live 10-PC CyberNet room map grid!
  r(ctx, '#020617', 40, 51, 33, 21);
  r(ctx, '#0f172a', 42, 53, 29, 17);
  r(ctx, '#22d3ee', 43, 54, 27, 2); // CSM title bar
  // Tiny live occupied/free PC status dots (2 rows!)
  for (let i = 0; i < 4; i++) {
    r(ctx, i === 1 ? '#f43f5e' : '#22c55e', 44 + i * 6, 58, 4, 3);
    r(ctx, i === 0 ? '#f472b6' : '#38bdf8', 44 + i * 6, 63, 4, 3);
  }
  r(ctx, '#475569', 54, 72, 5, 4); // stand
  r(ctx, '#334155', 49, 75, 15, 2);

  // Right Admin Screen: Top-up billing & revenue chart
  r(ctx, '#020617', 76, 51, 32, 21);
  r(ctx, '#0c1e38', 78, 53, 28, 17);
  r(ctx, '#f59e0b', 79, 54, 26, 2); // billing header
  r(ctx, '#22c55e', 80, 64, 4, 4);
  r(ctx, '#22d3ee', 86, 61, 4, 7);
  r(ctx, '#e879f9', 92, 59, 4, 9);
  r(ctx, '#fbbf24', 98, 57, 4, 11);
  r(ctx, '#475569', 89, 72, 5, 4);
  r(ctx, '#334155', 84, 75, 15, 2);

  // 1b. Dual Chrome RGB Gaming Headset Stands (x: 114..150, y: 52..77)
  for (const [hx, accent] of [
    [116, '#22d3ee'],
    [134, '#e879f9'],
  ] as const) {
    r(ctx, '#475569', hx + 5, 55, 2, 20); // chrome stand pillar
    r(ctx, '#334155', hx + 1, 74, 10, 3); // stand base
    r(ctx, accent, hx + 2, 75, 8, 1); // RGB base rim
    // Over-ear RGB headset resting cleanly on stand
    r(ctx, '#090d1a', hx + 1, 52, 10, 4);
    r(ctx, accent, hx + 2, 53, 8, 2); // glowing headband
    r(ctx, '#090d1a', hx, 56, 4, 9);
    r(ctx, '#090d1a', hx + 8, 56, 4, 9);
    r(ctx, accent, hx + 1, 58, 2, 5); // glowing left earcup
    r(ctx, accent, hx + 9, 58, 2, 5); // glowing right earcup
  }

  // 1c. POS Receipt Printer, Cash Drawer & Fanned VIP Member Keycards (x: 155..192, y: 58..78)
  r(ctx, '#0f172a', 156, 61, 16, 15); // POS terminal
  r(ctx, '#334155', 158, 63, 12, 8);
  r(ctx, '#22c55e', 160, 65, 8, 3); // glowing green OK display
  r(ctx, '#f8fafc', 160, 56, 8, 6); // printed receipt paper peeking out
  r(ctx, '#94a3b8', 161, 58, 6, 1);
  // Fanned glowing cyan & gold VIP Member Keycards
  r(ctx, '#0284c7', 176, 65, 11, 7);
  r(ctx, '#38bdf8', 177, 66, 9, 2);
  r(ctx, '#f59e0b', 180, 69, 11, 7);
  r(ctx, '#fef08a', 181, 70, 9, 2);
  // Front counter CSM cyan glow bar
  r(ctx, '#082f49', 48, 86, 134, 4);
  r(ctx, '#22d3ee', 52, 87, 126, 2);

  // =========================================================================
  // ZONE 2 (CENTER, x: 202..438): SÂN KHẤU & CÚP VÔ ĐỊCH HNT
  // =========================================================================
  // Raised obsidian Esports Trophy Stage surface
  r(ctx, '#0d152a', 202, 52, 236, 30);
  r(ctx, '#1c2847', 204, 54, 232, 26);
  r(ctx, '#e879f9', 204, 80, 232, 2); // magenta glowing stage deck edge
  // Front stage spotlight accents
  for (const ux of [224, 276, 320, 364, 416]) {
    r(ctx, '#fbbf24', ux - 4, 86, 8, 3);
    r(ctx, '#fef08a', ux - 2, 87, 4, 1);
  }

  // 2a. Left Illuminated Glass Trophy Case — Golden HNT Championship Cup (x: 208..248, y: 46..82)
  r(ctx, '#334155', 208, 46, 40, 36); // aluminum frame
  r(ctx, '#0e7490', 209, 47, 38, 34); // cyan glass edge
  r(ctx, '#132645', 211, 49, 34, 30); // dark display interior
  r(ctx, 'rgba(251, 191, 36, 0.2)', 211, 49, 34, 22); // warm golden spotlight inside case
  r(ctx, '#fef08a', 216, 49, 24, 2); // top warm display LED
  // Velvet pedestal base
  r(ctx, '#7f1d1d', 216, 72, 24, 6);
  r(ctx, '#dc2626', 218, 72, 20, 3);
  // Golden HNT Championship Cup!
  r(ctx, '#b45309', 221, 55, 14, 11); // cup body outline
  r(ctx, '#f59e0b', 222, 55, 12, 10); // rich gold bowl
  r(ctx, '#fde047', 224, 56, 4, 7); // glossy highlight
  r(ctx, '#f59e0b', 218, 57, 3, 5); // left handle
  r(ctx, '#f59e0b', 235, 57, 3, 5); // right handle
  r(ctx, '#d97706', 226, 65, 4, 5); // stem
  r(ctx, '#fbbf24', 222, 69, 12, 3); // cup foot
  // Subtle glass reflection streaks
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.28)', 212 + i * 2, 50 + i * 3, 2, 2);
  }

  // 2b. Center Live Esports Ranking Screen (x: 254..386, y: 46..82, w: 132 centered at x=320!)
  r(ctx, '#020617', 254, 46, 132, 36); // sleek screen frame
  r(ctx, '#22d3ee', 255, 47, 130, 34); // glowing cyan outer trim
  r(ctx, '#070e1f', 257, 49, 126, 30); // dark esports jumbotron canvas
  r(ctx, '#1e1b4b', 257, 49, 126, 11); // header band (high-DPI Phaser title overlays cleanly!)
  r(ctx, '#fbbf24', 257, 60, 126, 1); // gold divider line
  // Subtle pixel animated-style live telemetry bars along bottom of leaderboard screen
  for (let b = 0; b < 18; b++) {
    const bh = 2 + ((b * 5 + 3) % 4);
    const bc = b % 3 === 0 ? '#22d3ee' : b % 3 === 1 ? '#e879f9' : '#fbbf24';
    r(ctx, bc, 263 + b * 6, 78 - bh, 4, bh);
  }

  // 2c. Right Illuminated Glass MVP Shield & HNT Team Pennant Case (x: 392..432, y: 46..82)
  r(ctx, '#334155', 392, 46, 40, 36);
  r(ctx, '#a21caf', 393, 47, 38, 34); // magenta glass edge
  r(ctx, '#171a38', 395, 49, 34, 30);
  r(ctx, 'rgba(232, 121, 249, 0.2)', 395, 49, 34, 22);
  r(ctx, '#f0abfc', 400, 49, 24, 2); // top neon LED
  // Velvet pedestal
  r(ctx, '#1e3a8a', 400, 72, 24, 6);
  r(ctx, '#3b82f6', 402, 72, 20, 3);
  // Gleaming Silver-Cyan MVP Esports Shield + HNT Team Pennant
  r(ctx, '#0284c7', 405, 55, 14, 14);
  r(ctx, '#e0f2fe', 407, 57, 10, 10);
  r(ctx, '#22d3ee', 409, 59, 6, 6);
  r(ctx, '#fbbf24', 411, 61, 2, 2); // MVP star core
  // Mini crimson/cyan team banner hanging beside shield inside case
  r(ctx, '#dc2626', 421, 53, 6, 14);
  r(ctx, '#22d3ee', 422, 55, 4, 4);
  r(ctx, '#fde047', 423, 61, 2, 4);
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.25)', 396 + i * 2, 50 + i * 3, 2, 2);
  }

  // =========================================================================
  // ZONE 3 (RIGHT, cols 14..19, x: 442..608): QUẦY MÌ TRỨNG & TỦ NƯỚC TĂNG LỰC
  // =========================================================================

  // 3a. Illuminated Glass Beverage Fridge packed with Sting, Monster & RedBull (x: 446..514, y: 46..86)
  r(ctx, '#334155', 446, 46, 68, 40); // brushed silver-slate housing
  r(ctx, '#0284c7', 447, 47, 66, 38); // crisp icy frame
  r(ctx, '#0c2745', 449, 49, 62, 34); // chilled interior backlight
  r(ctx, 'rgba(56, 189, 248, 0.25)', 449, 49, 62, 34);
  r(ctx, '#e0f2fe', 451, 49, 58, 2); // top bright white fridge LED strip
  // 3 chrome shelf bars
  r(ctx, '#94a3b8', 450, 60, 60, 1);
  r(ctx, '#94a3b8', 450, 71, 60, 1);
  r(ctx, '#94a3b8', 450, 81, 60, 1);
  // Shelf 1: 6 vivid Red Sting Dâu bottles
  for (let i = 0; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#ffffff', bx + 2, 51, 2, 2); // cap
    r(ctx, '#ef4444', bx, 53, 6, 7); // red bottle
    r(ctx, '#fbbf24', bx + 1, 55, 4, 2); // golden Sting label
    r(ctx, '#fca5a5', bx + 1, 53, 1, 6); // glass highlight
  }
  // Shelf 2: 6 electric-green Monster Energy cans
  for (let i = 0; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#cbd5e1', bx + 1, 62, 4, 1); // aluminum top
    r(ctx, '#0f172a', bx, 63, 6, 8); // black can
    r(ctx, '#22c55e', bx + 1, 64, 4, 5); // glowing neon green M emblem
    r(ctx, '#86efac', bx + 2, 65, 2, 3);
  }
  // Shelf 3: 6 golden-blue RedBull / Bò Húc cans
  for (let i = 0; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#facc15', bx, 73, 6, 8); // gold can
    r(ctx, '#2563eb', bx + 3, 73, 3, 8); // cobalt half
    r(ctx, '#ef4444', bx + 2, 76, 2, 2); // red bull emblem
  }
  // Diagonal glass reflection streaks on fridge door
  for (let i = 0; i < 12; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.34)', 451 + i * 2, 50 + i * 2.5, 3, 2);
    r(ctx, 'rgba(255, 255, 255, 0.2)', 484 + i, 50 + i * 2.5, 2, 2);
  }
  // Fridge vertical handle
  r(ctx, '#e2e8f0', 511, 56, 2, 20);

  // 3b. Steaming Induction Noodle Cooker (x: 520..556, y: 56..82)
  r(ctx, '#090d1a', 521, 58, 34, 22); // black glass induction plate
  r(ctx, '#334155', 522, 59, 32, 20);
  r(ctx, '#0f172a', 524, 60, 28, 17);
  // Glowing red induction heating ring under bubbling noodle pot
  oval(ctx, '#dc2626', 538, 69, 12, 8);
  oval(ctx, '#94a3b8', 538, 68, 11, 7); // gleaming stainless pot rim
  oval(ctx, '#e2e8f0', 538, 68, 10, 6);
  oval(ctx, '#d97706', 538, 68, 8, 5); // rich golden noodle broth
  oval(ctx, '#f59e0b', 538, 68, 6, 4); // wavy ramen noodles
  r(ctx, '#fef08a', 535, 67, 3, 2); // egg yolk highlight
  r(ctx, '#22c55e', 540, 66, 3, 2); // chopped green scallions
  r(ctx, '#ef4444', 539, 70, 3, 2); // chili/sausage bits
  // Pot side handles
  r(ctx, '#64748b', 524, 67, 3, 3);
  r(ctx, '#64748b', 549, 67, 3, 3);
  // Glowing warm stove readout bar on front facade
  r(ctx, '#450a0a', 522, 86, 74, 4);
  r(ctx, '#f97316', 525, 87, 36, 2);
  r(ctx, '#ef4444', 565, 87, 28, 2);

  // 3c. Freshly Plated Mì Xào Trứng Ốp La Xúc Xích (x: 558..580, y: 60..77)
  oval(ctx, '#475569', 569, 70, 10, 7);
  oval(ctx, '#ffffff', 569, 69, 10, 6); // crisp white noodle bowl
  oval(ctx, '#ea580c', 569, 69, 8, 4); // fried noodles
  r(ctx, '#ffffff', 565, 67, 6, 4); // fried egg white
  r(ctx, '#facc15', 566, 68, 4, 2); // sunny-side-up yolk!
  r(ctx, '#ef4444', 572, 68, 3, 3); // sausage slice
  r(ctx, '#22c55e', 569, 71, 4, 1); // scallion garnish

  // 3d. Stacked Ceramic Noodle Bowls & Snack Jars (x: 583..604, y: 56..80)
  for (let b = 0; b < 3; b++) {
    const by = 74 - b * 4;
    oval(ctx, '#94a3b8', 591, by + 1, 7, 3);
    oval(ctx, '#ffffff', 591, by, 7, 3);
    r(ctx, '#ef4444', 587, by, 8, 1); // red rim stripe
  }
  // Snack & chili jars tucked on far right edge
  r(ctx, '#f59e0b', 599, 61, 6, 9); // crispy snack jar
  r(ctx, '#ef4444', 600, 60, 4, 2);
  r(ctx, '#dc2626', 599, 72, 6, 7); // satay chili jar
  r(ctx, '#ffffff', 600, 71, 4, 2);
}

/** 5. All 4 Perimeter Acoustic Walls, Vertical RGB Light Pillars, Framed Esports Posters & South Exit Mat */
function paintPerimeterWalls(ctx: CanvasRenderingContext2D) {
  // LEFT & RIGHT ACOUSTIC SIDE WALLS (x: 0..32 and x: 608..640, y: 56..384)
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? 0 : CYBERNET_W - TILE;
    // Outer structural steel shell
    r(ctx, '#060a14', x, 56, TILE, CYBERNET_H - 56);
    // Soundproof dark slate acoustic wall core
    r(ctx, '#111a2e', x + 3, 56, 26, 328);
    // Metallic interior molding edge
    r(ctx, '#1e293b', side === 'left' ? x + 26 : x + 2, 56, 4, 328);
    r(ctx, '#334155', side === 'left' ? x + 29 : x + 2, 56, 1, 328);

    // Textured acoustic foam panels running vertically
    for (let py = 62; py < 376; py += 26) {
      r(ctx, '#17233d', x + 6, py, 18, 22);
      r(ctx, '#0e1628', x + 8, py + 2, 14, 18);
      r(ctx, '#1d2d4e', x + 9, py + 5, 12, 2);
      r(ctx, '#1d2d4e', x + 9, py + 11, 12, 2);
      r(ctx, '#1d2d4e', x + 9, py + 17, 12, 2);
    }

    // 3 GLOWING VERTICAL CYAN & MAGENTA RGB LIGHT PILLARS per side wall
    const pillars: [number, string, string, string][] = [
      [66, '#22d3ee', '#a5f3fc', 'rgba(34, 211, 238, 0.25)'],
      [194, '#e879f9', '#fae8ff', 'rgba(232, 121, 249, 0.25)'],
      [314, '#22d3ee', '#a5f3fc', 'rgba(34, 211, 238, 0.25)'],
    ];
    for (const [py, mainC, coreC, haloC] of pillars) {
      const lx = side === 'left' ? x + 22 : x + 6;
      r(ctx, haloC, lx - 3, py - 2, 10, 56);
      r(ctx, '#090d1a', lx - 1, py, 6, 52);
      r(ctx, mainC, lx, py + 1, 4, 50);
      r(ctx, coreC, lx + 1, py + 3, 2, 46);
    }

    // 2 FRAMED PIXEL ESPORTS POSTERS per side wall (y: 130..180 & y: 256..304)
    const posterX = side === 'left' ? x + 5 : x + 7;
    if (side === 'left') {
      // Poster 1 (Upper Left): "HNT CUP" Golden Championship Poster
      r(ctx, '#020617', posterX, 130, 20, 50);
      r(ctx, '#f59e0b', posterX + 1, 131, 18, 48);
      r(ctx, '#1e1b4b', posterX + 2, 132, 16, 46);
      r(ctx, '#22d3ee', posterX + 3, 134, 14, 4); // top cyber bar
      // Mini golden pixel trophy graphic
      r(ctx, '#fbbf24', posterX + 6, 144, 8, 9);
      r(ctx, '#fef08a', posterX + 7, 145, 3, 6);
      r(ctx, '#f59e0b', posterX + 4, 146, 2, 4);
      r(ctx, '#f59e0b', posterX + 14, 146, 2, 4);
      r(ctx, '#d97706', posterX + 9, 153, 2, 5);
      r(ctx, '#fbbf24', posterX + 6, 158, 8, 3);
      r(ctx, '#e879f9', posterX + 4, 167, 12, 2);
      r(ctx, '#38bdf8', posterX + 5, 172, 10, 2);

      // Poster 2 (Lower Left): "240Hz" Electric Cyan Speed-Wave Poster
      r(ctx, '#020617', posterX, 256, 20, 48);
      r(ctx, '#22d3ee', posterX + 1, 257, 18, 46);
      r(ctx, '#082f49', posterX + 2, 258, 16, 44);
      // Electric lightning bolt emblem
      r(ctx, '#67e8f9', posterX + 10, 263, 4, 6);
      r(ctx, '#ffffff', posterX + 8, 269, 6, 4);
      r(ctx, '#22d3ee', posterX + 6, 273, 8, 4);
      r(ctx, '#67e8f9', posterX + 8, 277, 4, 8);
      r(ctx, '#e879f9', posterX + 4, 290, 12, 2);
      r(ctx, '#fef08a', posterX + 5, 295, 10, 2);
    } else {
      // Poster 3 (Upper Right): "RTX 4070" Emerald-Cyan GPU Graphics Poster
      r(ctx, '#020617', posterX, 130, 20, 50);
      r(ctx, '#10b981', posterX + 1, 131, 18, 48);
      r(ctx, '#061a1c', posterX + 2, 132, 16, 46);
      r(ctx, '#22c55e', posterX + 3, 134, 14, 4);
      // Dual GPU cooling fan graphic
      r(ctx, '#1e293b', posterX + 4, 143, 12, 22);
      oval(ctx, '#22c55e', posterX + 10, 149, 4, 4);
      oval(ctx, '#061a1c', posterX + 10, 149, 2, 2);
      oval(ctx, '#22d3ee', posterX + 10, 159, 4, 4);
      oval(ctx, '#061a1c', posterX + 10, 159, 2, 2);
      r(ctx, '#86efac', posterX + 4, 170, 12, 2);
      r(ctx, '#38bdf8', posterX + 6, 174, 8, 2);

      // Poster 4 (Lower Right): "5V5 PRO" Magenta-Cyan Arena Crest Poster
      r(ctx, '#020617', posterX, 256, 20, 48);
      r(ctx, '#e879f9', posterX + 1, 257, 18, 46);
      r(ctx, '#1e1038', posterX + 2, 258, 16, 44);
      // Crossed esports arena emblem
      r(ctx, '#22d3ee', posterX + 5, 265, 10, 14);
      r(ctx, '#f472b6', posterX + 7, 267, 6, 10);
      r(ctx, '#fef08a', posterX + 9, 269, 2, 6);
      r(ctx, '#22d3ee', posterX + 4, 286, 12, 2);
      r(ctx, '#f0abfc', posterX + 5, 291, 10, 3);
    }
  }

  // BOTTOM STREET-FRONT DARK GLASS WALLS (Left wing: x 0..256, Right wing: x 384..640, y: 384..416)
  const bottomY = (CYBERNET_ROWS - 1) * TILE; // 384
  const wings: [number, number][] = [
    [0, 8 * TILE], // 0..256
    [12 * TILE, 8 * TILE], // 384..640
  ];
  for (const [wx, ww] of wings) {
    r(ctx, '#060a14', wx, bottomY, ww, TILE);
    r(ctx, '#162036', wx + 2, bottomY + 2, ww - 4, 24);
    r(ctx, '#22d3ee', wx + 4, bottomY + 2, ww - 8, 2); // sleek top cyan LED window sill
    r(ctx, '#0c1324', wx + 4, bottomY + 4, ww - 8, 20);
    r(ctx, '#04070e', wx + 2, bottomY + 26, ww - 4, 6); // heavy street curb threshold

    // 2 Dark Tinted Street-Front Glass Windows per wing reflecting Biên Hòa neon street glow
    const winStart = wx === 0 ? 44 : 422;
    for (let i = 0; i < 2; i++) {
      const gx = winStart + i * 94;
      r(ctx, '#334155', gx, bottomY + 6, 78, 16);
      r(ctx, '#091529', gx + 2, bottomY + 8, 74, 12);
      // Subtle exterior Trảng Dài night-street reflections (cool cyan, warm gold, soft pink)
      r(ctx, 'rgba(34, 211, 238, 0.28)', gx + 6, bottomY + 9, 24, 3);
      r(ctx, 'rgba(232, 121, 249, 0.24)', gx + 42, bottomY + 10, 20, 3);
      r(ctx, 'rgba(251, 191, 36, 0.2)', gx + 20, bottomY + 15, 30, 2);
      // Glass mullions
      r(ctx, '#1e293b', gx + 26, bottomY + 8, 2, 12);
      r(ctx, '#1e293b', gx + 52, bottomY + 8, 2, 12);
    }
  }

  // Glowing Neon Entrance Doorposts flanking the 4-tile south doorway (x: 256..384)
  r(ctx, '#22d3ee', 252, bottomY, 4, TILE);
  r(ctx, '#a5f3fc', 253, bottomY + 2, 2, TILE - 4);
  r(ctx, '#22d3ee', 384, bottomY, 4, TILE);
  r(ctx, '#a5f3fc', 385, bottomY + 2, 2, TILE - 4);

  // Subtle floor shadow directly north of bottom walls
  r(ctx, 'rgba(2, 6, 23, 0.38)', 32, bottomY - 3, 224, 3);
  r(ctx, 'rgba(2, 6, 23, 0.38)', 384, bottomY - 3, 224, 3);

  // CRISP SOUTH ENTRANCE MAT centered at cols 8.5..11.5 (x: 266..374, y: 387..413)
  r(ctx, 'rgba(34, 211, 238, 0.2)', 264, 385, 112, 30);
  r(ctx, '#020617', 266, 387, 108, 26);
  r(ctx, '#22d3ee', 267, 388, 106, 24); // vivid cyan neon outer border
  r(ctx, '#0b1428', 269, 390, 102, 20); // sleek obsidian mat surface
  r(ctx, '#0284c7', 271, 392, 98, 1); // subtle inner top line
  r(ctx, '#0284c7', 271, 407, 98, 1); // subtle inner bottom line
  // Subtle carbon weave texture & magenta corner LEDs
  for (let mx = 274; mx < 366; mx += 10) {
    r(ctx, 'rgba(34, 211, 238, 0.08)', mx, 393, 3, 14);
  }
  for (const [cx, cy] of [
    [271, 392],
    [366, 392],
    [271, 405],
    [366, 405],
  ] as const) {
    r(ctx, '#e879f9', cx, cy, 3, 3);
  }
  // Note: High-DPI crisp "↓ LỐI RA THỊ TRẤN" is overlaid in CyberNetScene at depth -9
}

/** 6. Paints one detailed RGB Gaming PC Station strictly inside its 1:1 blocker rect */
function paintGamingStation(ctx: CanvasRenderingContext2D, st: CyberNetStation, idx: number) {
  const { x, y, w, h } = st.rect;
  const isVip = st.tier === 'vip';
  const isStream = st.tier === 'stream';

  // Grounded contact shadow beneath desk & chair
  r(ctx, 'rgba(2, 6, 23, 0.6)', x + 1, y + 22, w - 2, 5);
  r(ctx, 'rgba(2, 6, 23, 0.45)', x + Math.floor(w / 2) - 12, y + h - 3, 24, 4);

  // Desk outer carbon frame & beveled matte-black gaming surface (y..y+23)
  r(ctx, '#050812', x, y, w, 23);
  r(ctx, isStream ? '#23142e' : '#131d33', x + 1, y + 1, w - 2, 20);
  r(ctx, isStream ? '#3b1e4e' : '#1e2c4a', x + 1, y + 1, w - 2, 3);

  // Glowing front desk RGB LED edge bar
  const deskLed = isStream ? '#f472b6' : isVip ? '#22d3ee' : '#a855f7';
  const deskLedHi = isStream ? '#fbcfe8' : isVip ? '#a5f3fc' : '#d8b4fe';
  r(ctx, deskLed, x + 1, y + 21, w - 2, 2);
  r(ctx, deskLedHi, x + 6, y + 21, w - 12, 1);

  // Partition separator between adjacent seats in the same bank
  r(ctx, '#090d1a', x, y, 1, 23);
  r(ctx, '#090d1a', x + w - 1, y, 1, 23);

  if (isStream) {
    // =====================================================================
    // STREAMER BOOTH (STREAM 01..02, 62×40): Acoustic glass frame + Ring Light + Dual Monitors!
    // =====================================================================
    // Glowing pink-magenta soundproof glass side pillars
    r(ctx, '#ec4899', x + 1, y + 1, 2, 21);
    r(ctx, '#ec4899', x + w - 3, y + 1, 2, 21);

    // Main Gaming + Facecam Monitor (left-center, x+6..x+31)
    r(ctx, '#020617', x + 6, y + 2, 26, 15);
    r(ctx, '#312e81', x + 7, y + 3, 24, 12); // vibrant stream gameplay screen
    r(ctx, '#38bdf8', x + 9, y + 5, 10, 6); // action graphic
    r(ctx, '#f472b6', x + 11, y + 7, 5, 3);
    r(ctx, '#fef08a', x + 14, y + 4, 3, 2);
    // Cute bottom-right livestream webcam inset box!
    r(ctx, '#ec4899', x + 21, y + 8, 9, 6);
    r(ctx, '#fce7f3', x + 22, y + 9, 7, 4);
    r(ctx, '#f43f5e', x + 23, y + 10, 2, 2); // live red dot / streamer icon
    // Glowing White Circular Studio Ring Light mounted neatly on main monitor bezel!
    r(ctx, '#ffffff', x + 15, y + 1, 8, 2);
    r(ctx, '#f472b6', x + 17, y + 1, 4, 1);

    // Vertical Live-Chat Monitor (x+34..x+44, showing colorful scrolling Twitch/YT chat lines!)
    r(ctx, '#020617', x + 34, y + 2, 11, 15);
    r(ctx, '#0f172a', x + 35, y + 3, 9, 13);
    r(ctx, '#f472b6', x + 36, y + 4, 6, 1);
    r(ctx, '#22d3ee', x + 36, y + 6, 7, 1);
    r(ctx, '#fde047', x + 36, y + 8, 5, 1);
    r(ctx, '#4ade80', x + 36, y + 10, 7, 1);
    r(ctx, '#e879f9', x + 36, y + 12, 6, 1);
    r(ctx, '#38bdf8', x + 36, y + 14, 5, 1);

    // White & Pink Glass Streaming PC Tower (x+47..x+58)
    r(ctx, '#cbd5e1', x + 47, y + 2, 11, 18);
    r(ctx, '#0f172a', x + 48, y + 3, 9, 16);
    r(ctx, '#f472b6', x + 49, y + 4, 7, 5); // Pink RGB Fan 1
    r(ctx, '#fbcfe8', x + 51, y + 5, 3, 3);
    r(ctx, '#a855f7', x + 49, y + 11, 7, 5); // Violet RGB Fan 2
    r(ctx, '#e9d5ff', x + 51, y + 12, 3, 3);

    // Pink RGB Mechanical Keyboard & Mouse + Studio Boom Mic
    r(ctx, '#090d1a', x + 8, y + 17, 19, 4);
    r(ctx, '#f472b6', x + 9, y + 18, 8, 2);
    r(ctx, '#38bdf8', x + 17, y + 18, 9, 2);
    r(ctx, '#fbcfe8', x + 30, y + 18, 4, 3); // white-pink mouse
    r(ctx, '#64748b', x + 4, y + 15, 3, 4); // condenser mic base

    // Pastel White & Pink Ergonomic Streamer Chair tucked cleanly inside y+23..y+39
    const cx = x + 16;
    r(ctx, '#090d1a', cx, y + 23, 22, 14);
    r(ctx, '#f8fafc', cx + 1, y + 24, 20, 12); // crisp white leather shell
    r(ctx, '#f472b6', cx + 3, y + 25, 16, 10); // pastel pink seat cushion
    r(ctx, '#fbcfe8', cx + 5, y + 26, 12, 3); // cushion sheen
    r(ctx, '#ec4899', cx + 1, y + 25, 2, 9); // left bolster
    r(ctx, '#ec4899', cx + 19, y + 25, 2, 9); // right bolster
    r(ctx, '#334155', cx + 9, y + 37, 4, 3); // chair wheelbase stem
    r(ctx, '#475569', cx + 5, y + 39, 12, 1);
  } else if (isVip) {
    // =====================================================================
    // VIP RIG (VIP 01..04, 88×40): Ultra-wide 240Hz curved monitor + RTX 4070 Tower + Sting Can!
    // =====================================================================
    // Extended glowing esports desk mat
    r(ctx, '#0b1326', x + 8, y + 14, 54, 7);
    r(ctx, 'rgba(34, 211, 238, 0.45)', x + 8, y + 20, 54, 1);

    // Left desk accessory: Cold red Sting bottle or cyan glowing coaster!
    r(ctx, '#0e7490', x + 5, y + 11, 8, 6);
    r(ctx, '#22d3ee', x + 6, y + 12, 6, 4);
    r(ctx, '#ef4444', x + 7, y + 5, 4, 9); // Sting bottle
    r(ctx, '#fbbf24', x + 8, y + 8, 2, 2);

    // Curved 240Hz Widescreen Monitor (x+16..x+58, 42px wide!)
    r(ctx, '#020617', x + 16, y + 2, 42, 15);
    r(ctx, '#334155', x + 17, y + 2, 40, 1); // ultra-thin metallic top bezel
    if (idx % 2 === 0) {
      // Scene A: MOBA Summoner's Rift Map (Lush lanes + blue river + teamfight sparks!)
      r(ctx, '#0f2942', x + 18, y + 3, 38, 12);
      r(ctx, '#166534', x + 19, y + 4, 16, 10); // green jungle
      r(ctx, '#15803d', x + 37, y + 4, 17, 10);
      r(ctx, '#38bdf8', x + 33, y + 3, 5, 12); // glowing river
      r(ctx, '#22d3ee', x + 23, y + 7, 4, 4); // allied hero
      r(ctx, '#ef4444', x + 41, y + 6, 4, 4); // enemy boss
      r(ctx, '#fef08a', x + 34, y + 7, 3, 3); // spell flash
      // Mini-map square bottom-right
      r(ctx, '#020617', x + 49, y + 9, 6, 5);
      r(ctx, '#22c55e', x + 50, y + 10, 4, 3);
    } else {
      // Scene B: Tactical FPS Arena (Perspective corridor + glowing neon crosshair + HUD!)
      r(ctx, '#1e293b', x + 18, y + 3, 38, 12);
      r(ctx, '#334155', x + 18, y + 3, 38, 6); // sky/wall
      r(ctx, '#92400e', x + 22, y + 6, 10, 6); // crate cover
      r(ctx, '#b45309', x + 42, y + 7, 8, 5);
      r(ctx, '#ef4444', x + 36, y + 6, 3, 5); // enemy target
      // Bright neon green tactical crosshair!
      r(ctx, '#22c55e', x + 36, y + 8, 3, 1);
      r(ctx, '#22c55e', x + 37, y + 7, 1, 3);
      // Bottom ammo/HP HUD bars
      r(ctx, '#22d3ee', x + 20, y + 13, 10, 1);
      r(ctx, '#f59e0b', x + 45, y + 13, 8, 1);
    }

    // Mechanical RGB Keyboard (rainbow cyan -> magenta -> gold) & Wireless Gaming Mouse
    r(ctx, '#020617', x + 20, y + 16, 26, 4);
    r(ctx, '#22d3ee', x + 21, y + 17, 8, 2);
    r(ctx, '#e879f9', x + 29, y + 17, 8, 2);
    r(ctx, '#fbbf24', x + 37, y + 17, 8, 2);
    r(ctx, '#020617', x + 49, y + 16, 6, 4);
    r(ctx, '#22d3ee', x + 50, y + 17, 4, 2);

    // Tempered-Glass RTX 4070 RGB PC Tower (x+64..x+81, 3 glowing stacked RGB fans!)
    r(ctx, '#020617', x + 64, y + 2, 18, 19);
    r(ctx, '#1e293b', x + 65, y + 3, 16, 17);
    r(ctx, '#090d1a', x + 66, y + 4, 14, 15);
    r(ctx, '#22d3ee', x + 67, y + 5, 12, 4); // RGB Fan 1 (Cyan)
    r(ctx, '#a5f3fc', x + 71, y + 6, 4, 2);
    r(ctx, '#a855f7', x + 67, y + 10, 12, 4); // RGB Fan 2 (Violet)
    r(ctx, '#e9d5ff', x + 71, y + 11, 4, 2);
    r(ctx, '#ec4899', x + 67, y + 15, 12, 3); // RGB Fan 3 (Magenta)

    // Ergonomic Black & Crimson/Cyan Racing Gaming Chair tucked inside y+23..y+39
    const cx = x + 26;
    r(ctx, '#090d1a', cx, y + 23, 24, 14);
    r(ctx, '#1e293b', cx + 1, y + 24, 22, 12); // racing shell
    r(ctx, '#b91c1c', cx + 4, y + 25, 16, 10); // plush crimson cushion
    r(ctx, '#ef4444', cx + 6, y + 26, 12, 4); // highlight
    r(ctx, '#22d3ee', cx + 2, y + 25, 2, 9); // glowing cyan side bolsters
    r(ctx, '#22d3ee', cx + 20, y + 25, 2, 9);
    r(ctx, '#334155', cx + 10, y + 37, 4, 3);
    r(ctx, '#475569', cx + 6, y + 39, 12, 1);
  } else {
    // =====================================================================
    // PRO ESPORTS RIG (PRO 01..04, 57×40): 240Hz Arena Monitor + Violet/Cyan Tower + Pro Chair
    // =====================================================================
    // 240Hz Esports Monitor (x+4..x+37, 33px wide!)
    r(ctx, '#020617', x + 4, y + 2, 33, 15);
    r(ctx, '#334155', x + 5, y + 2, 31, 1);
    if (idx % 2 === 0) {
      // Tactical FPS view
      r(ctx, '#172554', x + 6, y + 3, 29, 12);
      r(ctx, '#1e3a8a', x + 6, y + 3, 29, 6);
      r(ctx, '#38bdf8', x + 10, y + 7, 6, 5);
      r(ctx, '#e879f9', x + 24, y + 6, 5, 5);
      r(ctx, '#4ade80', x + 19, y + 8, 3, 1); // crosshair
      r(ctx, '#4ade80', x + 20, y + 7, 1, 3);
    } else {
      // MOBA 5v5 Teamfight Arena view
      r(ctx, '#0b2239', x + 6, y + 3, 29, 12);
      r(ctx, '#15803d', x + 7, y + 4, 12, 10);
      r(ctx, '#166534', x + 22, y + 4, 12, 10);
      r(ctx, '#22d3ee', x + 18, y + 3, 4, 12);
      r(ctx, '#f59e0b', x + 17, y + 7, 5, 4); // teamfight ultimate glow!
      r(ctx, '#ef4444', x + 25, y + 6, 4, 4);
    }

    // Mechanical RGB Keyboard & Mouse
    r(ctx, '#020617', x + 6, y + 16, 21, 4);
    r(ctx, '#a855f7', x + 7, y + 17, 9, 2);
    r(ctx, '#22d3ee', x + 16, y + 17, 10, 2);
    r(ctx, '#38bdf8', x + 30, y + 17, 4, 3);

    // Compact Tempered-Glass RGB Tower (x+40..x+53)
    r(ctx, '#020617', x + 40, y + 2, 13, 18);
    r(ctx, '#1e293b', x + 41, y + 3, 11, 16);
    r(ctx, '#a855f7', x + 42, y + 4, 9, 5); // Violet RGB Fan 1
    r(ctx, '#e9d5ff', x + 45, y + 5, 3, 3);
    r(ctx, '#22d3ee', x + 42, y + 11, 9, 5); // Cyan RGB Fan 2
    r(ctx, '#a5f3fc', x + 45, y + 12, 3, 3);

    // Pro Esports Black & Violet-Cyan Racing Chair tucked inside y+23..y+39
    const cx = x + 13;
    r(ctx, '#090d1a', cx, y + 23, 22, 14);
    r(ctx, '#1e293b', cx + 1, y + 24, 20, 12);
    r(ctx, '#4c1d95', cx + 4, y + 25, 14, 10); // deep royal-violet pro seat
    r(ctx, '#7c3aed', cx + 6, y + 26, 10, 4);
    r(ctx, '#38bdf8', cx + 2, y + 25, 2, 9); // cyan side trim
    r(ctx, '#38bdf8', cx + 18, y + 25, 2, 9);
    r(ctx, '#334155', cx + 9, y + 37, 4, 3);
    r(ctx, '#475569', cx + 5, y + 39, 12, 1);
  }
}

/** 7. Twin Bottom-Corner Neon Lounge Sofas, Energy-Drink Tables & Cyber-Palm Plants */
function paintCornerLounge(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  const isLeft = side === 'left';
  const accent = isLeft ? '#22d3ee' : '#e879f9';
  const accentSoft = isLeft ? 'rgba(34, 211, 238, 0.22)' : 'rgba(232, 121, 249, 0.22)';

  const plantX = isLeft ? 36 : 584; // 20px wide
  const sofaX = isLeft ? 58 : 546; // 36px wide
  const tableX = isLeft ? 96 : 528; // 16px wide
  const baseY = 346;

  // Ambient underglow shadow for the whole lounge corner
  r(ctx, 'rgba(2, 6, 23, 0.5)', isLeft ? 36 : 528, baseY + 30, 76, 8);
  r(ctx, accentSoft, sofaX - 2, baseY + 29, 40, 5);

  // 7a. Potted Cyber-Palm Plant in glowing LED hexagonal planter
  r(ctx, '#090d1a', plantX + 3, baseY + 14, 14, 20);
  r(ctx, '#1e293b', plantX + 4, baseY + 15, 12, 18);
  r(ctx, '#334155', plantX + 5, baseY + 16, 4, 16); // matte bevel
  r(ctx, accent, plantX + 4, baseY + 16, 12, 2); // glowing neon rim ring!
  // Lush layered dark-emerald neon-kissed tropical palm fronds
  oval(ctx, '#064e3b', plantX + 10, baseY + 8, 10, 8);
  oval(ctx, '#059669', plantX + 10, baseY + 6, 8, 6);
  r(ctx, '#10b981', plantX + 2, baseY + 3, 6, 3);
  r(ctx, '#10b981', plantX + 13, baseY + 2, 6, 3);
  r(ctx, '#34d399', plantX + 7, baseY, 6, 4);
  r(ctx, '#6ee7b7', plantX + 9, baseY + 2, 2, 2);

  // 7b. Plush Dark Leather Gaming Lounge Sofa with glowing neon piping (36×34)
  r(ctx, '#090d1a', sofaX, baseY + 4, 36, 30);
  // High backrest & side armrests
  r(ctx, '#24324d', sofaX + 1, baseY + 5, 34, 11);
  r(ctx, '#3e537a', sofaX + 3, baseY + 6, 30, 3);
  // Twin tufted leather seat cushions
  r(ctx, '#1b2742', sofaX + 4, baseY + 16, 13, 14);
  r(ctx, '#1b2742', sofaX + 19, baseY + 16, 13, 14);
  r(ctx, '#31446b', sofaX + 5, baseY + 17, 11, 10);
  r(ctx, '#31446b', sofaX + 20, baseY + 17, 11, 10);
  // Subtle cushion button tufts
  r(ctx, '#172036', sofaX + 10, baseY + 21, 2, 2);
  r(ctx, '#172036', sofaX + 25, baseY + 21, 2, 2);
  // Armrests
  r(ctx, '#24324d', sofaX + 1, baseY + 12, 4, 20);
  r(ctx, '#24324d', sofaX + 31, baseY + 12, 4, 20);
  // Glowing neon LED piping along front edge & top trim
  r(ctx, accent, sofaX + 3, baseY + 31, 30, 2);
  r(ctx, accent, sofaX + 3, baseY + 6, 30, 1);

  // 7c. Dark Glass Energy-Drink Side Table with Red Sting Bottle & Cyan Coaster (16×24)
  r(ctx, '#090d1a', tableX, baseY + 12, 16, 20);
  r(ctx, '#1e293b', tableX + 1, baseY + 13, 14, 14);
  r(ctx, '#38bdf8', tableX + 2, baseY + 14, 12, 10); // tinted glass top
  r(ctx, '#0f172a', tableX + 3, baseY + 15, 10, 8);
  r(ctx, accent, tableX + 1, baseY + 25, 14, 2); // glowing table rim
  r(ctx, '#334155', tableX + 2, baseY + 27, 2, 5); // legs
  r(ctx, '#334155', tableX + 12, baseY + 27, 2, 5);
  // Chilled Red Sting bottle & glowing Monster can on table
  r(ctx, '#ef4444', tableX + 4, baseY + 11, 4, 8);
  r(ctx, '#fbbf24', tableX + 5, baseY + 14, 2, 2);
  r(ctx, '#22c55e', tableX + 9, baseY + 13, 3, 6);
}

/** Paints the flagship 20×13 Esports Cyber Cafe interior of Cyber Game HNT Trảng Dài */
export function paintCyberNetInterior(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CYBERNET_W;
  c.height = CYBERNET_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Dark obsidian-navy precision tech floor + recessed cyan & magenta LED runner strips
  paintTechFloor(ctx);

  // 2. Monitor, Trophy Stage & RGB Pillar ambient floor reflections
  paintAmbientLightPools(ctx);

  // 3. Acoustic foam back wall & 3 neon signage frames (high-DPI text overlaid in CyberNetScene)
  paintBackWall(ctx);

  // 4. Continuous 3-Zone Service Counter & Championship Stage (aligned 1:1 with y: 0..3*TILE)
  paintServiceStageCounter(ctx);

  // 5. Left, Right & Street-Front Bottom Walls, RGB Light Pillars, Posters & South Entrance Mat
  paintPerimeterWalls(ctx);

  // 6. All 10 RGB Gaming PC Stations (strictly 1:1 aligned to CYBERNET_STATIONS & desk-bank blockers!)
  CYBERNET_STATIONS.forEach((station, idx) => {
    paintGamingStation(ctx, station, idx);
  });

  // 7. Twin Bottom-Corner Neon Lounge Sofas, Energy-Drink Tables & Cyber-Palm Plants
  paintCornerLounge(ctx, 'left');
  paintCornerLounge(ctx, 'right');

  return c;
}

/** Draws crisp dark-outlined 44×48 pixel-art NPC sprite for Cyber Game HNT */
export function drawCyberNetPerson(person: CyberNetPerson): HTMLCanvasElement {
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
  const accent = person.avatarStyle.accentColor ?? '#22d3ee';

  // Ground shadow
  oval(ctx, 'rgba(4, 8, 18, 0.45)', 22, 44, 12, 3);

  // Grounded sneakers / shoes
  r(ctx, INK, 15, 39, 5, 5);
  r(ctx, INK, 24, 39, 5, 5);
  r(ctx, '#334155', 16, 40, 3, 3);
  r(ctx, '#334155', 25, 40, 3, 3);
  r(ctx, '#e2e8f0', 16, 42, 3, 1);
  r(ctx, '#e2e8f0', 25, 42, 3, 1);

  if (person.avatarStyle.pose === 'cashier') {
    // Kiên Quản Lý — HNT cyan-trimmed navy polo, glowing single-ear CSM headset, holding VIP keycard
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#ffffff', 18, 19, 8, 3); // crisp polo collar
    r(ctx, accent, 14, 24, 16, 2); // HNT cyan chest stripe
    r(ctx, '#fef08a', 25, 22, 3, 2); // manager name badge

    // Left arm resting & Right arm waving with glowing VIP keycard
    r(ctx, INK, 9, 21, 5, 9);
    r(ctx, shirt, 10, 22, 3, 5);
    r(ctx, skin, 10, 26, 3, 3);
    r(ctx, INK, 30, 20, 6, 8);
    r(ctx, shirt, 30, 21, 5, 4);
    r(ctx, skin, 32, 23, 4, 4);
    r(ctx, '#22d3ee', 34, 17, 6, 5); // glowing cyan VIP keycard
    r(ctx, '#fef08a', 35, 19, 4, 1);

    // Head + neat cyber undercut + glowing cyan CSM headset with mic
    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#334155', 16, 8, 6, 2); // hair sheen
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    // Headset headband + glowing cyan earcup + mic boom
    r(ctx, accent, 13, 7, 18, 2);
    r(ctx, '#0284c7', 11, 10, 3, 6);
    r(ctx, '#a5f3fc', 12, 11, 1, 4);
    r(ctx, accent, 14, 16, 5, 1); // glowing mic
    // Friendly eyes & smile
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#b91c1c', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'captain') {
    // Hùng Đội Trưởng — Black & Gold HNT Pro Esports Jersey, headset around neck, holding mini gold trophy!
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 12, 18, 20, 20);
    r(ctx, shirt, 13, 19, 18, 18);
    r(ctx, '#0f172a', 13, 19, 3, 18);
    // Bold HNT Esports gold chevron & cyan shoulder stripes
    r(ctx, '#22d3ee', 13, 19, 18, 3);
    r(ctx, accent, 17, 24, 10, 3);
    r(ctx, '#fef08a', 19, 25, 6, 1);
    r(ctx, '#22d3ee', 15, 31, 14, 2);
    // Pro esports headset resting cleanly around neck!
    r(ctx, '#e879f9', 15, 18, 4, 4);
    r(ctx, '#e879f9', 25, 18, 4, 4);

    // Arms (left hand raised holding mini gold MVP cup!)
    r(ctx, INK, 7, 20, 6, 9);
    r(ctx, shirt, 8, 21, 4, 5);
    r(ctx, skin, 8, 25, 4, 3);
    r(ctx, '#b45309', 4, 15, 7, 8); // golden mini trophy
    r(ctx, '#fbbf24', 5, 16, 5, 5);
    r(ctx, '#fef08a', 6, 17, 2, 3);
    r(ctx, INK, 31, 21, 5, 9);
    r(ctx, shirt, 31, 22, 4, 5);
    r(ctx, skin, 31, 26, 4, 3);

    // Spiky esports pro hair + glowing gold-cyan HNT team headband + confident grin
    r(ctx, INK, 12, 5, 20, 14);
    r(ctx, hair, 13, 6, 18, 7);
    r(ctx, '#64748b', 15, 6, 4, 2);
    r(ctx, '#64748b', 23, 6, 4, 2);
    r(ctx, '#fbbf24', 13, 10, 18, 2); // bold golden HNT captain headband for razor-sharp silhouette contrast!
    r(ctx, '#22d3ee', 20, 10, 4, 2); // cyan team emblem center
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#ffffff', 20, 16, 4, 2); // confident champion grin
  } else if (person.avatarStyle.pose === 'serving') {
    // Bảo Staff — Emerald staff polo + apron carrying tray with hot mì trứng & cold red Sting!
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#0f172a', 16, 25, 12, 12); // neat black service apron
    r(ctx, accent, 17, 26, 10, 1);

    // Serving tray held out in front with noodle bowl + red Sting bottle!
    r(ctx, INK, 6, 25, 32, 5);
    r(ctx, '#94a3b8', 7, 26, 30, 3);
    // Hot noodle bowl with sunny egg yolk
    r(ctx, INK, 9, 19, 14, 8);
    r(ctx, '#ffffff', 10, 20, 12, 6);
    r(ctx, '#ea580c', 11, 21, 10, 3);
    r(ctx, '#facc15', 14, 21, 4, 2);
    // Chilled red Sting bottle with gold label
    r(ctx, INK, 26, 14, 7, 13);
    r(ctx, '#ef4444', 27, 16, 5, 10);
    r(ctx, '#ffffff', 28, 15, 3, 1);
    r(ctx, '#fbbf24', 28, 19, 3, 3);

    // Head + cheerful expression
    r(ctx, INK, 13, 7, 18, 12);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#fda4af', 16, 16, 2, 1);
    r(ctx, '#fda4af', 26, 16, 2, 1);
    r(ctx, '#b91c1c', 20, 16, 4, 2);
  } else if (person.avatarStyle.pose === 'streamer') {
    // Linh Streamer — Pastel streamer chair, cozy pink hoodie, glossy plum-brown hair & ICONIC PINK CAT-EAR HEADPHONES!
    // Pastel streamer chair back peeks neatly behind her shoulders & torso (leaves sneakers cleanly grounded!)
    r(ctx, INK, 10, 22, 24, 15);
    r(ctx, '#f8fafc', 11, 23, 22, 13);
    r(ctx, '#f9a8d4', 13, 25, 18, 10);

    // Legs & cozy hoodie torso
    r(ctx, '#312e81', 16, 36, 4, 4);
    r(ctx, '#312e81', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, shirtDark, 14, 20, 2, 17);
    r(ctx, '#ffffff', 18, 20, 8, 3); // cozy white hoodie collar
    r(ctx, '#ffffff', 19, 23, 1, 5); // left drawstring
    r(ctx, '#ffffff', 24, 23, 1, 5); // right drawstring
    r(ctx, '#fbcfe8', 17, 30, 10, 5); // front hoodie pocket

    // Arms (right hand waving cutely at her livestream webcam!)
    r(ctx, INK, 9, 22, 5, 8);
    r(ctx, shirt, 10, 23, 3, 4);
    r(ctx, skin, 10, 26, 3, 3);
    r(ctx, INK, 30, 18, 6, 9);
    r(ctx, shirt, 30, 21, 4, 5);
    r(ctx, skin, 31, 19, 4, 4);

    // Long glossy dark-plum hair + ICONIC GLOWING PINK CAT-EAR HEADPHONES!
    r(ctx, INK, 11, 5, 22, 17);
    r(ctx, hair, 12, 6, 20, 15);
    r(ctx, '#86198f', 14, 7, 7, 3); // glossy highlight
    // Pink Cat-Ear Headphones (ears poking up cleanly at y: 1..6!)
    r(ctx, INK, 11, 1, 6, 6); // left cat ear outline
    r(ctx, '#f472b6', 12, 2, 4, 4);
    r(ctx, '#fbcfe8', 13, 3, 2, 2); // inner pink glow
    r(ctx, INK, 27, 1, 6, 6); // right cat ear outline
    r(ctx, '#f472b6', 28, 2, 4, 4);
    r(ctx, '#fbcfe8', 29, 3, 2, 2);
    r(ctx, '#ec4899', 13, 5, 18, 2); // glowing headband
    r(ctx, '#f472b6', 10, 10, 3, 7); // left glowing earcup
    r(ctx, '#f472b6', 31, 10, 3, 7); // right glowing earcup

    // Cute expressive face + rosy cheeks + cheerful smile
    r(ctx, skin, 15, 11, 14, 8);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 17, 13, 2, 2);
    r(ctx, INK, 25, 13, 2, 2);
    r(ctx, '#ffffff', 17, 13, 1, 1); // eye sparkle
    r(ctx, '#ffffff', 25, 13, 1, 1);
    r(ctx, '#f472b6', 15, 15, 2, 1); // rosy cheeks
    r(ctx, '#f472b6', 27, 15, 2, 1);
    r(ctx, '#e11d48', 20, 16, 4, 2);
  } else {
    // Duy Gánh Team — Seated in crimson/black racing chair, vivid red jersey, glowing cyan/magenta RGB headphones
    r(ctx, INK, 10, 22, 24, 15);
    r(ctx, '#1e293b', 11, 23, 22, 13);
    r(ctx, '#991b1b', 13, 25, 18, 10);

    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, shirtDark, 14, 20, 3, 17);
    r(ctx, '#fef08a', 17, 25, 10, 2); // team rank stripe
    r(ctx, '#ffffff', 19, 20, 6, 2);

    // Fast gamer hands locked onto keyboard & mouse
    r(ctx, INK, 8, 22, 6, 8);
    r(ctx, shirt, 9, 23, 4, 4);
    r(ctx, skin, 9, 26, 4, 3);
    r(ctx, INK, 30, 22, 6, 8);
    r(ctx, shirt, 31, 23, 4, 4);
    r(ctx, skin, 31, 26, 4, 3);

    // Head + RGB Gaming Over-Ear Headphones (cyan left, magenta right)
    r(ctx, INK, 12, 7, 20, 13);
    r(ctx, hair, 13, 8, 18, 5);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, '#e879f9', 12, 6, 20, 3); // glowing magenta headband
    r(ctx, '#22d3ee', 10, 9, 4, 8); // glowing cyan left cup
    r(ctx, '#a5f3fc', 11, 11, 2, 4);
    r(ctx, '#a855f7', 30, 9, 4, 8); // glowing violet right cup
    r(ctx, '#e9d5ff', 31, 11, 2, 4);
    // Intense screen-lit eyes
    r(ctx, '#0284c7', 17, 14, 3, 2);
    r(ctx, '#38bdf8', 18, 14, 1, 1);
    r(ctx, '#0284c7', 24, 14, 3, 2);
    r(ctx, '#38bdf8', 25, 14, 1, 1);
    r(ctx, '#7f1d1d', 20, 17, 4, 1);
  }

  return c;
}
