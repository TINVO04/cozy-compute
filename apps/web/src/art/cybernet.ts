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
      'Chào mừng anh em tới Cyber Game HNT Trảng Dài! Toàn bộ dàn VIP & Pro chạy RTX 4070 Ti SUPER, màn 280Hz Fast IPS combat bao mượt. Nạp 50k tặng 20k, ghé quầy CSM hoặc bấm thẳng vào máy ngồi chiến ngay nhé!',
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
      'Team HNT Trảng Dài vừa ôm cúp vô địch giải Biên Hòa 5v5 tối qua! Muốn thử phản xạ tay 280Hz thì bấm vào Bảng Xếp Hạng HNT bên cạnh anh làm ván rank liền đi!',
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
      'Mì xào bò 2 trứng ốp la lòng đào và chai Sting dâu ướp lạnh buốt vừa ra lò đây ạ! Anh em cứ tập trung leo rank, bấm vào bếp hoặc gọi trên máy là Bảo bưng tới tận bàn 24/7!',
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
      'Penta kill tới nơi rồi anh em ơi! Màn 280Hz Fast IPS bên VIP 02 bắt từng pha tốc biến mượt không rớt một khung hình, tối nay kéo chuỗi thắng lên Top 1 Biên Hòa luôn!',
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

const INK = '#070b14';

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

function pxLine(
  ctx: CanvasRenderingContext2D,
  color: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size = 1,
) {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx - dy;
  ctx.fillStyle = color;
  while (true) {
    ctx.fillRect(ax, ay, size, size);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ax += sx;
    }
    if (e2 < dx) {
      err += dx;
      ay += sy;
    }
  }
}

function fillPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly [number, number][],
  fill?: string,
  stroke?: string,
  lineWidth = 1,
) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i]![0], pts[i]![1]);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/** Paints a beveled recessed acoustic gaming zone platform / dark carbon carpet */
function paintZonePlatform(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    base: string;
    weave: string;
    rim: string;
    rimCore: string;
    glow: string;
    headerFill: string;
    brackets: 'all' | 'left' | 'right';
  },
) {
  // Soft outer ambient floor underglow
  r(ctx, opts.glow, x - 3, y - 3, w + 6, h + 6);
  // Recessed chamfered outer aluminum trough shadow
  r(ctx, '#04070f', x - 1, y - 1, w + 2, h + 2);
  // Dark matte carbon acoustic carpet core
  r(ctx, opts.base, x, y, w, h);

  // Fine diagonal carbon-weave texture across platform pad
  for (let py = y + 3; py < y + h - 2; py += 4) {
    for (let px = x + 3 + (py % 8 === 0 ? 2 : 0); px < x + w - 3; px += 6) {
      r(ctx, opts.weave, px, py, 2, 1);
    }
  }

  // Dedicated high-contrast recessed header band behind station tags
  r(ctx, opts.headerFill, x + 2, y + 2, w - 4, 11);
  r(ctx, 'rgba(148, 163, 184, 0.1)', x + 2, y + 13, w - 4, 1);

  // Subtle top/left inner bevel + bottom/right shade
  r(ctx, 'rgba(148, 163, 184, 0.14)', x + 1, y + 1, w - 2, 1);
  r(ctx, 'rgba(2, 6, 23, 0.5)', x + 1, y + h - 2, w - 2, 1);

  // Recessed LED perimeter inlay
  r(ctx, opts.rim, x + 1, y, w - 2, 1);
  r(ctx, opts.rim, x + 1, y + h - 1, w - 2, 1);
  if (opts.brackets !== 'right') {
    r(ctx, opts.rim, x, y + 1, 1, h - 2);
  }
  if (opts.brackets !== 'left') {
    r(ctx, opts.rim, x + w - 1, y + 1, 1, h - 2);
  }
  // Hairline bright core accents centered along top & bottom edges
  r(ctx, opts.rimCore, x + 12, y, Math.max(8, w - 24), 1);
  r(ctx, opts.rimCore, x + 12, y + h - 1, Math.max(8, w - 24), 1);

  // Chamfered brushed-titanium corner brackets
  const paintCorner = (cx: number, cy: number, dx: number, dy: number) => {
    r(ctx, '#475569', cx, cy, dx * 7, dy * 2);
    r(ctx, '#475569', cx, cy, dx * 2, dy * 7);
    r(ctx, '#cbd5e1', cx, cy, dx * 5, dy * 1);
    r(ctx, '#cbd5e1', cx, cy, dx * 1, dy * 5);
    r(ctx, opts.rimCore, cx + (dx > 0 ? 1 : -2), cy + (dy > 0 ? 1 : -2), 1, 1);
  };

  if (opts.brackets === 'all' || opts.brackets === 'left') {
    paintCorner(x, y, 1, 1);
    paintCorner(x, y + h, 1, -1);
  }
  if (opts.brackets === 'all' || opts.brackets === 'right') {
    paintCorner(x + w, y, -1, 1);
    paintCorner(x + w, y + h, -1, -1);
  }
}

/** 1. Luxury dark brushed graphite-slate architectural floor, cable conduits, carbon zone pads & hexagonal HNT runway */
function paintTechFloor(ctx: CanvasRenderingContext2D) {
  // Deep obsidian base covering interior + 4-tile open south doorway
  r(ctx, '#060a13', 0, 0, CYBERNET_W, CYBERNET_H);
  r(ctx, '#0a0f1c', TILE, 96, CYBERNET_W - TILE * 2, CYBERNET_H - 96 - TILE);
  r(ctx, '#0a0f1c', 8 * TILE, CYBERNET_H - TILE, 4 * TILE, TILE);

  // Brushed graphite-slate architectural tiles with subtle tonal variation & micro-chamfered dark aluminum seams
  const slateTones = ['#0d1322', '#0f1627', '#0e1524', '#11192c', '#0d1423'] as const;
  for (let row = 3; row < CYBERNET_ROWS; row++) {
    for (let col = 1; col < CYBERNET_COLS - 1; col++) {
      if (row === CYBERNET_ROWS - 1 && (col < 8 || col >= 12)) continue;
      const x = col * TILE;
      const y = row * TILE;
      const hash = (row * 19 + col * 37 + row * col * 7) % slateTones.length;
      const baseTone = slateTones[hash]!;
      r(ctx, baseTone, x, y, TILE, TILE);

      // Subtle directional brushed-slate texture & tonal micro-sheen
      r(ctx, 'rgba(148, 163, 184, 0.032)', x + 2, y + 4 + (hash % 3) * 3, TILE - 6, 1);
      r(ctx, 'rgba(148, 163, 184, 0.025)', x + 5, y + 15 + (hash % 2) * 4, TILE - 10, 1);
      r(ctx, 'rgba(2, 6, 23, 0.18)', x + 3, y + 23 - (hash % 3) * 2, TILE - 7, 1);

      // Micro-chamfered dark aluminum floor seams
      r(ctx, '#18233a', x, y, TILE - 1, 1);
      r(ctx, '#152035', x, y, 1, TILE - 1);
      r(ctx, '#050811', x, y + TILE - 1, TILE, 1);
      r(ctx, '#050811', x + TILE - 1, y, 1, TILE);
    }
  }

  // Anodized titanium micro-rivet pins at tile joints
  for (let row = 4; row < CYBERNET_ROWS - 1; row++) {
    for (let col = 2; col < CYBERNET_COLS - 1; col++) {
      const ix = col * TILE;
      const iy = row * TILE;
      r(ctx, '#1e2c48', ix - 1, iy - 1, 2, 2);
      r(ctx, '#334155', ix - 1, iy - 1, 1, 1);
    }
  }

  // RECESSED METALLIC FLOOR CABLE CONDUITS running cleanly under desk banks & linking to rear server manifold
  const paintVerticalConduit = (cx: number, y1: number, y2: number) => {
    r(ctx, '#050811', cx - 4, y1, 8, y2 - y1);
    r(ctx, '#162033', cx - 3, y1, 6, y2 - y1);
    r(ctx, '#24344d', cx - 2, y1, 1, y2 - y1);
    r(ctx, '#0d1524', cx, y1, 1, y2 - y1);
    for (let ty = y1 + 4; ty < y2 - 2; ty += 8) {
      r(ctx, '#334155', cx - 2, ty, 4, 1);
    }
  };
  const paintHorizontalConduit = (x1: number, x2: number, cy: number) => {
    r(ctx, '#050811', x1, cy - 3, x2 - x1, 6);
    r(ctx, '#162033', x1, cy - 2, x2 - x1, 4);
    r(ctx, '#293954', x1, cy - 1, x2 - x1, 1);
    for (let tx = x1 + 6; tx < x2 - 4; tx += 12) {
      r(ctx, '#334155', tx, cy - 2, 1, 4);
    }
  };
  // Feeder conduits from rear server counter into the 4 gaming wings
  paintVerticalConduit(184, 96, 314);
  paintVerticalConduit(456, 96, 314);
  // Cross-links under both rows of desk banks into the central power bus
  paintHorizontalConduit(60, 580, 178);
  paintHorizontalConduit(60, 580, 282);

  // CENTRAL POLISHED BASALT ESPORTS RUNWAY (x: 274..366, y: 98..384)
  r(ctx, '#060a14', 272, 98, 96, 286);
  r(ctx, '#0a101f', 277, 98, 86, 286);
  // Subtle polished basalt specular reflection bands along center aisle
  r(ctx, 'rgba(30, 58, 95, 0.18)', 288, 98, 64, 286);
  r(ctx, 'rgba(56, 189, 248, 0.06)', 304, 98, 32, 286);
  // Brushed-titanium runway curbing
  r(ctx, '#1e293b', 272, 98, 3, 286);
  r(ctx, '#1e293b', 365, 98, 3, 286);
  r(ctx, '#334155', 273, 98, 1, 286);
  r(ctx, '#334155', 366, 98, 1, 286);

  // Double recessed LED light tubes (electric cyan outer bloom + soft warm-white core)
  r(ctx, 'rgba(34, 211, 238, 0.2)', 273, 98, 8, 286);
  r(ctx, 'rgba(34, 211, 238, 0.2)', 359, 98, 8, 286);
  r(ctx, '#22d3ee', 275, 98, 3, 286);
  r(ctx, '#22d3ee', 362, 98, 3, 286);
  r(ctx, '#f0f9ff', 276, 98, 1, 286); // crisp warm-white core filament
  r(ctx, '#f0f9ff', 363, 98, 1, 286);
  // Inner secondary violet-magenta guide rails
  r(ctx, 'rgba(192, 132, 252, 0.42)', 282, 102, 1, 278);
  r(ctx, 'rgba(192, 132, 252, 0.42)', 357, 102, 1, 278);

  // Directional sleek glowing chevrons guiding players north toward the Championship Stage
  for (const cy of [126, 306, 334, 362]) {
    // Soft underglow behind chevron
    for (let i = 0; i < 8; i++) {
      r(ctx, 'rgba(34, 211, 238, 0.2)', 318 - i * 2 - 2, cy + i - 1, 6, 4);
      r(ctx, 'rgba(34, 211, 238, 0.2)', 318 + i * 2, cy + i - 1, 6, 4);
    }
    // Crisp cyan outer chevron arms
    for (let i = 0; i < 8; i++) {
      r(ctx, '#22d3ee', 319 - i * 2 - 1, cy + i, 3, 2);
      r(ctx, '#22d3ee', 319 + i * 2, cy + i, 3, 2);
    }
    // Warm-white apex core & trailing subtle violet accent chevron
    r(ctx, '#f8fafc', 318, cy, 4, 2);
    for (let i = 0; i < 5; i++) {
      r(ctx, 'rgba(217, 70, 239, 0.55)', 319 - i * 2, cy + 5 + i, 2, 1);
      r(ctx, 'rgba(217, 70, 239, 0.55)', 319 + i * 2, cy + 5 + i, 2, 1);
    }
  }

  // REFINED HEXAGONAL BRUSHED-TITANIUM HNT ESPORTS CREST (centered at x: 320, y: 232)
  const hexPts = (cx: number, cy: number, rx: number, ry: number): [number, number][] => [
    [cx - rx, cy],
    [cx - Math.round(rx * 0.52), cy - ry],
    [cx + Math.round(rx * 0.52), cy - ry],
    [cx + rx, cy],
    [cx + Math.round(rx * 0.52), cy + ry],
    [cx - Math.round(rx * 0.52), cy + ry],
  ];
  // Outer soft ambient cyan halo under crest
  fillPoly(ctx, hexPts(320, 232, 31, 22), 'rgba(34, 211, 238, 0.1)');
  // Brushed-titanium hexagonal chassis plate
  fillPoly(ctx, hexPts(320, 232, 27, 19), '#162033', '#475569', 1.5);
  // Inner recessed dark obsidian arena core
  fillPoly(ctx, hexPts(320, 232, 23, 16), '#09101f', '#22d3ee', 1);
  // Inner secondary violet-gold hexagonal energy frame
  fillPoly(ctx, hexPts(320, 232, 17, 11.5), '#0c1528', 'rgba(232, 121, 249, 0.65)', 1);
  // Top-left titanium specular edge highlights
  pxLine(ctx, '#cbd5e1', 306, 213, 334, 213, 1);
  pxLine(ctx, '#94a3b8', 293, 232, 306, 214, 1);
  // Crisp geometric HNT Esports Monogram inside center crest
  // Letter H (electric cyan)
  r(ctx, '#22d3ee', 307, 227, 2, 10);
  r(ctx, '#22d3ee', 313, 227, 2, 10);
  r(ctx, '#a5f3fc', 309, 231, 4, 2);
  // Letter N (gleaming gold with unmistakable diagonal)
  r(ctx, '#fbbf24', 317, 227, 2, 10);
  r(ctx, '#fde047', 319, 229, 1, 2);
  r(ctx, '#fde047', 320, 231, 1, 2);
  r(ctx, '#fde047', 321, 233, 1, 2);
  r(ctx, '#fbbf24', 322, 227, 2, 10);
  // Letter T (neon magenta top bar + cyan stem)
  r(ctx, '#e879f9', 326, 227, 7, 2);
  r(ctx, '#22d3ee', 328, 229, 3, 8);
  r(ctx, '#fef08a', 321, 231, 2, 2); // Center spark

  // BEVELED RECESSED ACOUSTIC GAMING ZONE PLATFORMS / CARBON CARPETS
  // Upper-Left & Upper-Right VIP 01..04 Wings (Electric Cyan)
  const vipOpts = {
    base: '#0a1120',
    weave: 'rgba(34, 211, 238, 0.055)',
    rim: 'rgba(34, 211, 238, 0.72)',
    rimCore: '#a5f3fc',
    glow: 'rgba(34, 211, 238, 0.11)',
    headerFill: 'rgba(8, 30, 52, 0.72)',
    brackets: 'all' as const,
  };
  paintZonePlatform(ctx, 86, 146, 188, 64, vipOpts);
  paintZonePlatform(ctx, 366, 146, 188, 64, vipOpts);

  // Lower-Left Wing: STREAM 01 (Frosted Rose-Pink Booth Pad) + PRO 01..02 (Violet-Magenta Arena Pad)
  paintZonePlatform(ctx, 86, 250, 72, 64, {
    base: '#160d20',
    weave: 'rgba(244, 114, 182, 0.075)',
    rim: 'rgba(244, 114, 182, 0.85)',
    rimCore: '#fce7f3',
    glow: 'rgba(244, 114, 182, 0.15)',
    headerFill: 'rgba(80, 18, 52, 0.72)',
    brackets: 'left',
  });
  paintZonePlatform(ctx, 158, 250, 116, 64, {
    base: '#0e0f22',
    weave: 'rgba(168, 85, 247, 0.06)',
    rim: 'rgba(192, 132, 252, 0.75)',
    rimCore: '#f0abfc',
    glow: 'rgba(168, 85, 247, 0.11)',
    headerFill: 'rgba(46, 16, 72, 0.72)',
    brackets: 'right',
  });
  // Brushed-titanium acoustic partition threshold separating STREAM 01 & PRO 01
  r(ctx, '#334155', 157, 249, 2, 66);
  r(ctx, '#f472b6', 157, 251, 1, 62);
  r(ctx, '#c084fc', 158, 251, 1, 62);

  // Lower-Right Wing: PRO 03..04 (Violet-Magenta Arena Pad) + STREAM 02 (Frosted Rose-Pink Booth Pad)
  paintZonePlatform(ctx, 366, 250, 116, 64, {
    base: '#0e0f22',
    weave: 'rgba(168, 85, 247, 0.06)',
    rim: 'rgba(192, 132, 252, 0.75)',
    rimCore: '#f0abfc',
    glow: 'rgba(168, 85, 247, 0.11)',
    headerFill: 'rgba(46, 16, 72, 0.72)',
    brackets: 'left',
  });
  paintZonePlatform(ctx, 482, 250, 72, 64, {
    base: '#160d20',
    weave: 'rgba(244, 114, 182, 0.075)',
    rim: 'rgba(244, 114, 182, 0.85)',
    rimCore: '#fce7f3',
    glow: 'rgba(244, 114, 182, 0.15)',
    headerFill: 'rgba(80, 18, 52, 0.72)',
    brackets: 'right',
  });
  // Brushed-titanium acoustic partition threshold separating PRO 04 & STREAM 02
  r(ctx, '#334155', 481, 249, 2, 66);
  r(ctx, '#c084fc', 481, 251, 1, 62);
  r(ctx, '#f472b6', 482, 251, 1, 62);

  // Subtle recessed architectural perimeter LED floor trim framing outer walkways
  r(ctx, 'rgba(34, 211, 238, 0.24)', 35, 101, 236, 1);
  r(ctx, 'rgba(34, 211, 238, 0.24)', 369, 101, 236, 1);
  r(ctx, 'rgba(34, 211, 238, 0.18)', 35, 101, 1, 242);
  r(ctx, 'rgba(34, 211, 238, 0.18)', 604, 101, 1, 242);
}

/** 2. Architectural overhead light pools, theatrical trophy spotlights & realistic floor light bounce */
function paintAmbientLightPools(ctx: CanvasRenderingContext2D) {
  const addPool = (cx: number, cy: number, radius: number, rgbaInner: string, rgbaOuter: string) => {
    const grad = ctx.createRadialGradient(cx, cy, 3, cx, cy, radius);
    grad.addColorStop(0, rgbaInner);
    grad.addColorStop(1, rgbaOuter);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // Realistic soft floor light spill directly in front of each monitor bank (tinted per tier)
  for (const st of CYBERNET_STATIONS) {
    const isStream = st.tier === 'stream';
    const isVip = st.tier === 'vip';
    addPool(
      st.x,
      st.rect.y + 30,
      isVip ? 48 : isStream ? 42 : 36,
      isStream
        ? 'rgba(244, 114, 182, 0.21)'
        : isVip
          ? 'rgba(34, 211, 238, 0.17)'
          : 'rgba(168, 85, 247, 0.16)',
      'rgba(0, 0, 0, 0)',
    );
    if (isStream) {
      // Soft crisp studio ring-light key spill
      addPool(st.x - 4, st.rect.y + 18, 22, 'rgba(255, 241, 248, 0.13)', 'rgba(0, 0, 0, 0)');
    }
  }

  // Warm golden theatrical spotlight bounce pools directly in front of Trophy Case & MVP Shield Case
  addPool(228, 104, 48, 'rgba(251, 191, 36, 0.2)', 'rgba(0, 0, 0, 0)');
  addPool(412, 104, 48, 'rgba(251, 191, 36, 0.16)', 'rgba(0, 0, 0, 0)');
  addPool(320, 112, 86, 'rgba(34, 211, 238, 0.16)', 'rgba(0, 0, 0, 0)');

  // Cool cyan chill glow spilling onto floor in front of the Glass Beverage Fridge
  addPool(480, 104, 50, 'rgba(56, 189, 248, 0.2)', 'rgba(0, 0, 0, 0)');
  // Warm appetizing amber glow in front of the Induction Noodle Cooker
  addPool(544, 104, 44, 'rgba(251, 146, 60, 0.19)', 'rgba(0, 0, 0, 0)');
  // Subtle crisp cyan CSM desk light bounce on the left
  addPool(96, 104, 48, 'rgba(34, 211, 238, 0.13)', 'rgba(0, 0, 0, 0)');

  // Side wall RGB light pillar floor wash onto West & East outer aisles
  for (const [py, color] of [
    [92, 'rgba(34, 211, 238, 0.15)'],
    [220, 'rgba(217, 70, 239, 0.15)'],
    [340, 'rgba(34, 211, 238, 0.15)'],
  ] as const) {
    addPool(44, py, 38, color, 'rgba(0, 0, 0, 0)');
    addPool(596, py, 38, color, 'rgba(0, 0, 0, 0)');
  }
}

/** 3. Architectural acoustic wall with illuminated Nanoleaf geometric LEDs & brushed-titanium marquee */
function paintBackWall(ctx: CanvasRenderingContext2D) {
  // Deep dark matte obsidian wall backing (y: 0..56)
  r(ctx, '#050812', 0, 0, CYBERNET_W, 56);
  // Brushed dark-titanium ceiling truss beam (y: 0..5)
  r(ctx, '#182238', 4, 0, CYBERNET_W - 8, 5);
  r(ctx, '#475569', 8, 1, CYBERNET_W - 16, 1);
  r(ctx, '#0f172a', 8, 3, CYBERNET_W - 16, 1);
  r(ctx, 'rgba(34, 211, 238, 0.55)', 8, 4, CYBERNET_W - 16, 1);
  for (let bx = 24; bx < CYBERNET_W - 20; bx += 48) {
    r(ctx, '#64748b', bx, 1, 3, 2);
  }

  // Soundproof slatted acoustic wall panels (y: 5..42)
  r(ctx, '#0b1120', 8, 5, CYBERNET_W - 16, 37);
  for (let x = 10; x < CYBERNET_W - 14; x += 22) {
    r(ctx, '#10192e', x, 7, 18, 33);
    r(ctx, '#15223d', x + 2, 9, 14, 29);
    for (let ry = 12; ry < 36; ry += 5) {
      r(ctx, '#0b1222', x + 3, ry, 12, 2);
    }
  }

  // ILLUMINATED NANOLEAF-STYLE GEOMETRIC LED ACCENT TRIANGLES & BARS flanking the signage boards
  const paintNanoleafTri = (pts: readonly [number, number][], glow: string, edge: string, core: string) => {
    fillPoly(ctx, pts, glow, edge, 1.4);
    const cx = Math.round((pts[0]![0] + pts[1]![0] + pts[2]![0]) / 3);
    const cy = Math.round((pts[0]![1] + pts[1]![1] + pts[2]![1]) / 3);
    r(ctx, core, cx - 1, cy - 1, 2, 2);
  };
  // Far-left Nanoleaf geometric cluster (x: 10..34)
  paintNanoleafTri(
    [
      [13, 22],
      [25, 10],
      [33, 22],
    ],
    'rgba(34, 211, 238, 0.24)',
    '#22d3ee',
    '#e0f2fe',
  );
  paintNanoleafTri(
    [
      [13, 25],
      [33, 25],
      [23, 37],
    ],
    'rgba(245, 158, 11, 0.22)',
    '#fbbf24',
    '#fef3c7',
  );
  // Left-inner Nanoleaf LED accent chevron bars flanking marquee (x: 148..162)
  pxLine(ctx, '#fbbf24', 150, 12, 158, 22, 2);
  pxLine(ctx, '#22d3ee', 158, 22, 150, 34, 2);
  pxLine(ctx, '#e0f2fe', 157, 22, 151, 32, 1);

  // Right-inner Nanoleaf LED accent chevron bars flanking marquee (x: 478..492)
  pxLine(ctx, '#e879f9', 490, 12, 482, 22, 2);
  pxLine(ctx, '#22d3ee', 482, 22, 490, 34, 2);
  pxLine(ctx, '#e0f2fe', 483, 22, 489, 32, 1);

  // Far-right Nanoleaf geometric cluster (x: 606..630)
  paintNanoleafTri(
    [
      [607, 22],
      [617, 10],
      [627, 22],
    ],
    'rgba(232, 121, 249, 0.24)',
    '#e879f9',
    '#fae8ff',
  );
  paintNanoleafTri(
    [
      [607, 25],
      [627, 25],
      [617, 37],
    ],
    'rgba(34, 211, 238, 0.24)',
    '#22d3ee',
    '#e0f2fe',
  );

  // Architectural brushed-titanium horizontal RGB dado rail (y: 42..46)
  r(ctx, '#1e293b', 8, 42, CYBERNET_W - 16, 4);
  r(ctx, '#090f1d', 10, 43, CYBERNET_W - 20, 2);
  r(ctx, '#22d3ee', 12, 43, 186, 2);
  r(ctx, '#a5f3fc', 24, 43, 160, 1);
  r(ctx, '#e879f9', 202, 43, 236, 2);
  r(ctx, '#fae8ff', 220, 43, 200, 1);
  r(ctx, '#22d3ee', 442, 43, 186, 2);
  r(ctx, '#a5f3fc', 456, 43, 160, 1);

  // Lower dark metallic backsplash behind counters (y: 46..58)
  r(ctx, '#09101f', 28, 46, CYBERNET_W - 56, 12);
  for (let tx = 32; tx < CYBERNET_W - 32; tx += 14) {
    r(ctx, '#162138', tx, 46, 1, 12);
  }

  // 3A. CENTER BRUSHED-TITANIUM ESPORTS MARQUEE CHASSIS (x: 162..478, y: 5..41, w: 316, h: 36)
  r(ctx, 'rgba(2, 6, 23, 0.72)', 165, 41, 312, 3); // grounded drop shadow
  r(ctx, '#1e293b', 162, 5, 316, 36); // brushed titanium outer housing
  r(ctx, '#475569', 164, 5, 312, 1); // metallic top chamfer sheen
  r(ctx, '#040812', 164, 7, 312, 32); // recessed inner chassis
  r(ctx, '#070d1c', 167, 10, 306, 26); // crisp dark high-contrast text canvas
  // Dual-layer neon rim: Electric Cyan top + Neon Magenta-Violet bottom
  r(ctx, 'rgba(34, 211, 238, 0.25)', 162, 4, 316, 3);
  r(ctx, '#22d3ee', 164, 6, 312, 2);
  r(ctx, '#e0f2fe', 180, 6, 280, 1);
  r(ctx, 'rgba(232, 121, 249, 0.25)', 162, 39, 316, 3);
  r(ctx, '#e879f9', 164, 38, 312, 2);
  r(ctx, '#fae8ff', 180, 39, 280, 1);
  // Brushed-titanium beveled side end-caps with cyan/magenta accent inlays
  r(ctx, '#334155', 162, 7, 4, 32);
  r(ctx, '#334155', 474, 7, 4, 32);
  r(ctx, '#22d3ee', 163, 9, 2, 13);
  r(ctx, '#e879f9', 163, 24, 2, 13);
  r(ctx, '#22d3ee', 475, 9, 2, 13);
  r(ctx, '#e879f9', 475, 24, 2, 13);
  // Corner titanium hex bolts
  for (const [bx, by] of [
    [169, 11],
    [468, 11],
    [169, 33],
    [468, 33],
  ] as const) {
    r(ctx, '#64748b', bx, by, 3, 2);
    r(ctx, '#38bdf8', bx + 1, by, 1, 1);
  }
  // Twin corner architectural spotlights flanking marquee
  for (const [sx, tint] of [
    [157, '#22d3ee'],
    [483, '#e879f9'],
  ] as const) {
    oval(ctx, tint === '#22d3ee' ? 'rgba(34, 211, 238, 0.22)' : 'rgba(232, 121, 249, 0.22)', sx, 22, 6, 11);
    r(ctx, '#334155', sx - 2, 9, 4, 26);
    r(ctx, tint, sx - 1, 11, 2, 22);
    r(ctx, '#ffffff', sx, 14, 1, 16);
  }

  // 3B. LEFT UPPER BACK WALL — TITANIUM GOLD PROMO DIGITAL SIGNAGE (x: 36..148, y: 8..38)
  r(ctx, 'rgba(2, 6, 23, 0.6)', 38, 38, 110, 3);
  r(ctx, '#334155', 36, 8, 112, 30); // brushed titanium housing
  r(ctx, '#f59e0b', 37, 9, 110, 28); // luminous gold bezel
  r(ctx, '#080d1a', 39, 11, 106, 24); // dark contrast screen
  r(ctx, '#fef08a', 43, 11, 98, 1); // subtle gold top LED edge
  r(ctx, '#b45309', 43, 34, 98, 1);
  r(ctx, '#fbbf24', 41, 14, 2, 2);
  r(ctx, '#fbbf24', 141, 14, 2, 2);

  // 3C. RIGHT UPPER BACK WALL — TITANIUM PANTRY DIGITAL MENU SIGNAGE (x: 492..604, y: 8..38)
  r(ctx, 'rgba(2, 6, 23, 0.6)', 494, 38, 110, 3);
  r(ctx, '#334155', 492, 8, 112, 30); // brushed titanium housing
  r(ctx, '#ef4444', 493, 9, 110, 14); // Sting crimson top trim
  r(ctx, '#22d3ee', 493, 23, 110, 14); // chilled cyan bottom trim
  r(ctx, '#080d1a', 495, 11, 106, 24); // dark contrast screen
  r(ctx, '#fca5a5', 499, 11, 98, 1);
  r(ctx, '#a5f3fc', 499, 34, 98, 1);
  r(ctx, '#f87171', 497, 14, 2, 2);
  r(ctx, '#67e8f9', 597, 14, 2, 2);
  // Note: High-DPI crisp Vietnamese signage text for all 3 back-wall boards is overlaid in CyberNetScene at resolution 3
}

/** 4. Continuous 3-Zone Luxury Counter & Championship Stage (x: 32..608, y: 46..96) */
function paintServiceStageCounter(ctx: CanvasRenderingContext2D) {
  // Continuous grounded shadow & glowing under-counter RGB LED reflection
  r(ctx, 'rgba(2, 6, 23, 0.62)', 32, 96, 576, 5);
  r(ctx, 'rgba(34, 211, 238, 0.24)', 36, 95, 160, 3);
  r(ctx, 'rgba(251, 191, 36, 0.26)', 204, 95, 232, 3);
  r(ctx, 'rgba(56, 189, 248, 0.22)', 444, 95, 84, 3);
  r(ctx, 'rgba(249, 115, 22, 0.22)', 528, 95, 76, 3);

  // Base continuous counter hull (x: 32..608, y: 56..96)
  r(ctx, '#0a101f', 32, 56, 576, 40);
  r(ctx, '#1a2438', 34, 58, 572, 24); // brushed dark-slate titanium countertop
  r(ctx, '#475569', 34, 58, 572, 2); // brushed steel top edge highlight
  r(ctx, '#64748b', 36, 58, 568, 1); // fine specular edge
  r(ctx, '#070c17', 34, 80, 572, 2); // recessed countertop overhang shadow

  // Front facade with vertical brushed-titanium acoustic slats & recessed LED kickplate (y: 82..96)
  r(ctx, '#09101d', 32, 82, 576, 14);
  for (let sx = 36; sx < 604; sx += 7) {
    r(ctx, '#162238', sx, 83, 4, 10);
    r(ctx, '#283956', sx, 83, 1, 10);
  }
  // Glowing LED kickplate strip along bottom edge
  r(ctx, '#22d3ee', 34, 93, 162, 2);
  r(ctx, '#a5f3fc', 44, 93, 142, 1);
  r(ctx, '#fbbf24', 204, 93, 232, 2);
  r(ctx, '#fef08a', 224, 93, 192, 1);
  r(ctx, '#38bdf8', 444, 93, 82, 2);
  r(ctx, '#f97316', 526, 93, 80, 2);

  // Sleek brushed-steel zone divider pillars (Left: 32..198, Center Stage: 202..438, Right: 442..608)
  for (const dx of [198, 439]) {
    r(ctx, '#0f172a', dx - 1, 53, 6, 43);
    r(ctx, '#64748b', dx, 54, 4, 42);
    r(ctx, '#cbd5e1', dx, 54, 1, 42);
    r(ctx, '#22d3ee', dx + 1, 56, 2, 38);
  }

  // =========================================================================
  // ZONE 1 (LEFT, x: 32..198): QUẦY THU NGÂN CSM
  // =========================================================================

  // 1a. Dual Curved CSM Admin Monitors (x: 39..109, y: 50..77)
  // Left Curved Admin Screen: Live 10-PC CyberNet room map grid!
  r(ctx, '#020617', 39, 51, 34, 21);
  r(ctx, '#475569', 41, 50, 30, 1); // subtle curved upper bevel apex
  r(ctx, '#0b1426', 41, 53, 30, 17);
  r(ctx, '#0284c7', 42, 54, 28, 2); // CSM title bar
  r(ctx, '#a5f3fc', 43, 54, 10, 1);
  // 10-PC live status grid (2 wings × 2 rows)
  for (let i = 0; i < 4; i++) {
    r(ctx, i === 1 ? '#f43f5e' : '#22c55e', 43 + i * 7, 58, 5, 3);
    r(ctx, i === 0 ? '#f472b6' : '#38bdf8', 43 + i * 7, 63, 5, 3);
  }
  r(ctx, '#22d3ee', 43, 68, 12, 1); // online status footer
  r(ctx, '#fbbf24', 58, 68, 11, 1);
  r(ctx, '#64748b', 54, 72, 5, 4); // brushed aluminum stand
  r(ctx, '#334155', 48, 75, 16, 2);
  r(ctx, '#94a3b8', 50, 75, 12, 1);

  // Right Curved Admin Screen: Revenue bar chart & top-up monitor
  r(ctx, '#020617', 75, 51, 34, 21);
  r(ctx, '#475569', 77, 50, 30, 1);
  r(ctx, '#0b1a30', 77, 53, 30, 17);
  r(ctx, '#f59e0b', 78, 54, 28, 2);
  r(ctx, '#fef08a', 79, 54, 12, 1);
  // Revenue bar chart
  r(ctx, '#22c55e', 79, 64, 4, 5);
  r(ctx, '#22d3ee', 85, 61, 4, 8);
  r(ctx, '#a855f7', 91, 59, 4, 10);
  r(ctx, '#fbbf24', 97, 57, 4, 12);
  r(ctx, '#f472b6', 103, 60, 3, 9);
  r(ctx, '#64748b', 90, 72, 5, 4);
  r(ctx, '#334155', 84, 75, 16, 2);
  r(ctx, '#94a3b8', 86, 75, 12, 1);

  // 1b. Dual Illuminated RGB Headset Charging Stands (x: 114..150, y: 51..77)
  for (const [hx, accent, hi] of [
    [115, '#22d3ee', '#a5f3fc'],
    [134, '#e879f9', '#fae8ff'],
  ] as const) {
    r(ctx, '#64748b', hx + 5, 55, 2, 20); // chrome stem
    r(ctx, '#cbd5e1', hx + 5, 55, 1, 18); // specular highlight
    r(ctx, '#0f172a', hx + 1, 74, 10, 4); // weighted RGB charging base
    r(ctx, accent, hx + 2, 76, 8, 1); // glowing base ring
    // Over-ear RGB headset resting on stand
    r(ctx, '#070b14', hx + 1, 51, 10, 4);
    r(ctx, accent, hx + 2, 52, 8, 2);
    r(ctx, hi, hx + 4, 52, 4, 1);
    r(ctx, '#070b14', hx, 55, 4, 10);
    r(ctx, '#070b14', hx + 8, 55, 4, 10);
    r(ctx, accent, hx + 1, 57, 2, 6);
    r(ctx, accent, hx + 9, 57, 2, 6);
    r(ctx, hi, hx + 1, 59, 1, 2);
    r(ctx, hi, hx + 10, 59, 1, 2);
  }

  // 1c. Sleek POS Terminal with Receipt & Fanned Glowing VIP Gold & Cyan Member Cards (x: 155..194, y: 56..78)
  r(ctx, '#0b1120', 155, 60, 17, 16); // angled POS housing
  r(ctx, '#334155', 156, 61, 15, 14);
  r(ctx, '#020617', 158, 63, 11, 7); // touch screen
  r(ctx, '#22c55e', 159, 64, 9, 3); // glowing approved bar
  r(ctx, '#86efac', 160, 65, 5, 1);
  r(ctx, '#cbd5e1', 158, 72, 11, 2); // keypad / card slot
  // Printed receipt ribbon peeking cleanly out of top slot
  r(ctx, '#f8fafc', 159, 55, 8, 6);
  r(ctx, '#94a3b8', 160, 57, 6, 1);
  r(ctx, '#cbd5e1', 160, 59, 4, 1);
  // Fanned glowing VIP Cyan & VIP Gold Member Keycards
  r(ctx, '#0284c7', 176, 64, 12, 8);
  r(ctx, '#22d3ee', 177, 65, 10, 2);
  r(ctx, '#e0f2fe', 178, 68, 3, 2); // smart chip
  r(ctx, '#d97706', 181, 69, 12, 8);
  r(ctx, '#fbbf24', 182, 70, 10, 2);
  r(ctx, '#fef08a', 183, 73, 3, 2); // gold VIP chip
  // Brushed-steel counter front trim + glowing CSM cyan status bar
  r(ctx, '#334155', 46, 85, 138, 6);
  r(ctx, '#082f49', 48, 86, 134, 4);
  r(ctx, '#22d3ee', 52, 87, 126, 2);
  r(ctx, '#a5f3fc', 68, 87, 94, 1);

  // =========================================================================
  // ZONE 2 (CENTER, x: 202..438): CHAMPIONSHIP STAGE & TROPHY VAULTS
  // =========================================================================
  // Raised tiered dark-obsidian podium with brushed-gold architectural trim
  r(ctx, '#09101f', 202, 50, 236, 32);
  r(ctx, '#162038', 204, 52, 232, 28);
  r(ctx, '#d97706', 203, 79, 234, 3); // gold podium step lip
  r(ctx, '#fbbf24', 205, 79, 230, 2);
  r(ctx, '#fef08a', 220, 79, 200, 1); // gold specular rim
  // Recessed theatrical warm-gold stage uplights along front facade
  for (const ux of [226, 274, 320, 366, 414]) {
    r(ctx, '#78350f', ux - 6, 85, 12, 5);
    r(ctx, '#fbbf24', ux - 4, 86, 8, 3);
    r(ctx, '#fef9c3', ux - 2, 87, 4, 1);
  }

  // 2a. Left Glass Trophy Vault — Gleaming Multi-Tone Gold Championship Cup (x: 207..249, y: 45..80)
  r(ctx, '#475569', 207, 45, 42, 35); // brushed titanium vault frame
  r(ctx, '#94a3b8', 207, 45, 42, 1);
  r(ctx, '#0e7490', 208, 46, 40, 33); // illuminated glass edge
  r(ctx, '#0d1b33', 210, 48, 36, 29); // deep navy showcase interior
  // Radiant warm golden theatrical spotlight cone inside trophy vault!
  fillPoly(
    ctx,
    [
      [219, 48],
      [237, 48],
      [245, 76],
      [211, 76],
    ],
    'rgba(251, 191, 36, 0.24)',
  );
  r(ctx, '#fef9c3', 217, 48, 22, 2); // top warm gallery spotlight bar
  // Royal crimson velvet pedestal with engraved brass plaque
  r(ctx, '#450a0a', 216, 71, 24, 6);
  r(ctx, '#991b1b', 217, 71, 22, 4);
  r(ctx, '#dc2626', 219, 71, 18, 2);
  r(ctx, '#fbbf24', 223, 74, 10, 2); // brass champion plaque
  // Gleaming Multi-Tone Gold Championship Cup!
  r(ctx, '#92400e', 220, 53, 16, 12); // rich bronze-gold rim shadow
  r(ctx, '#f59e0b', 221, 53, 14, 11); // sculpted chalice bowl
  r(ctx, '#fbbf24', 222, 54, 10, 9);
  r(ctx, '#fef08a', 223, 54, 4, 7); // glossy mirror specular
  r(ctx, '#ffffff', 224, 55, 2, 3); // crisp star glint
  // Sculpted trophy ear handles
  r(ctx, '#d97706', 217, 55, 3, 6);
  r(ctx, '#fbbf24', 218, 56, 2, 4);
  r(ctx, '#d97706', 236, 55, 3, 6);
  r(ctx, '#fbbf24', 236, 56, 2, 4);
  // Fluted stem & wide gold foot
  r(ctx, '#b45309', 226, 64, 4, 5);
  r(ctx, '#fde047', 227, 64, 2, 4);
  r(ctx, '#f59e0b', 221, 68, 14, 3);
  r(ctx, '#fef08a', 223, 68, 8, 1);
  // Crisp diagonal glass reflection streaks
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.28)', 211 + i * 2, 49 + i * 3, 2, 2);
  }

  // 2b. Center Wide Crisp Live Esports Leaderboard Jumbotron (x: 254..386, y: 46..80)
  r(ctx, '#020617', 254, 46, 132, 34);
  r(ctx, '#475569', 255, 46, 130, 1);
  r(ctx, '#22d3ee', 255, 47, 130, 32); // glowing cyan jumbotron trim
  r(ctx, '#060c1a', 257, 49, 126, 28); // deep obsidian display canvas
  r(ctx, '#181842', 257, 49, 126, 11); // dark indigo header band for crisp high-DPI title
  r(ctx, '#fbbf24', 257, 60, 126, 1); // gold leaderboard divider
  // Subtle pixel telemetry bars along bottom edge
  for (let b = 0; b < 18; b++) {
    const bh = 2 + ((b * 5 + 3) % 4);
    const bc = b % 3 === 0 ? '#22d3ee' : b % 3 === 1 ? '#e879f9' : '#fbbf24';
    r(ctx, bc, 263 + b * 6, 76 - bh, 4, bh);
  }

  // 2c. Right Glass MVP Shield & Framed HNT Pro Team Jersey Case (x: 391..433, y: 45..80)
  r(ctx, '#475569', 391, 45, 42, 35);
  r(ctx, '#94a3b8', 391, 45, 42, 1);
  r(ctx, '#a21caf', 392, 46, 40, 33); // violet-magenta glass rim
  r(ctx, '#111630', 394, 48, 36, 29);
  // Warm golden-magenta spotlight cone inside right case
  fillPoly(
    ctx,
    [
      [402, 48],
      [422, 48],
      [429, 76],
      [395, 76],
    ],
    'rgba(232, 121, 249, 0.2)',
  );
  r(ctx, '#fae8ff', 401, 48, 22, 2);
  // Royal navy velvet pedestal
  r(ctx, '#172554', 398, 71, 28, 6);
  r(ctx, '#2563eb', 400, 71, 24, 3);
  // Gleaming Silver-Cyan & Gold MVP Esports Shield (left half of case)
  r(ctx, '#0284c7', 399, 55, 13, 13);
  r(ctx, '#e0f2fe', 400, 56, 11, 10);
  r(ctx, '#22d3ee', 402, 58, 7, 6);
  r(ctx, '#fbbf24', 404, 60, 3, 3);
  r(ctx, '#ffffff', 405, 60, 1, 1);
  // Framed HNT Pro Team Esports Jersey mounted beside shield (right half of case)
  r(ctx, '#334155', 414, 52, 14, 18); // jersey display backing frame
  r(ctx, '#0f172a', 416, 54, 10, 14); // dark pro jersey torso
  r(ctx, '#0f172a', 414, 55, 2, 5); // left sleeve
  r(ctx, '#0f172a', 426, 55, 2, 5); // right sleeve
  r(ctx, '#22d3ee', 416, 55, 10, 2); // cyan shoulder stripe
  r(ctx, '#fbbf24', 419, 54, 4, 2); // gold collar V
  r(ctx, '#dc2626', 417, 60, 8, 3); // crimson HNT chest chevron
  r(ctx, '#fef08a', 420, 61, 2, 1); // gold team crest
  // Crisp glass reflection streaks
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.25)', 395 + i * 2, 49 + i * 3, 2, 2);
  }

  // =========================================================================
  // ZONE 3 (RIGHT, x: 442..608): BẾP MÌ TRỨNG & TỦ NƯỚC 24/7
  // =========================================================================

  // 3a. Backlit Chilled Glass 3-Tier Beverage Refrigerator (x: 446..514, y: 45..86)
  r(ctx, '#475569', 446, 45, 68, 41); // brushed stainless housing
  r(ctx, '#94a3b8', 447, 45, 66, 1);
  r(ctx, '#0284c7', 447, 46, 66, 39); // icy blue glass frame
  r(ctx, '#092340', 449, 48, 62, 35); // backlit chilled blue interior
  r(ctx, 'rgba(56, 189, 248, 0.28)', 449, 48, 62, 35);
  // Interior crisp white-cyan vertical & top fridge LEDs
  r(ctx, '#e0f2fe', 451, 48, 58, 2);
  r(ctx, '#7dd3fc', 449, 50, 1, 32);
  r(ctx, '#7dd3fc', 510, 50, 1, 32);
  // 3 stainless chrome shelf bars
  r(ctx, '#cbd5e1', 450, 60, 60, 1);
  r(ctx, '#cbd5e1', 450, 71, 60, 1);
  r(ctx, '#cbd5e1', 450, 81, 60, 1);
  // Tier 1: 6 vivid Red Sting Dâu bottles
  for (let i = 0; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#ffffff', bx + 2, 51, 2, 2); // white cap
    r(ctx, '#ef4444', bx, 53, 6, 7); // crimson Sting body
    r(ctx, '#fbbf24', bx + 1, 55, 4, 2); // golden Sting label
    r(ctx, '#fca5a5', bx + 1, 53, 1, 6); // glass specular highlight
  }
  // Tier 2: 6 black & neon-green Monster Energy cans
  for (let i = 0; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#e2e8f0', bx + 1, 62, 4, 1); // aluminum lid
    r(ctx, '#090d1a', bx, 63, 6, 8); // matte black can
    r(ctx, '#22c55e', bx + 1, 64, 4, 5); // iconic neon green M emblem
    r(ctx, '#86efac', bx + 2, 65, 2, 3);
  }
  // Tier 3: 4 Gold-Blue Red Bull cans + 2 Chilled Iced Tea (Trà Đá) cups with straws
  for (let i = 0; i < 4; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#facc15', bx, 73, 6, 8);
    r(ctx, '#2563eb', bx + 3, 73, 3, 8);
    r(ctx, '#ef4444', bx + 2, 76, 2, 2);
  }
  for (let i = 4; i < 6; i++) {
    const bx = 453 + i * 9;
    r(ctx, '#22d3ee', bx + 3, 71, 1, 3); // cool straw
    r(ctx, '#e0f2fe', bx, 73, 6, 8); // frosted cup rim
    r(ctx, '#b45309', bx + 1, 75, 4, 5); // chilled amber iced tea
    r(ctx, '#bae6fd', bx + 1, 74, 2, 2); // floating ice cube
  }
  // Diagonal glass reflection streaks + stainless vertical door handle + digital temp readout
  for (let i = 0; i < 12; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.32)', 451 + i * 2, 49 + i * 2.6, 3, 2);
    r(ctx, 'rgba(255, 255, 255, 0.18)', 485 + i, 49 + i * 2.6, 2, 2);
  }
  r(ctx, '#e2e8f0', 511, 55, 2, 22);
  r(ctx, '#38bdf8', 503, 46, 5, 2); // chilled 3°C LED indicator

  // 3b. Sleek Dual-Burner Glass Induction Stove with Bubbling Golden Mì Xào Pot (x: 519..556, y: 56..82)
  r(ctx, '#050812', 519, 57, 37, 23); // glossy black glass induction hob
  r(ctx, '#475569', 520, 58, 35, 21); // slim stainless bezel
  r(ctx, '#0b101d', 521, 59, 33, 19); // ceramic cooktop surface
  // Left micro simmer ring & touch control LED dots
  oval(ctx, '#1e293b', 526, 68, 3, 4);
  r(ctx, '#ef4444', 524, 76, 3, 1);
  r(ctx, '#fb923c', 531, 76, 5, 1);
  r(ctx, '#22c55e', 540, 76, 3, 1);
  // Active glowing red-orange induction heat ring under bubbling stainless pot (centered at 538, 68)
  oval(ctx, 'rgba(239, 68, 68, 0.45)', 538, 68, 13, 9);
  oval(ctx, '#dc2626', 538, 68, 11, 7);
  oval(ctx, '#94a3b8', 538, 67, 10, 7); // gleaming stainless steel pot outer rim
  oval(ctx, '#f1f5f9', 538, 67, 9, 6);
  oval(ctx, '#b45309', 538, 67, 8, 5); // rich savory golden broth
  oval(ctx, '#f59e0b', 538, 67, 6, 4); // wavy ramen noodles
  r(ctx, '#fef08a', 535, 66, 3, 2); // golden egg highlight
  r(ctx, '#7f1d1d', 539, 68, 3, 2); // tender beef slice
  r(ctx, '#22c55e', 540, 65, 3, 2); // chopped green scallions
  r(ctx, '#ef4444', 535, 69, 2, 1); // fresh chili fleck
  // Pot stainless side handles
  r(ctx, '#94a3b8', 525, 66, 3, 3);
  r(ctx, '#94a3b8', 548, 66, 3, 3);
  // Warm kitchen readout accent bar on counter front facade
  r(ctx, '#334155', 520, 85, 78, 6);
  r(ctx, '#450a0a', 522, 86, 74, 4);
  r(ctx, '#f97316', 525, 87, 36, 2);
  r(ctx, '#ef4444', 565, 87, 28, 2);

  // 3c. Freshly Plated Mì Xào 2 Trứng Ốp La Lòng Đào + Xúc Xích + Hành Lá (x: 558..582, y: 59..78)
  oval(ctx, '#334155', 570, 70, 11, 7); // plate shadow
  oval(ctx, '#f8fafc', 570, 69, 11, 6); // crisp white ceramic oval plate
  oval(ctx, '#ea580c', 570, 69, 9, 4); // glistening fried noodles
  // Two sunny-side-up eggs with runny golden-orange yolks (2 trứng ốp la lòng đào!)
  r(ctx, '#ffffff', 563, 66, 6, 4);
  r(ctx, '#f59e0b', 564, 67, 4, 2);
  r(ctx, '#fef08a', 565, 67, 2, 1);
  r(ctx, '#ffffff', 569, 68, 6, 4);
  r(ctx, '#f59e0b', 570, 69, 4, 2);
  r(ctx, '#fef08a', 571, 69, 2, 1);
  // Seared sausage slices & fresh green scallions
  r(ctx, '#ef4444', 574, 66, 3, 3);
  r(ctx, '#991b1b', 575, 67, 1, 1);
  r(ctx, '#22c55e', 566, 71, 5, 1);
  r(ctx, '#4ade80', 572, 65, 3, 1);

  // 3d. Stacked Ceramic Bowls & Spice / Chili Jars (x: 583..606, y: 56..80)
  for (let b = 0; b < 3; b++) {
    const by = 74 - b * 4;
    oval(ctx, '#64748b', 591, by + 1, 7, 3);
    oval(ctx, '#f8fafc', 591, by, 7, 3);
    r(ctx, '#ef4444', 587, by, 8, 1); // classic crimson bowl rim
  }
  // Crispy topping jar & red satay chili jar (sa tế)
  r(ctx, '#f59e0b', 599, 60, 6, 9);
  r(ctx, '#fde047', 600, 62, 2, 5);
  r(ctx, '#ef4444', 600, 59, 4, 2);
  r(ctx, '#dc2626', 599, 71, 6, 8);
  r(ctx, '#fca5a5', 600, 73, 2, 4);
  r(ctx, '#f8fafc', 600, 70, 4, 2);
}

/** 5. Acoustic Side Walls, Titanium RGB Pillars, Crisp Posters, Evening Bokeh Windows & South Exit Mat */
function paintPerimeterWalls(ctx: CanvasRenderingContext2D) {
  // LEFT & RIGHT ACOUSTIC SIDE WALLS (x: 0..32 and x: 608..640, y: 56..384)
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? 0 : CYBERNET_W - TILE;
    r(ctx, '#050812', x, 56, TILE, CYBERNET_H - 56);
    r(ctx, '#0f172a', x + 3, 56, 26, 328);
    // Brushed dark-titanium architectural molding edge
    r(ctx, '#1e293b', side === 'left' ? x + 26 : x + 2, 56, 4, 328);
    r(ctx, '#475569', side === 'left' ? x + 29 : x + 2, 56, 1, 328);

    // Textured acoustic wall panels running vertically
    for (let py = 62; py < 376; py += 26) {
      r(ctx, '#152038', x + 6, py, 18, 22);
      r(ctx, '#0c1324', x + 8, py + 2, 14, 18);
      r(ctx, '#1c2b4a', x + 9, py + 5, 12, 2);
      r(ctx, '#1c2b4a', x + 9, py + 11, 12, 2);
      r(ctx, '#1c2b4a', x + 9, py + 17, 12, 2);
    }

    // 3 SLEEK VERTICAL TITANIUM-FRAMED RGB LIGHT PILLARS per side wall
    const pillars: [number, string, string, string][] = [
      [66, '#22d3ee', '#e0f2fe', 'rgba(34, 211, 238, 0.24)'],
      [194, '#e879f9', '#fae8ff', 'rgba(232, 121, 249, 0.24)'],
      [314, '#22d3ee', '#e0f2fe', 'rgba(34, 211, 238, 0.24)'],
    ];
    for (const [py, mainC, coreC, haloC] of pillars) {
      const lx = side === 'left' ? x + 22 : x + 6;
      r(ctx, haloC, lx - 3, py - 2, 10, 56);
      r(ctx, '#475569', lx - 1, py - 1, 6, 54); // brushed titanium housing
      r(ctx, '#090d1a', lx, py, 4, 52);
      r(ctx, mainC, lx, py + 2, 4, 48);
      r(ctx, coreC, lx + 1, py + 4, 2, 44);
      // Chamfered titanium end-caps
      r(ctx, '#94a3b8', lx - 1, py - 1, 6, 2);
      r(ctx, '#94a3b8', lx - 1, py + 51, 6, 2);
    }

    // 2 CRISP FRAMED ESPORTS POSTERS per side wall (y: 130..180 & y: 256..304)
    const posterX = side === 'left' ? x + 5 : x + 7;
    if (side === 'left') {
      // Poster 1 (Upper Left): "HNT CUP" Golden Championship Poster
      r(ctx, '#475569', posterX - 1, 129, 22, 52);
      r(ctx, '#020617', posterX, 130, 20, 50);
      r(ctx, '#f59e0b', posterX + 1, 131, 18, 48);
      r(ctx, '#16143b', posterX + 2, 132, 16, 46);
      r(ctx, '#22d3ee', posterX + 3, 134, 14, 3);
      // Detailed mini golden trophy art
      r(ctx, '#fbbf24', posterX + 6, 143, 8, 9);
      r(ctx, '#fef08a', posterX + 7, 144, 3, 6);
      r(ctx, '#f59e0b', posterX + 4, 145, 2, 4);
      r(ctx, '#f59e0b', posterX + 14, 145, 2, 4);
      r(ctx, '#d97706', posterX + 9, 152, 2, 5);
      r(ctx, '#fbbf24', posterX + 6, 157, 8, 3);
      r(ctx, '#090d1a', posterX + 3, 166, 14, 10); // crisp title plaque

      // Poster 2 (Lower Left): "280Hz" Electric Cyan Speed-Wave Poster
      r(ctx, '#475569', posterX - 1, 255, 22, 50);
      r(ctx, '#020617', posterX, 256, 20, 48);
      r(ctx, '#22d3ee', posterX + 1, 257, 18, 46);
      r(ctx, '#07223a', posterX + 2, 258, 16, 44);
      // Electric lightning speed-bolt emblem
      r(ctx, '#67e8f9', posterX + 10, 262, 4, 6);
      r(ctx, '#ffffff', posterX + 8, 268, 6, 4);
      r(ctx, '#22d3ee', posterX + 6, 272, 8, 4);
      r(ctx, '#67e8f9', posterX + 8, 276, 4, 8);
      r(ctx, '#090d1a', posterX + 3, 290, 14, 10);
    } else {
      // Poster 3 (Upper Right): "RTX 4070 Ti" Emerald-Cyan GPU Graphics Poster
      r(ctx, '#475569', posterX - 1, 129, 22, 52);
      r(ctx, '#020617', posterX, 130, 20, 50);
      r(ctx, '#10b981', posterX + 1, 131, 18, 48);
      r(ctx, '#05191b', posterX + 2, 132, 16, 46);
      r(ctx, '#22c55e', posterX + 3, 134, 14, 3);
      // Dual GPU cooling fans art
      r(ctx, '#1e293b', posterX + 4, 142, 12, 22);
      oval(ctx, '#22c55e', posterX + 10, 148, 4, 4);
      oval(ctx, '#05191b', posterX + 10, 148, 2, 2);
      oval(ctx, '#22d3ee', posterX + 10, 158, 4, 4);
      oval(ctx, '#05191b', posterX + 10, 158, 2, 2);
      r(ctx, '#090d1a', posterX + 3, 166, 14, 10);

      // Poster 4 (Lower Right): "5V5 PRO" Magenta-Cyan Arena Crest Poster
      r(ctx, '#475569', posterX - 1, 255, 22, 50);
      r(ctx, '#020617', posterX, 256, 20, 48);
      r(ctx, '#e879f9', posterX + 1, 257, 18, 46);
      r(ctx, '#1b0f35', posterX + 2, 258, 16, 44);
      // Crossed esports arena crest
      r(ctx, '#22d3ee', posterX + 5, 264, 10, 14);
      r(ctx, '#f472b6', posterX + 7, 266, 6, 10);
      r(ctx, '#fef08a', posterX + 9, 268, 2, 6);
      r(ctx, '#090d1a', posterX + 3, 290, 14, 10);
    }
  }

  // BOTTOM STREET-FRONT DARK GLASS WALLS (Left: x 0..256, Right: x 384..640, y: 384..416)
  const bottomY = (CYBERNET_ROWS - 1) * TILE; // 384
  const wings: [number, number][] = [
    [0, 8 * TILE],
    [12 * TILE, 8 * TILE],
  ];
  for (const [wx, ww] of wings) {
    r(ctx, '#050812', wx, bottomY, ww, TILE);
    r(ctx, '#182238', wx + 2, bottomY + 2, ww - 4, 24);
    r(ctx, '#22d3ee', wx + 4, bottomY + 2, ww - 8, 2); // sleek cyan LED sill
    r(ctx, '#a5f3fc', wx + 18, bottomY + 2, ww - 36, 1);
    r(ctx, '#0a1120', wx + 4, bottomY + 4, ww - 8, 20);
    r(ctx, '#04070e', wx + 2, bottomY + 26, ww - 4, 6); // heavy street curb

    // 2 Tinted Street-Front Glass Windows per wing with soft Biên Hòa evening bokeh
    const winStart = wx === 0 ? 44 : 422;
    for (let i = 0; i < 2; i++) {
      const gx = winStart + i * 94;
      r(ctx, '#475569', gx, bottomY + 6, 78, 16); // brushed aluminum window frame
      r(ctx, '#071326', gx + 2, bottomY + 8, 74, 12); // deep night-tinted glass
      // Soft Biên Hòa evening streetlamp & neon signage bokeh orbs
      oval(ctx, 'rgba(251, 191, 36, 0.28)', gx + 14, bottomY + 13, 6, 4);
      oval(ctx, 'rgba(254, 240, 138, 0.24)', gx + 14, bottomY + 13, 3, 2);
      oval(ctx, 'rgba(34, 211, 238, 0.28)', gx + 38, bottomY + 12, 7, 4);
      oval(ctx, 'rgba(244, 114, 182, 0.26)', gx + 62, bottomY + 14, 6, 4);
      oval(ctx, 'rgba(251, 146, 60, 0.22)', gx + 50, bottomY + 16, 4, 2);
      // Subtle diagonal glass reflections
      pxLine(ctx, 'rgba(255, 255, 255, 0.16)', gx + 8, bottomY + 19, gx + 16, bottomY + 9, 1);
      pxLine(ctx, 'rgba(255, 255, 255, 0.14)', gx + 44, bottomY + 19, gx + 52, bottomY + 9, 1);
      // Sleek dark titanium window mullions
      r(ctx, '#1e293b', gx + 26, bottomY + 8, 2, 12);
      r(ctx, '#1e293b', gx + 52, bottomY + 8, 2, 12);
    }
  }

  // Brushed-titanium & glowing neon entrance doorposts flanking the 4-tile south doorway (x: 256..384)
  r(ctx, '#475569', 251, bottomY, 6, TILE);
  r(ctx, '#22d3ee', 252, bottomY, 4, TILE);
  r(ctx, '#f0f9ff', 253, bottomY + 2, 2, TILE - 4);
  r(ctx, '#475569', 383, bottomY, 6, TILE);
  r(ctx, '#22d3ee', 384, bottomY, 4, TILE);
  r(ctx, '#f0f9ff', 385, bottomY + 2, 2, TILE - 4);

  // Subtle floor shadow directly north of bottom street walls
  r(ctx, 'rgba(2, 6, 23, 0.42)', 32, bottomY - 3, 224, 3);
  r(ctx, 'rgba(2, 6, 23, 0.42)', 384, bottomY - 3, 224, 3);

  // CRISP GLOWING SOUTH ENTRANCE MAT centered at cols 8.5..11.5 (x: 266..374, y: 387..413)
  r(ctx, 'rgba(34, 211, 238, 0.22)', 263, 385, 114, 30);
  r(ctx, '#020617', 266, 387, 108, 26);
  r(ctx, '#22d3ee', 267, 388, 106, 24);
  r(ctx, '#091122', 269, 390, 102, 20); // sleek obsidian mat canvas
  r(ctx, '#38bdf8', 271, 392, 98, 1);
  r(ctx, '#38bdf8', 271, 407, 98, 1);
  for (let mx = 274; mx < 366; mx += 10) {
    r(ctx, 'rgba(34, 211, 238, 0.08)', mx, 393, 3, 14);
  }
  for (const [cx, cy] of [
    [270, 391],
    [367, 391],
    [270, 406],
    [367, 406],
  ] as const) {
    r(ctx, '#e879f9', cx, cy, 3, 3);
  }
  // Note: High-DPI crisp "↓ LỐI RA THỊ TRẤN" is overlaid in CyberNetScene at depth -9
}

/** Top-down-rear Ergonomic Secretlab / DXRacer Pro Gaming Chair facing north toward the monitors */
function paintProGamingChair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  w: number,
  variant: 'vip' | 'pro' | 'stream',
) {
  const isStream = variant === 'stream';
  const isVip = variant === 'vip';
  const mid = cx + Math.floor(w / 2);

  // Palette per tier:
  // VIP: Carbon black + crimson inserts + electric cyan wing bolsters
  // PRO: Carbon black + royal violet inserts + electric cyan bolsters
  // STREAM: Crisp snow-white shell + pastel rose-pink plush backrest + cute cat-ear headrest pillow!
  const shellOuter = isStream ? '#cbd5e1' : '#1e293b';
  const shellInner = isStream ? '#f8fafc' : '#0f172a';
  const mainBack = isStream ? '#f472b6' : isVip ? '#b91c1c' : '#4c1d95';
  const mainHi = isStream ? '#f9a8d4' : isVip ? '#ef4444' : '#7c3aed';
  const bolster = isStream ? '#ec4899' : '#22d3ee';
  const bolsterHi = isStream ? '#fce7f3' : '#a5f3fc';
  const armCol = isStream ? '#e2e8f0' : '#1e293b';

  // 1. Subtle 5-star caster wheelbase shadow & chrome/matte feet peeking underneath (y+14..y+17)
  oval(ctx, 'rgba(2, 6, 23, 0.58)', mid, topY + 15, Math.floor(w / 2) + 1, 3);
  r(ctx, '#334155', mid - 7, topY + 15, 3, 2); // rear-left caster foot
  r(ctx, '#334155', mid + 5, topY + 15, 3, 2); // rear-right caster foot
  r(ctx, '#475569', mid - 1, topY + 15, 2, 2); // rear-center caster hub
  r(ctx, '#64748b', mid - 6, topY + 15, 1, 1);
  r(ctx, '#64748b', mid + 6, topY + 15, 1, 1);

  // 2. Curved matte-black (or white-trimmed) 4D ergonomic armrests extending forward toward desk (y+2..y+11)
  r(ctx, INK, cx - 1, topY + 2, 4, 10);
  r(ctx, armCol, cx, topY + 3, 2, 8);
  r(ctx, '#475569', cx, topY + 3, 1, 7);
  r(ctx, INK, cx + w - 3, topY + 2, 4, 10);
  r(ctx, armCol, cx + w - 2, topY + 3, 2, 8);
  r(ctx, '#475569', cx + w - 2, topY + 3, 1, 7);

  // 3. Upper seat edge & tucked seat cushion glimpsed nearest the desk (y+1..y+6)
  r(ctx, INK, cx + 3, topY + 1, w - 6, 5);
  r(ctx, isStream ? '#f9a8d4' : '#111827', cx + 4, topY + 2, w - 8, 4);

  // 4. High Curved Winged Backrest facing viewer (rear 3/4 view, y+5..y+15)
  r(ctx, INK, cx + 1, topY + 5, w - 2, 11); // crisp outer silhouette
  r(ctx, shellOuter, cx + 2, topY + 6, w - 4, 9); // sculpted carbon/white shell
  r(ctx, shellInner, cx + 4, topY + 7, w - 8, 7); // recessed back panel

  // Angled racing side wings & glowing stitched bolsters wrapping around shoulders
  r(ctx, bolster, cx + 2, topY + 6, 3, 8);
  r(ctx, bolsterHi, cx + 3, topY + 7, 1, 6);
  r(ctx, bolster, cx + w - 5, topY + 6, 3, 8);
  r(ctx, bolsterHi, cx + w - 4, topY + 7, 1, 6);

  // Center tufted racing backrest panel with vertical diamond stitch & subtle rear crest
  r(ctx, mainBack, cx + 5, topY + 7, w - 10, 7);
  r(ctx, mainHi, cx + 7, topY + 8, w - 14, 2); // upper shoulder sheen
  r(ctx, 'rgba(7, 11, 20, 0.35)', cx + 7, topY + 11, w - 14, 1); // lumbar seam line
  r(ctx, bolsterHi, mid - 2, topY + 9, 4, 2); // embroidered esports chair logo badge

  // 5. Stitched Ergonomic Headrest / Neck Cushion peeking cleanly over top edge of backrest (y+3..y+6)
  r(ctx, INK, mid - 6, topY + 3, 12, 4);
  r(ctx, mainHi, mid - 5, topY + 4, 10, 2);
  r(ctx, bolsterHi, mid - 3, topY + 4, 6, 1);
  if (isStream) {
    // Cute pastel cat-ear headrest pillow accents on STREAM chairs!
    r(ctx, INK, mid - 7, topY + 1, 4, 3);
    r(ctx, '#f472b6', mid - 6, topY + 2, 2, 2);
    r(ctx, '#fce7f3', mid - 6, topY + 2, 1, 1);
    r(ctx, INK, mid + 3, topY + 1, 4, 3);
    r(ctx, '#f472b6', mid + 4, topY + 2, 2, 2);
    r(ctx, '#fce7f3', mid + 5, topY + 2, 1, 1);
  }
}

/** 6. Paints one flagship Luxury Gaming PC Station strictly inside its 1:1 blocker rect */
function paintGamingStation(ctx: CanvasRenderingContext2D, st: CyberNetStation, idx: number) {
  const { x, y, w } = st.rect;
  const isVip = st.tier === 'vip';
  const isStream = st.tier === 'stream';

  // Grounded contact shadow beneath desk
  r(ctx, 'rgba(2, 6, 23, 0.65)', x + 1, y + 21, w - 2, 5);

  // Carbon-fiber gaming desk hull & matte beveled surface (y..y+22)
  r(ctx, '#04070f', x, y, w, 22);
  r(ctx, isStream ? '#22132e' : '#121b30', x + 1, y + 1, w - 2, 19);
  r(ctx, isStream ? '#3a1d4f' : '#1f2d4c', x + 1, y + 1, w - 2, 2);
  // Subtle carbon-weave desk micro-texture
  for (let dx = x + 3; dx < x + w - 4; dx += 6) {
    r(ctx, isStream ? 'rgba(244, 114, 182, 0.06)' : 'rgba(148, 163, 184, 0.05)', dx, y + 4, 2, 1);
    r(ctx, isStream ? 'rgba(244, 114, 182, 0.06)' : 'rgba(148, 163, 184, 0.05)', dx + 3, y + 10, 2, 1);
  }

  // Glowing front desk RGB LED edge lip
  const deskLed = isStream ? '#f472b6' : isVip ? '#22d3ee' : '#a855f7';
  const deskLedHi = isStream ? '#fdf2f8' : isVip ? '#e0f2fe' : '#e9d5ff';
  r(ctx, deskLed, x + 1, y + 20, w - 2, 2);
  r(ctx, deskLedHi, x + 7, y + 20, w - 14, 1);

  // Clean dark titanium divider seam between adjacent stations in the same bank
  r(ctx, '#070b14', x, y, 1, 22);
  r(ctx, '#070b14', x + w - 1, y, 1, 22);

  if (isStream) {
    // =====================================================================
    // STREAMER BOOTH (STREAM 01..02, 62×40): Frosted Rose-Pink Glass + Ring Light + Dual Monitors + Boom Mic
    // =====================================================================
    // Frosted rose-pink acoustic glass booth side partitions
    r(ctx, 'rgba(244, 114, 182, 0.35)', x + 1, y + 1, 3, 20);
    r(ctx, '#f472b6', x + 1, y + 1, 2, 20);
    r(ctx, '#fce7f3', x + 1, y + 2, 1, 16);
    r(ctx, 'rgba(244, 114, 182, 0.35)', x + w - 4, y + 1, 3, 20);
    r(ctx, '#f472b6', x + w - 3, y + 1, 2, 20);
    r(ctx, '#fce7f3', x + w - 2, y + 2, 1, 16);

    // Side softbox key-light bar on left corner
    r(ctx, '#fdf2f8', x + 4, y + 3, 2, 7);
    r(ctx, '#fbcfe8', x + 5, y + 4, 1, 5);

    // Main Gaming + Facecam PiP Monitor (x+7..x+31, 24px wide)
    r(ctx, '#020617', x + 7, y + 2, 24, 14);
    r(ctx, '#64748b', x + 8, y + 2, 22, 1);
    r(ctx, '#2e1f6e', x + 8, y + 3, 22, 11); // vibrant stream gameplay screen
    r(ctx, '#38bdf8', x + 9, y + 5, 10, 6); // gameplay action scene
    r(ctx, '#f472b6', x + 11, y + 7, 5, 3);
    r(ctx, '#fef08a', x + 14, y + 4, 3, 2);
    // Crisp pink-framed bottom-right Facecam PiP inset box
    r(ctx, '#ec4899', x + 21, y + 8, 9, 6);
    r(ctx, '#fce7f3', x + 22, y + 9, 7, 4);
    r(ctx, '#f43f5e', x + 23, y + 9, 2, 2); // live red REC dot
    r(ctx, '#4c1d4b', x + 26, y + 10, 2, 3); // mini streamer silhouette

    // Glowing White Studio Ring Light mounted atop main monitor bezel!
    r(ctx, 'rgba(255, 255, 255, 0.35)', x + 14, y, 10, 3);
    r(ctx, '#ffffff', x + 15, y, 8, 2);
    r(ctx, '#f472b6', x + 17, y + 1, 4, 1);

    // Vertical Scrolling Live-Chat Monitor (x+33..x+44)
    r(ctx, '#020617', x + 33, y + 2, 11, 14);
    r(ctx, '#0c1324', x + 34, y + 3, 9, 12);
    r(ctx, '#f472b6', x + 35, y + 4, 6, 1);
    r(ctx, '#22d3ee', x + 35, y + 6, 7, 1);
    r(ctx, '#fde047', x + 35, y + 8, 5, 1);
    r(ctx, '#4ade80', x + 35, y + 10, 7, 1);
    r(ctx, '#e879f9', x + 35, y + 12, 6, 1);

    // Articulated Condenser Boom Mic Arm clamping left desk edge
    r(ctx, '#334155', x + 4, y + 16, 3, 3); // desk clamp
    pxLine(ctx, '#94a3b8', x + 5, y + 16, x + 10, y + 13, 1); // articulated arm
    r(ctx, '#0f172a', x + 9, y + 12, 4, 3); // shockmount & condenser mic capsule
    r(ctx, '#22d3ee', x + 11, y + 13, 1, 1); // live mic cyan LED

    // White & Rose-Pink Tempered-Glass RGB Streaming PC Tower (x+46..x+58)
    r(ctx, '#e2e8f0', x + 46, y + 2, 12, 17); // crisp matte-white chassis
    r(ctx, '#0b101d', x + 47, y + 3, 10, 15); // tempered glass window
    r(ctx, '#f472b6', x + 48, y + 4, 8, 5); // Rose-Pink RGB Fan 1
    r(ctx, '#fce7f3', x + 50, y + 5, 4, 3);
    r(ctx, '#a855f7', x + 48, y + 11, 8, 5); // Lilac RGB Fan 2
    r(ctx, '#f3e8ff', x + 50, y + 12, 4, 3);
    r(ctx, 'rgba(255, 255, 255, 0.25)', x + 48, y + 3, 2, 14); // glass reflection

    // Pink-White RGB Mechanical Keyboard & Mouse
    r(ctx, '#1e1b2e', x + 9, y + 16, 19, 4);
    r(ctx, '#f472b6', x + 10, y + 17, 8, 2);
    r(ctx, '#38bdf8', x + 18, y + 17, 9, 2);
    r(ctx, '#fce7f3', x + 31, y + 17, 4, 3);

    // Pastel White & Rose-Pink Ergonomic Streamer Chair with Cat-Ear Headrest Pillow!
    paintProGamingChair(ctx, x + 11, y + 22, 24, 'stream');
  } else if (isVip) {
    // =====================================================================
    // VIP FLAGSHIP RIG (VIP 01..04, 88×40):
    // Curved 280Hz Ultrawide + Angled Vertical Side Monitor + Coiled Cable KB + Water-Cooled RTX 4070 Ti SUPER!
    // =====================================================================
    // Extended stitched esports mouse mat
    r(ctx, '#091020', x + 13, y + 14, 48, 6);
    r(ctx, 'rgba(34, 211, 238, 0.45)', x + 13, y + 19, 48, 1);

    // Angled Mini Vertical Side Monitor (x+4..x+13, y+2..y+14) showing Discord / GPU telemetry
    r(ctx, '#020617', x + 4, y + 2, 9, 12);
    r(ctx, '#334155', x + 4, y + 2, 9, 1);
    r(ctx, '#0c162b', x + 5, y + 3, 7, 10);
    r(ctx, '#22d3ee', x + 6, y + 4, 5, 1);
    r(ctx, '#4ade80', x + 6, y + 6, 4, 1);
    r(ctx, '#a855f7', x + 6, y + 8, 5, 1);
    r(ctx, '#38bdf8', x + 6, y + 10, 3, 1);

    // Chilled Red Sting Bottle on glowing cyan coaster (bottom-left desk)
    r(ctx, '#0e7490', x + 4, y + 15, 7, 5);
    r(ctx, '#22d3ee', x + 5, y + 16, 5, 3);
    r(ctx, '#ef4444', x + 6, y + 12, 3, 6); // chilled Sting bottle
    r(ctx, '#fbbf24', x + 7, y + 14, 1, 2);

    // Curved 280Hz Ultrawide Main Monitor (x+15..x+55, 40px wide)
    r(ctx, '#020617', x + 15, y + 3, 40, 13);
    r(ctx, '#020617', x + 19, y + 2, 32, 2); // subtle curved center apex
    r(ctx, '#475569', x + 19, y + 2, 32, 1); // ultra-thin brushed metallic bezel
    if (idx % 2 === 0) {
      // Scene A: MOBA Mid-Lane Battle (Lush jungle + diagonal stone lane + blue river + ult clash!)
      r(ctx, '#0d253d', x + 17, y + 4, 36, 10);
      r(ctx, '#14532d', x + 17, y + 4, 15, 10);
      r(ctx, '#166534', x + 38, y + 4, 15, 10);
      // Diagonal glowing mid-lane & blue river
      pxLine(ctx, '#38bdf8', x + 36, y + 4, x + 31, y + 12, 2);
      pxLine(ctx, '#94a3b8', x + 22, y + 11, x + 45, y + 5, 2);
      // Allied champion, enemy champion & bright skillshot flash
      r(ctx, '#22d3ee', x + 23, y + 8, 4, 3);
      r(ctx, '#ef4444', x + 41, y + 6, 4, 3);
      r(ctx, '#fef08a', x + 33, y + 7, 3, 3);
      // Crisp minimap square bottom-right + bottom HP/Mana bar
      r(ctx, '#020617', x + 47, y + 9, 6, 5);
      r(ctx, '#22c55e', x + 48, y + 10, 4, 3);
      r(ctx, '#22c55e', x + 27, y + 13, 10, 1);
      r(ctx, '#38bdf8', x + 38, y + 13, 6, 1);
    } else {
      // Scene B: Valorant Site A Tactical FPS (Sandstone boxes + enemy peek + neon crosshair + HUD!)
      r(ctx, '#1e293b', x + 17, y + 4, 36, 10);
      r(ctx, '#334155', x + 17, y + 4, 36, 5); // sky/ceiling
      r(ctx, '#b45309', x + 20, y + 7, 10, 6); // Site A radianite crate
      r(ctx, '#92400e', x + 41, y + 6, 9, 7); // corner cover wall
      r(ctx, '#ef4444', x + 35, y + 6, 3, 5); // enemy agent silhouette
      r(ctx, '#22d3ee', x + 35, y + 8, 3, 1); // glowing crosshair
      r(ctx, '#22d3ee', x + 36, y + 7, 1, 3);
      r(ctx, '#f59e0b', x + 26, y + 10, 2, 2); // Spike indicator
      r(ctx, '#e2e8f0', x + 19, y + 13, 10, 1); // HUD armor/HP
      r(ctx, '#fbbf24', x + 44, y + 13, 7, 1); // HUD ammo
    }

    // Glowing Over-Ear RGB Headset resting neatly on desktop stand (x+56..x+62)
    r(ctx, '#475569', x + 58, y + 5, 2, 10);
    r(ctx, '#090d1a', x + 56, y + 5, 6, 3);
    r(ctx, '#22d3ee', x + 57, y + 6, 4, 1);
    r(ctx, '#22d3ee', x + 56, y + 8, 2, 4);
    r(ctx, '#22d3ee', x + 60, y + 8, 2, 4);

    // Custom Coiled Aviator Cable + Mechanical RGB Keyboard + Ultralight Wireless Mouse
    r(ctx, '#e2e8f0', x + 24, y + 15, 5, 1); // coiled aviator cable
    r(ctx, '#22d3ee', x + 25, y + 15, 3, 1);
    r(ctx, '#020617', x + 19, y + 16, 26, 4);
    r(ctx, '#22d3ee', x + 20, y + 17, 8, 2);
    r(ctx, '#e879f9', x + 28, y + 17, 8, 2);
    r(ctx, '#fbbf24', x + 36, y + 17, 8, 2);
    r(ctx, '#020617', x + 48, y + 16, 6, 4); // ultralight mouse
    r(ctx, '#1e293b', x + 49, y + 17, 4, 2);
    r(ctx, '#22d3ee', x + 50, y + 17, 2, 1); // glowing scroll wheel

    // Tempered-Glass Water-Cooled RTX 4070 Ti SUPER Tower (x+64..x+85, 21×18)
    r(ctx, '#020617', x + 64, y + 2, 21, 18);
    r(ctx, '#334155', x + 65, y + 2, 19, 1); // brushed titanium top mesh
    r(ctx, '#0b101d', x + 65, y + 3, 19, 16); // tinted tempered glass side
    // 3 Vivid RGB Cooling Fans stacked cleanly along right side
    r(ctx, '#22d3ee', x + 76, y + 4, 7, 4);
    r(ctx, '#e0f2fe', x + 78, y + 5, 3, 2);
    r(ctx, '#a855f7', x + 76, y + 9, 7, 4);
    r(ctx, '#f3e8ff', x + 78, y + 10, 3, 2);
    r(ctx, '#ec4899', x + 76, y + 14, 7, 4);
    r(ctx, '#fce7f3', x + 78, y + 15, 3, 2);
    // Water-cooled AIO CPU block + curved cooling tubes + glowing RTX 4070 Ti SUPER GPU bridge!
    r(ctx, '#22d3ee', x + 67, y + 5, 5, 4); // AIO infinity mirror block
    r(ctx, '#ffffff', x + 69, y + 6, 1, 2);
    pxLine(ctx, '#38bdf8', x + 71, y + 5, x + 76, y + 7, 1); // AIO liquid tube
    r(ctx, '#1e293b', x + 66, y + 12, 9, 4); // RTX 4070 Ti SUPER GPU shroud
    r(ctx, '#4ade80', x + 67, y + 13, 7, 1); // glowing GeForce RTX LED bar!
    r(ctx, 'rgba(255, 255, 255, 0.2)', x + 66, y + 3, 2, 15); // tempered glass sheen

    // Ergonomic Secretlab Black & Crimson/Cyan Pro Gaming Chair!
    paintProGamingChair(ctx, x + 22, y + 22, 26, 'vip');
  } else {
    // =====================================================================
    // PRO ESPORTS RIG (PRO 01..04, 57×40): 280Hz Fast-IPS Monitor + Violet/Cyan Glass Tower + Pro Chair
    // =====================================================================
    // Extended dark mouse pad
    r(ctx, '#091020', x + 4, y + 15, 34, 5);
    r(ctx, 'rgba(168, 85, 247, 0.42)', x + 4, y + 19, 34, 1);

    // 280Hz Fast-IPS Esports Monitor (x+4..x+37, 33px wide)
    r(ctx, '#020617', x + 4, y + 2, 33, 14);
    r(ctx, '#475569', x + 5, y + 2, 31, 1);
    if (idx % 2 === 0) {
      // Tactical Valorant Site Battle
      r(ctx, '#172554', x + 6, y + 3, 29, 11);
      r(ctx, '#1e3a8a', x + 6, y + 3, 29, 5);
      r(ctx, '#b45309', x + 9, y + 7, 6, 5);
      r(ctx, '#e879f9', x + 24, y + 6, 5, 5);
      r(ctx, '#4ade80', x + 19, y + 8, 3, 1);
      r(ctx, '#4ade80', x + 20, y + 7, 1, 3);
      r(ctx, '#38bdf8', x + 8, y + 13, 9, 1);
    } else {
      // MOBA 5v5 Mid-Lane Teamfight
      r(ctx, '#0b2239', x + 6, y + 3, 29, 11);
      r(ctx, '#15803d', x + 7, y + 4, 11, 9);
      r(ctx, '#166534', x + 22, y + 4, 12, 9);
      r(ctx, '#22d3ee', x + 18, y + 3, 4, 11);
      r(ctx, '#fbbf24', x + 17, y + 7, 5, 4);
      r(ctx, '#ef4444', x + 25, y + 6, 4, 4);
      r(ctx, '#22c55e', x + 12, y + 13, 11, 1);
    }

    // Mechanical Rainbow RGB Keyboard + Wireless Mouse
    r(ctx, '#020617', x + 6, y + 16, 21, 4);
    r(ctx, '#a855f7', x + 7, y + 17, 7, 2);
    r(ctx, '#22d3ee', x + 14, y + 17, 6, 2);
    r(ctx, '#f472b6', x + 20, y + 17, 6, 2);
    r(ctx, '#020617', x + 30, y + 16, 5, 4);
    r(ctx, '#38bdf8', x + 31, y + 17, 3, 2);

    // Compact Tempered-Glass RGB Tower (x+39..x+54)
    r(ctx, '#020617', x + 39, y + 2, 15, 17);
    r(ctx, '#334155', x + 40, y + 2, 13, 1);
    r(ctx, '#0b101d', x + 40, y + 3, 13, 15);
    r(ctx, '#a855f7', x + 42, y + 4, 9, 5); // Violet RGB Fan 1
    r(ctx, '#f3e8ff', x + 45, y + 5, 3, 3);
    r(ctx, '#22d3ee', x + 42, y + 11, 9, 5); // Cyan RGB Fan 2
    r(ctx, '#e0f2fe', x + 45, y + 12, 3, 3);
    r(ctx, '#4ade80', x + 41, y + 10, 6, 1); // GPU strip
    r(ctx, 'rgba(255, 255, 255, 0.2)', x + 41, y + 3, 2, 14);

    // Ergonomic DXRacer Black & Royal-Violet/Cyan Pro Gaming Chair!
    paintProGamingChair(ctx, x + 9, y + 22, 24, 'pro');
  }
}

/** 7. Twin Bottom-Corner Luxury Leather Lounges, Energy-Drink Tables & Glowing-Planter Monstera Plants */
function paintCornerLounge(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  const isLeft = side === 'left';
  const accent = isLeft ? '#22d3ee' : '#e879f9';
  const accentSoft = isLeft ? 'rgba(34, 211, 238, 0.22)' : 'rgba(232, 121, 249, 0.22)';

  const plantX = isLeft ? 36 : 584; // 20px wide
  const sofaX = isLeft ? 58 : 546; // 36px wide
  const tableX = isLeft ? 96 : 528; // 16px wide
  const baseY = 346;

  // Ambient underglow shadow for lounge corner
  r(ctx, 'rgba(2, 6, 23, 0.56)', isLeft ? 36 : 528, baseY + 30, 76, 8);
  r(ctx, accentSoft, sofaX - 2, baseY + 29, 40, 5);

  // 7a. Modern Glowing-Planter Monstera / Cyber-Palm Plant
  r(ctx, '#070b14', plantX + 3, baseY + 14, 14, 20);
  r(ctx, '#1e293b', plantX + 4, baseY + 15, 12, 18);
  r(ctx, '#475569', plantX + 5, baseY + 16, 4, 16); // brushed titanium facet
  r(ctx, accent, plantX + 4, baseY + 16, 12, 2); // glowing recessed LED collar
  r(ctx, '#ffffff', plantX + 6, baseY + 16, 6, 1);
  // Lush layered emerald monstera & cyber-palm fronds
  oval(ctx, '#064e3b', plantX + 10, baseY + 9, 10, 8);
  oval(ctx, '#047857', plantX + 10, baseY + 7, 8, 6);
  r(ctx, '#10b981', plantX + 1, baseY + 4, 7, 3);
  r(ctx, '#10b981', plantX + 12, baseY + 3, 7, 3);
  r(ctx, '#34d399', plantX + 6, baseY + 1, 8, 4);
  r(ctx, '#064e3b', plantX + 8, baseY + 2, 1, 2); // monstera leaf fenestration slit
  r(ctx, '#064e3b', plantX + 11, baseY + 3, 1, 2);
  r(ctx, '#6ee7b7', plantX + 9, baseY + 2, 2, 2);

  // 7b. Plush Dark Obsidian Leather Waiting Sofa with Neon Piping (36×34)
  r(ctx, '#070b14', sofaX, baseY + 4, 36, 30);
  // Sculpted high backrest with top bolster highlight
  r(ctx, '#1e293b', sofaX + 1, baseY + 5, 34, 11);
  r(ctx, '#334155', sofaX + 3, baseY + 6, 30, 3);
  // Twin tufted plush leather seat cushions
  r(ctx, '#131d33', sofaX + 4, baseY + 16, 13, 14);
  r(ctx, '#131d33', sofaX + 19, baseY + 16, 13, 14);
  r(ctx, '#263759', sofaX + 5, baseY + 17, 11, 10);
  r(ctx, '#263759', sofaX + 20, baseY + 17, 11, 10);
  // Leather diamond-tuft buttons & crease highlights
  r(ctx, '#0b1120', sofaX + 10, baseY + 21, 2, 2);
  r(ctx, '#0b1120', sofaX + 25, baseY + 21, 2, 2);
  r(ctx, '#475569', sofaX + 6, baseY + 17, 9, 1);
  r(ctx, '#475569', sofaX + 21, baseY + 17, 9, 1);
  // Wide leather armrests
  r(ctx, '#1e293b', sofaX + 1, baseY + 12, 4, 20);
  r(ctx, '#1e293b', sofaX + 31, baseY + 12, 4, 20);
  r(ctx, '#334155', sofaX + 2, baseY + 13, 2, 16);
  r(ctx, '#334155', sofaX + 32, baseY + 13, 2, 16);
  // Glowing neon LED piping along front kick & top edge
  r(ctx, accent, sofaX + 3, baseY + 31, 30, 2);
  r(ctx, '#ffffff', sofaX + 9, baseY + 31, 18, 1);
  r(ctx, accent, sofaX + 3, baseY + 6, 30, 1);

  // 7c. Smoked-Glass Energy-Drink Side Table (16×24)
  r(ctx, '#070b14', tableX, baseY + 12, 16, 20);
  r(ctx, '#334155', tableX + 1, baseY + 13, 14, 14); // brushed titanium rim
  r(ctx, '#38bdf8', tableX + 2, baseY + 14, 12, 10); // tinted glass frame
  r(ctx, '#0a1222', tableX + 3, baseY + 15, 10, 8);
  r(ctx, accent, tableX + 1, baseY + 25, 14, 2);
  r(ctx, '#475569', tableX + 2, baseY + 27, 2, 5);
  r(ctx, '#475569', tableX + 12, baseY + 27, 2, 5);
  // Chilled Red Sting bottle & Monster Energy can on table
  r(ctx, '#ef4444', tableX + 4, baseY + 11, 4, 8);
  r(ctx, '#fbbf24', tableX + 5, baseY + 14, 2, 2);
  r(ctx, '#090d1a', tableX + 9, baseY + 13, 3, 6);
  r(ctx, '#22c55e', tableX + 10, baseY + 14, 2, 4);
}

/** Paints the flagship 20×13 Luxury Esports Lounge interior of Cyber Game HNT Trảng Dài */
export function paintCyberNetInterior(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CYBERNET_W;
  c.height = CYBERNET_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Dark brushed graphite-slate floor, cable conduits, carbon zone pads & hexagonal HNT runway
  paintTechFloor(ctx);

  // 2. Monitor, Trophy Vault, Fridge & Noodle Bar ambient floor reflections
  paintAmbientLightPools(ctx);

  // 3. Acoustic wall with Nanoleaf LEDs & brushed-titanium signage frames (high-DPI text in CyberNetScene)
  paintBackWall(ctx);

  // 4. Continuous 3-Zone Service Counter & Championship Stage (aligned 1:1 with y: 0..3*TILE)
  paintServiceStageCounter(ctx);

  // 5. Perimeter acoustic walls, titanium RGB pillars, posters, evening bokeh windows & south exit mat
  paintPerimeterWalls(ctx);

  // 6. All 10 Luxury Gaming PC Stations (strictly 1:1 aligned to CYBERNET_STATIONS & desk-bank blockers!)
  CYBERNET_STATIONS.forEach((station, idx) => {
    paintGamingStation(ctx, station, idx);
  });

  // 7. Twin Bottom-Corner Luxury Leather Lounges, Energy-Drink Tables & Monstera Plants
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
    r(ctx, '#ffffff', 18, 19, 8, 3);
    r(ctx, accent, 14, 24, 16, 2);
    r(ctx, '#fef08a', 25, 22, 3, 2);

    r(ctx, INK, 9, 21, 5, 9);
    r(ctx, shirt, 10, 22, 3, 5);
    r(ctx, skin, 10, 26, 3, 3);
    r(ctx, INK, 30, 20, 6, 8);
    r(ctx, shirt, 30, 21, 5, 4);
    r(ctx, skin, 32, 23, 4, 4);
    r(ctx, '#22d3ee', 34, 17, 6, 5);
    r(ctx, '#fef08a', 35, 19, 4, 1);

    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#334155', 16, 8, 6, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, accent, 13, 7, 18, 2);
    r(ctx, '#0284c7', 11, 10, 3, 6);
    r(ctx, '#a5f3fc', 12, 11, 1, 4);
    r(ctx, accent, 14, 16, 5, 1);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#b91c1c', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'captain') {
    // Hùng Đội Trưởng — Black & Gold HNT Pro Esports Jersey, headset around neck, holding mini gold trophy
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 12, 18, 20, 20);
    r(ctx, shirt, 13, 19, 18, 18);
    r(ctx, '#0f172a', 13, 19, 3, 18);
    r(ctx, '#22d3ee', 13, 19, 18, 3);
    r(ctx, accent, 17, 24, 10, 3);
    r(ctx, '#fef08a', 19, 25, 6, 1);
    r(ctx, '#22d3ee', 15, 31, 14, 2);
    r(ctx, '#e879f9', 15, 18, 4, 4);
    r(ctx, '#e879f9', 25, 18, 4, 4);

    r(ctx, INK, 7, 20, 6, 9);
    r(ctx, shirt, 8, 21, 4, 5);
    r(ctx, skin, 8, 25, 4, 3);
    r(ctx, '#b45309', 4, 15, 7, 8);
    r(ctx, '#fbbf24', 5, 16, 5, 5);
    r(ctx, '#fef08a', 6, 17, 2, 3);
    r(ctx, INK, 31, 21, 5, 9);
    r(ctx, shirt, 31, 22, 4, 5);
    r(ctx, skin, 31, 26, 4, 3);

    r(ctx, INK, 12, 5, 20, 14);
    r(ctx, hair, 13, 6, 18, 7);
    r(ctx, '#64748b', 15, 6, 4, 2);
    r(ctx, '#64748b', 23, 6, 4, 2);
    r(ctx, '#fbbf24', 13, 10, 18, 2);
    r(ctx, '#22d3ee', 20, 10, 4, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#ffffff', 20, 16, 4, 2);
  } else if (person.avatarStyle.pose === 'serving') {
    // Bảo Staff — Emerald staff polo + apron carrying tray with hot mì trứng & cold red Sting
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#0f172a', 16, 25, 12, 12);
    r(ctx, accent, 17, 26, 10, 1);

    r(ctx, INK, 6, 25, 32, 5);
    r(ctx, '#94a3b8', 7, 26, 30, 3);
    r(ctx, INK, 9, 19, 14, 8);
    r(ctx, '#ffffff', 10, 20, 12, 6);
    r(ctx, '#ea580c', 11, 21, 10, 3);
    r(ctx, '#facc15', 14, 21, 4, 2);
    r(ctx, INK, 26, 14, 7, 13);
    r(ctx, '#ef4444', 27, 16, 5, 10);
    r(ctx, '#ffffff', 28, 15, 3, 1);
    r(ctx, '#fbbf24', 28, 19, 3, 3);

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
    // Linh Streamer — Pastel streamer chair, cozy pink hoodie, ring-light & screen-lit cat-ear headphones!
    r(ctx, INK, 10, 22, 24, 15);
    r(ctx, '#f8fafc', 11, 23, 22, 13);
    r(ctx, '#f9a8d4', 13, 25, 18, 10);

    r(ctx, '#312e81', 16, 36, 4, 4);
    r(ctx, '#312e81', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, shirtDark, 14, 20, 2, 17);
    // Soft studio ring-light rim sheen along top shoulders & collar
    r(ctx, '#fdf2f8', 14, 20, 16, 1);
    r(ctx, '#ffffff', 18, 20, 8, 3);
    r(ctx, '#ffffff', 19, 23, 1, 5);
    r(ctx, '#ffffff', 24, 23, 1, 5);
    r(ctx, '#fbcfe8', 17, 30, 10, 5);

    r(ctx, INK, 9, 22, 5, 8);
    r(ctx, shirt, 10, 23, 3, 4);
    r(ctx, skin, 10, 26, 3, 3);
    r(ctx, INK, 30, 18, 6, 9);
    r(ctx, shirt, 30, 21, 4, 5);
    r(ctx, skin, 31, 19, 4, 4);
    r(ctx, '#fdf2f8', 32, 19, 2, 1); // ring-light hand rim highlight

    // Long glossy dark-plum hair + ICONIC RING-LIT PINK CAT-EAR HEADPHONES
    r(ctx, INK, 11, 5, 22, 17);
    r(ctx, hair, 12, 6, 20, 15);
    r(ctx, '#a21caf', 14, 7, 8, 3); // warm studio hair rim sheen
    r(ctx, '#f5d0fe', 16, 7, 4, 1);
    // Pink Cat-Ear Headphones
    r(ctx, INK, 11, 1, 6, 6);
    r(ctx, '#f472b6', 12, 2, 4, 4);
    r(ctx, '#fdf2f8', 13, 3, 2, 2);
    r(ctx, INK, 27, 1, 6, 6);
    r(ctx, '#f472b6', 28, 2, 4, 4);
    r(ctx, '#fdf2f8', 29, 3, 2, 2);
    r(ctx, '#ec4899', 13, 5, 18, 2);
    r(ctx, '#fce7f3', 16, 5, 12, 1);
    r(ctx, '#f472b6', 10, 10, 3, 7);
    r(ctx, '#fdf2f8', 11, 11, 1, 4); // glowing earcup highlight
    r(ctx, '#f472b6', 31, 10, 3, 7);
    r(ctx, '#fdf2f8', 32, 11, 1, 4);

    // Expressive ring-lit face + sparkling ring-light eye catchlights
    r(ctx, skin, 15, 11, 14, 8);
    r(ctx, '#fde4cf', 17, 11, 10, 2); // soft key-light glow on brow
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 17, 13, 2, 2);
    r(ctx, INK, 25, 13, 2, 2);
    r(ctx, '#ffffff', 17, 13, 1, 1);
    r(ctx, '#ffffff', 25, 13, 1, 1);
    r(ctx, '#f472b6', 15, 15, 2, 1);
    r(ctx, '#f472b6', 27, 15, 2, 1);
    r(ctx, '#e11d48', 20, 16, 4, 2);
  } else {
    // Duy Gánh Team — Crimson/black racing chair, red jersey, vibrant screen-lit cyan/violet RGB energy!
    r(ctx, INK, 10, 22, 24, 15);
    r(ctx, '#1e293b', 11, 23, 22, 13);
    r(ctx, '#991b1b', 13, 25, 18, 10);
    r(ctx, '#22d3ee', 11, 24, 1, 9); // subtle cyan chair bolster rim
    r(ctx, '#22d3ee', 32, 24, 1, 9);

    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 19, 18, 19);
    r(ctx, shirt, 14, 20, 16, 17);
    r(ctx, shirtDark, 14, 20, 3, 17);
    r(ctx, '#67e8f9', 15, 20, 14, 1); // cool 280Hz monitor bounce-light across shoulders!
    r(ctx, '#fef08a', 17, 25, 10, 2);
    r(ctx, '#ffffff', 19, 20, 6, 2);

    r(ctx, INK, 8, 22, 6, 8);
    r(ctx, shirt, 9, 23, 4, 4);
    r(ctx, skin, 9, 26, 4, 3);
    r(ctx, '#a5f3fc', 9, 26, 2, 1); // RGB keyboard reflection on hands
    r(ctx, INK, 30, 22, 6, 8);
    r(ctx, shirt, 31, 23, 4, 4);
    r(ctx, skin, 31, 26, 4, 3);
    r(ctx, '#a5f3fc', 33, 26, 2, 1);

    // Head + RGB Gaming Over-Ear Headphones (cyan left, violet right) with intense screen glow
    r(ctx, INK, 12, 7, 20, 13);
    r(ctx, hair, 13, 8, 18, 5);
    r(ctx, '#38bdf8', 15, 8, 6, 1); // monitor cyan hair rim glow
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, '#e0f2fe', 16, 12, 12, 1); // crisp screen-lit brow bounce!
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, '#e879f9', 12, 6, 20, 3);
    r(ctx, '#fae8ff', 17, 6, 10, 1);
    r(ctx, '#22d3ee', 10, 9, 4, 8);
    r(ctx, '#e0f2fe', 11, 11, 2, 4);
    r(ctx, '#a855f7', 30, 9, 4, 8);
    r(ctx, '#f3e8ff', 31, 11, 2, 4);
    // Intense screen-lit eyes reflecting 280Hz combat
    r(ctx, '#0284c7', 17, 14, 3, 2);
    r(ctx, '#e0f2fe', 18, 14, 1, 1);
    r(ctx, '#0284c7', 24, 14, 3, 2);
    r(ctx, '#e0f2fe', 25, 14, 1, 1);
    r(ctx, '#7f1d1d', 20, 17, 4, 1);
  }

  return c;
}
