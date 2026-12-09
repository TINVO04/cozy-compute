import { BIDA_COLS, BIDA_ROWS, BIDA_TABLES, TILE, type BidaTableDef } from '@cozy/game-data';
import { shade } from './pixel';

export const BIDA_W = BIDA_COLS * TILE; // 640
export const BIDA_H = BIDA_ROWS * TILE; // 416

/** Re-exported 1:1 championship table coordinates for BidaScene wiring */
export const BIDA_TABLE_LAYOUT: readonly BidaTableDef[] = BIDA_TABLES;

export type BidaPose = 'manager' | 'referee' | 'barista' | 'player' | 'spectator';

export interface PaintBidaOptions {
  /** When false, omits the live-animated demonstration balls on tables 2, 3 (cue+9), and 4 so BidaScene animates them cleanly. */
  staticDemoBalls?: boolean;
}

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
      'Chào mừng bạn đến với CLB Bida H2S Biên Hòa! Cả 4 bàn thi đấu đều chuẩn giải quốc tế: vải nỉ Simonis cao cấp, băng cao su Đài Loan và bi Aramith Pro-Cup. Bấm thẳng vào bàn hoặc nhấn E để tạo phòng 1v1 hay tập luyện nhé!',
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
      'Luật thi đấu chuẩn H2S Open: Ăn bi hợp lệ được đi cơ tiếp, bi cái rơi lỗ (scratch) sẽ nhường quyền đặt bi cho đối thủ! Bàn 02 dành riêng cho Carom 3 Băng, Bàn 03 chơi VIP 9-Ball và Bàn 04 là Sân Khấu Chung Kết nhé!',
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
      'Cà phê sữa đá pha máy espresso Ý và cold-brew thơm lừng vừa ra lò đây ạ! Cơ thủ cứ tập trung ngắm đường bi chuẩn xác, ly nước mát Lan mang tới tận bàn đá cẩm thạch nhé!',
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
      'Cây cơ Predator Carbon của tôi vừa bôi lớp phấn lơ Kamui xanh mướt rồi! Ai tự tin đi chấm 8-Ball, chạy 9-Ball VIP hay kéo 3 băng nghệ thuật thì chọn bàn giao lưu kiếm Xu nào!',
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
    x: 572,
    y: 344,
    dialogue:
      'Ngồi sofa Chesterfield da burgundy nhâm nhi cà phê sữa đá xem chung kết trên Sân Khấu Bàn 04 đúng là hết nước chấm! Pha đánh 3 băng vòng quanh bàn vừa rồi đẹp mê ly luôn anh em ơi!',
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

const INK = '#130906';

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

function starGlint(ctx: CanvasRenderingContext2D, x: number, y: number, color = '#ffffff', core = '#fef08a') {
  r(ctx, core, x - 2, y, 5, 1);
  r(ctx, core, x, y - 2, 1, 5);
  r(ctx, color, x - 1, y, 3, 1);
  r(ctx, color, x, y - 1, 1, 3);
}

/**
 * 1. Architectural Interlocking Dark-Walnut Herringbone Parquet, Recessed Brushed-Brass Walkway Borders,
 * Royal Burgundy-Velvet Championship Runway with Crossed Pro Cues & 8-Ball Crest, and 4 Distinct VIP Bays.
 */
function paintFloorAndCarpets(ctx: CanvasRenderingContext2D) {
  // Deep espresso obsidian sub-base
  r(ctx, '#140905', 0, 0, BIDA_W, BIDA_H);

  // INTERLOCKING DARK-WALNUT HERRINGBONE PARQUET (orthogonal 12×4 & 4×12 staves on 4px grid = zero jaggies!)
  const walnutTones = ['#422113', '#4b2716', '#542c19', '#3c1e11', '#4f2918', '#462314'];
  const step = 4;
  // Paint interlocking herringbone diagonals covering x: 24..616, y: 96..416
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 96, BIDA_W - 48, BIDA_H - 96);
  ctx.clip();

  for (let diag = -60; diag < 140; diag++) {
    const isHorizDiag = (diag & 1) === 0;
    for (let k = -10; k < 120; k++) {
      // Staggered herringbone lattice coordinates
      const gx = diag * 3 + k;
      const gy = k - diag;
      const px = 24 + gx * step;
      const py = 96 + gy * step;
      if (px > BIDA_W - 12 || px < 0 || py > BIDA_H + 12 || py < 80) continue;

      const hash = Math.abs(diag * 7 + k * 13) % walnutTones.length;
      const tone = walnutTones[hash] ?? '#4b2716';
      const hi = '#61341f';
      const seam = '#28130a';

      if (isHorizDiag) {
        // Horizontal 12×4 walnut stave
        r(ctx, seam, px, py, 12, 4);
        r(ctx, tone, px + 1, py + 1, 10, 2);
        r(ctx, hi, px + 1, py + 1, 9, 1);
        if ((hash & 1) === 0) {
          r(ctx, 'rgba(254, 215, 170, 0.08)', px + 3, py + 2, 5, 1);
        }
      } else {
        // Vertical 4×12 walnut stave
        r(ctx, seam, px, py, 4, 12);
        r(ctx, tone, px + 1, py + 1, 2, 10);
        r(ctx, hi, px + 1, py + 1, 1, 9);
        if ((hash & 1) === 1) {
          r(ctx, 'rgba(20, 8, 4, 0.18)', px + 2, py + 4, 1, 5);
        }
      }
    }
  }
  ctx.restore();

  // Subtle dark slate vignette along outer wall skirting for grounded luxury depth
  r(ctx, 'rgba(12, 7, 5, 0.34)', 32, 96, BIDA_W - 64, 5);
  r(ctx, 'rgba(12, 7, 5, 0.28)', 32, 96, 5, 288);
  r(ctx, 'rgba(12, 7, 5, 0.28)', BIDA_W - 37, 96, 5, 288);

  // RECESSED SLATE & BRUSHED-BRASS WALKWAY FRAMING BORDERS around the hall & 4 table bays
  const drawBrassInlayH = (x: number, y: number, w: number) => {
    r(ctx, '#1b1f29', x, y - 1, w, 4); // dark recessed slate channel
    r(ctx, '#946716', x, y, w, 2); // brushed brass base
    r(ctx, '#e8c456', x + 2, y, w - 4, 1); // warm gold top specular
  };
  const drawBrassInlayV = (x: number, y: number, h: number) => {
    r(ctx, '#1b1f29', x - 1, y, 4, h);
    r(ctx, '#946716', x, y, 2, h);
    r(ctx, '#e8c456', x, y + 2, 1, h - 4);
  };
  const drawBrassBoss = (x: number, y: number) => {
    r(ctx, '#1b1f29', x - 2, y - 2, 6, 6);
    r(ctx, '#b88722', x - 1, y - 1, 4, 4);
    r(ctx, '#fef08a', x, y, 2, 2);
  };

  // Perimeter walkway inlay framing West & East arena wings (clean clearance from NPC badges & table labels)
  drawBrassInlayH(42, 140, 224);
  drawBrassInlayH(374, 140, 224);
  drawBrassInlayH(42, 237, 224); // horizontal mid-aisle inlay left
  drawBrassInlayH(374, 237, 224); // horizontal mid-aisle inlay right
  drawBrassInlayH(42, 341, 224); // south walkway frame left
  drawBrassInlayH(374, 341, 224); // south walkway frame right
  drawBrassInlayV(42, 140, 203); // West outer inlay
  drawBrassInlayV(596, 140, 203); // East outer inlay
  drawBrassInlayV(264, 140, 203); // Inner-west runway flank inlay
  drawBrassInlayV(374, 140, 203); // Inner-east runway flank inlay
  for (const bx of [42, 264, 374, 596]) {
    for (const by of [140, 237, 341]) {
      drawBrassBoss(bx, by);
    }
  }

  // GRAND ROYAL BURGUNDY-VELVET CHAMPIONSHIP RUNWAY (x: 272..368, y: 98..384)
  r(ctx, 'rgba(10, 4, 3, 0.56)', 269, 98, 102, 286); // plush drop shadow
  r(ctx, '#510c19', 272, 98, 96, 286); // deep royal burgundy velvet
  // Subtle velvety inner shading toward borders
  r(ctx, '#420914', 278, 98, 8, 286);
  r(ctx, '#420914', 354, 98, 8, 286);
  r(ctx, '#5f1120', 298, 98, 44, 286); // subtle center nap sheen

  // Woven Gold & Crimson Diamond Brocade Pattern across central runway
  for (let cy = 104; cy < 380; cy += 12) {
    const shift = ((cy / 12) & 1) * 6;
    for (let cx = 284; cx < 354; cx += 12) {
      const dx = cx + shift;
      if (dx > 353) continue;
      // Crisp pixel diamond motif
      r(ctx, '#731627', dx + 1, cy, 2, 4);
      r(ctx, '#731627', dx, cy + 1, 4, 2);
      r(ctx, '#a67a24', dx + 1, cy + 1, 2, 2); // antique woven gold node
      r(ctx, '#470a15', dx + 1, cy + 2, 1, 1);
    }
  }

  // Double-Gold Brushed-Brass Runway Edging & Velvet Piping
  r(ctx, '#8a5d12', 272, 98, 3, 286);
  r(ctx, '#e8c456', 273, 98, 1, 286);
  r(ctx, '#8a5d12', 365, 98, 3, 286);
  r(ctx, '#e8c456', 366, 98, 1, 286);
  r(ctx, '#2b060d', 276, 98, 2, 286);
  r(ctx, '#2b060d', 362, 98, 2, 286);
  r(ctx, '#c89b2d', 279, 100, 1, 282);
  r(ctx, '#c89b2d', 360, 100, 1, 282);
  // Subtle gold stitching along inner runway border
  for (let sy = 104; sy < 378; sy += 8) {
    r(ctx, '#fef08a', 273, sy, 1, 2);
    r(ctx, '#fef08a', 366, sy, 1, 2);
  }
  // Top & bottom runway gilded end-caps
  r(ctx, '#b88722', 272, 98, 96, 2);
  r(ctx, '#fef08a', 275, 99, 90, 1);

  // Subtle champagne-gold chevron welcome guides near south entrance foyer (y = 356..374)
  for (const cy of [356, 368]) {
    for (let i = 0; i < 6; i++) {
      r(ctx, 'rgba(250, 204, 21, 0.5)', 320 - i * 2 - 2, cy + i, 2, 1);
      r(ctx, 'rgba(250, 204, 21, 0.5)', 320 + i * 2, cy + i, 2, 1);
    }
  }

  // GLEAMING CHAMPIONSHIP H2S 8-BALL + CROSSED PRO CUES MEDALLION at (320, 239)
  const mx = 320;
  const my = 239;
  // Crossed Predator Carbon & Maple Pro Cues angled crisply behind medallion (2-pass selout = crisp zero-clip tips!)
  for (let s = -29; s <= 29; s++) {
    const x1 = mx + s;
    const y1 = my + Math.round(s * 0.66);
    const x2 = mx - s;
    const y2 = my + Math.round(s * 0.66);
    r(ctx, '#210409', x1 - 1, y1 - 1, 4, 4);
    r(ctx, '#210409', x2 - 1, y2 - 1, 4, 4);
  }
  for (let s = -29; s <= 29; s++) {
    const x1 = mx + s;
    const y1 = my + Math.round(s * 0.66);
    const x2 = mx - s;
    const y2 = my + Math.round(s * 0.66);
    // Color segments: Kamui cyan tip (-29..-26), ivory ferrule (-25..-22), bright maple/titanium shaft, gold collar, inlaid butt
    const seg1 =
      s <= -26 ? '#38bdf8' : s <= -22 ? '#ffffff' : s <= 2 ? '#fde68a' : s <= 6 ? '#facc15' : '#b45309';
    const seg2 =
      s <= -26 ? '#38bdf8' : s <= -22 ? '#ffffff' : s <= 2 ? '#cbd5e1' : s <= 6 ? '#facc15' : '#334155';
    r(ctx, seg1, x1, y1, 2, 2);
    r(ctx, seg2, x2, y2, 2, 2);
  }
  // Multi-layered beveled champagne-gold medallion crest over the crossed cues
  oval(ctx, '#2d060d', mx, my, 25, 19); // deep shadow recess
  oval(ctx, '#946515', mx, my, 23, 17); // outer antique brass ring
  oval(ctx, '#facc15', mx, my, 21, 15); // bright champagne gold ring
  oval(ctx, '#fef08a', mx, my - 1, 19, 13); // upper bevel glint
  oval(ctx, '#420914', mx, my, 18, 12.5); // deep burgundy velvet inner field
  oval(ctx, '#b88722', mx, my, 13.5, 10); // inner gold pinstripe ring
  oval(ctx, '#380710', mx, my, 12, 8.8);
  // Cardinal gleaming gold compass stars & laurel pips
  r(ctx, '#fef08a', mx - 1, my - 18, 2, 3);
  r(ctx, '#fef08a', mx - 1, my + 16, 2, 3);
  r(ctx, '#fef08a', mx - 24, my - 1, 3, 2);
  r(ctx, '#fef08a', mx + 22, my - 1, 3, 2);
  // Glossy Black Championship 8-Ball Emblem at dead center (320, 239)
  oval(ctx, '#09090b', mx, my, 9, 8);
  r(ctx, '#52525b', mx - 5, my - 5, 3, 2); // glossy resin highlight
  r(ctx, '#d4d4d8', mx - 4, my - 5, 1, 1);
  oval(ctx, '#f8fafc', mx, my, 4.2, 4.2); // crisp white medallion disc
  // Crisp pixel "8" (3×5)
  r(ctx, '#09090b', mx - 1, my - 2, 3, 1);
  r(ctx, '#09090b', mx - 1, my, 3, 1);
  r(ctx, '#09090b', mx - 1, my + 2, 3, 1);
  r(ctx, '#09090b', mx - 1, my - 1, 1, 1);
  r(ctx, '#09090b', mx + 1, my - 1, 1, 1);
  r(ctx, '#09090b', mx - 1, my + 1, 1, 1);
  r(ctx, '#09090b', mx + 1, my + 1, 1, 1);

  // 4 DISTINCT HIGH-END TABLE BAY CARPETS & TV-ARENA STAGE PLINTH
  for (const tbl of BIDA_TABLES) {
    const cx = tbl.rect.x - 10;
    const cy = tbl.rect.y - 8;
    const cw = tbl.rect.w + 20;
    const ch = tbl.rect.h + 16;

    // Grounded recessed bay shadow
    r(ctx, 'rgba(10, 5, 3, 0.58)', cx - 2, cy - 2, cw + 4, ch + 4);

    if (tbl.id === 'table_4') {
      // TABLE 4 (Sân Khấu Chung Kết H2S): Elevated Dark-Charcoal & Gold TV-Arena Stage Border + LED Floor Trim!
      r(ctx, '#0b0e14', cx - 1, cy - 1, cw + 2, ch + 2);
      r(ctx, '#1b2230', cx, cy, cw, ch); // raised charcoal stage deck
      r(ctx, '#121722', cx + 3, cy + 3, cw - 6, ch - 6); // dark anti-glare matte broadcast mat
      // Subtle geometric stage grid weave
      for (let gx = cx + 8; gx < cx + cw - 8; gx += 12) {
        r(ctx, 'rgba(250, 204, 21, 0.06)', gx, cy + 4, 1, ch - 8);
      }
      // Continuous glowing champagne-gold LED perimeter floor trim strip
      r(ctx, '#b45309', cx, cy, cw, 2);
      r(ctx, '#b45309', cx, cy + ch - 2, cw, 2);
      r(ctx, '#b45309', cx, cy, 2, ch);
      r(ctx, '#b45309', cx + cw - 2, cy, 2, ch);
      r(ctx, '#fde047', cx + 2, cy + 1, cw - 4, 1);
      r(ctx, '#fde047', cx + 2, cy + ch - 2, cw - 4, 1);
      r(ctx, '#fde047', cx + 1, cy + 2, 1, ch - 4);
      r(ctx, '#fde047', cx + cw - 2, cy + 2, 1, ch - 4);
      // Golden corner TV-Arena stage emblems
      for (const [bx, by] of [
        [cx, cy],
        [cx + cw - 6, cy],
        [cx, cy + ch - 6],
        [cx + cw - 6, cy + ch - 6],
      ] as const) {
        r(ctx, '#92400e', bx, by, 6, 6);
        r(ctx, '#f59e0b', bx + 1, by + 1, 4, 4);
        r(ctx, '#fef9c3', bx + 2, by + 2, 2, 2);
      }
    } else {
      // Distinct woven luxury carpets for Tables 1, 2, 3
      const baseCarpet = tbl.id === 'table_1' ? '#052725' : tbl.id === 'table_2' ? '#0b1834' : '#310a16';
      const weaveHi = tbl.id === 'table_1' ? '#083633' : tbl.id === 'table_2' ? '#12264d' : '#471020';
      const outerTrim = tbl.id === 'table_1' ? '#c89b2d' : tbl.id === 'table_2' ? '#cbd5e1' : '#e11d48';
      const innerTrim = tbl.id === 'table_1' ? '#fde047' : tbl.id === 'table_2' ? '#d4af37' : '#f59e0b';

      r(ctx, baseCarpet, cx, cy, cw, ch);
      // Crisp micro-weave carpet border band (visible in the margin around the table!)
      for (let wx = cx + 6; wx < cx + cw - 6; wx += 6) {
        r(ctx, weaveHi, wx, cy + 3, 3, 2);
        r(ctx, weaveHi, wx, cy + ch - 5, 3, 2);
      }
      for (let wy = cy + 6; wy < cy + ch - 6; wy += 6) {
        r(ctx, weaveHi, cx + 3, wy, 2, 3);
        r(ctx, weaveHi, cx + cw - 5, wy, 2, 3);
      }
      // Outer metallic/velvet border
      r(ctx, outerTrim, cx, cy, cw, 2);
      r(ctx, outerTrim, cx, cy + ch - 2, cw, 2);
      r(ctx, outerTrim, cx, cy, 2, ch);
      r(ctx, outerTrim, cx + cw - 2, cy, 2, ch);
      // Inner pinstripe
      r(ctx, innerTrim, cx + 4, cy + 4, cw - 8, 1);
      r(ctx, innerTrim, cx + 4, cy + ch - 5, cw - 8, 1);
      r(ctx, innerTrim, cx + 4, cy + 4, 1, ch - 8);
      r(ctx, innerTrim, cx + cw - 5, cy + 4, 1, ch - 8);
      // Mitered brushed-gold / silver-gold corner brackets
      for (const [bx, by] of [
        [cx, cy],
        [cx + cw - 5, cy],
        [cx, cy + ch - 5],
        [cx + cw - 5, cy + ch - 5],
      ] as const) {
        r(ctx, tbl.id === 'table_2' ? '#94a3b8' : '#b88722', bx, by, 5, 5);
        r(ctx, tbl.id === 'table_2' ? '#f8fafc' : '#fef08a', bx + 1, by + 1, 2, 2);
      }
    }
  }
}

/** 2. Warm architectural tungsten, broadcast TV-stage, amber cove & brass wall-wash lighting pools */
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

  // Overhead tournament LED canopy floor spill around all 4 tables (extra luminous on Finals Stage Table 4!)
  for (const tbl of BIDA_TABLES) {
    const tint =
      tbl.id === 'table_4'
        ? 'rgba(253, 224, 71, 0.20)'
        : tbl.id === 'table_3'
          ? 'rgba(251, 191, 36, 0.14)'
          : tbl.kind === 'carom'
            ? 'rgba(96, 165, 250, 0.14)'
            : 'rgba(110, 231, 183, 0.13)';
    addPool(tbl.x, tbl.y, tbl.id === 'table_4' ? 104 : 90, tint, 'rgba(0, 0, 0, 0)');
  }

  // Warm recessed golden floor spill beneath the 3 upgraded back-wall zones
  addPool(115, 108, 68, 'rgba(251, 191, 36, 0.16)', 'rgba(0, 0, 0, 0)');
  addPool(320, 108, 84, 'rgba(254, 240, 138, 0.19)', 'rgba(0, 0, 0, 0)');
  addPool(525, 108, 68, 'rgba(103, 232, 249, 0.12)', 'rgba(0, 0, 0, 0)');

  // Warm vertical wall-wash sconce halos on West & East walkways
  for (const sy of [78, 202, 326]) {
    addPool(42, sy, 42, 'rgba(251, 191, 36, 0.18)', 'rgba(0, 0, 0, 0)');
    addPool(598, sy, 42, 'rgba(251, 191, 36, 0.18)', 'rgba(0, 0, 0, 0)');
  }
}

/** 3. Luxury Back Wall: Vertical Fluted Walnut Acoustic Slats, Warm Recessed Gold LED Cove & Beveled Brass Frames */
function paintBackWall(ctx: CanvasRenderingContext2D) {
  // Deep obsidian-walnut backing (y: 0..56)
  r(ctx, '#140905', 0, 0, BIDA_W, 56);

  // Upper dark architectural crown molding & brushed-brass frieze (y: 0..6)
  r(ctx, '#2b130a', 4, 0, BIDA_W - 8, 5);
  r(ctx, '#68351c', 8, 1, BIDA_W - 16, 1);
  r(ctx, '#b88722', 8, 4, BIDA_W - 16, 1);
  // Warm upper recessed LED cove strip casting soft downward wall glow
  r(ctx, '#fef08a', 14, 5, BIDA_W - 28, 1);
  r(ctx, 'rgba(251, 191, 36, 0.22)', 12, 6, BIDA_W - 24, 6);

  // VERTICAL FLUTED WALNUT ACOUSTIC SLATS across the entire back wall (y: 6..41)
  r(ctx, '#160a06', 8, 6, BIDA_W - 16, 35); // dark acoustic felt behind slats
  for (let x = 10; x < BIDA_W - 12; x += 4) {
    r(ctx, '#3a1c0f', x, 6, 3, 35); // walnut slat core
    r(ctx, '#562b17', x, 6, 1, 35); // warm left bevel catch-light
    r(ctx, '#271108', x + 2, 6, 1, 35); // right slat shadow
  }
  // Subtle warm gold wall-wash gradient directly above dado rail
  r(ctx, 'rgba(251, 191, 36, 0.16)', 12, 36, BIDA_W - 24, 5);

  // WARM RECESSED GOLD LED COVE STRIP + HORIZONTAL BRUSHED-BRASS DADO RAIL (y: 41..46)
  r(ctx, '#fef3c7', 16, 41, BIDA_W - 32, 1); // recessed warm LED strip above rail
  r(ctx, '#1b0c06', 8, 42, BIDA_W - 16, 4);
  r(ctx, '#9a6d16', 10, 43, BIDA_W - 20, 2);
  r(ctx, '#facc15', 14, 43, BIDA_W - 28, 1);

  // Lower dark ribbed marble/slate backsplash behind counters (y: 46..58)
  r(ctx, '#151820', 28, 46, BIDA_W - 56, 12);
  for (let tx = 32; tx < BIDA_W - 32; tx += 12) {
    r(ctx, '#232936', tx, 46, 1, 12);
  }

  // 3A. CENTER CHAMPIONSHIP VELVET-OBSIDIAN & CHAMPAGNE-GOLD MARQUEE (x: 164..476, y: 6..40)
  r(ctx, 'rgba(8, 3, 2, 0.72)', 166, 40, 310, 3);
  r(ctx, INK, 162, 5, 316, 36);
  r(ctx, '#8f6014', 164, 6, 312, 34); // brushed bronze bevel
  r(ctx, '#facc15', 165, 7, 310, 32); // gleaming champagne-gold frame
  r(ctx, '#fef9c3', 167, 7, 306, 1); // top metallic specular highlight
  r(ctx, '#090d14', 167, 9, 306, 28); // ultra-deep obsidian velvet interior
  r(ctx, '#172030', 169, 10, 302, 2); // subtle top velvet sheen
  r(ctx, '#059669', 169, 35, 302, 1); // signature Simonis emerald pin-line
  // Chamfered brass corner brackets inside marquee
  for (const [bx, by] of [
    [169, 11],
    [467, 11],
    [169, 32],
    [467, 32],
  ] as const) {
    r(ctx, '#facc15', bx, by, 4, 2);
    r(ctx, '#fef08a', bx + 1, by, 2, 1);
  }
  // Twin handcrafted pixel-art golden-rimmed 8-Ball medallions flanking the title
  for (const ex of [190, 450]) {
    oval(ctx, '#b88722', ex, 23, 8.2, 8.2);
    oval(ctx, '#fef08a', ex, 22.5, 7.2, 7.2);
    oval(ctx, '#09090b', ex, 23, 6.4, 6.4);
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

  // Twin Sculpted Architectural Brass Up-Down Wall-Wash Sconces flanking the marquee (x = 155, 485)
  for (const sx of [155, 485]) {
    // Soft upward & downward warm amber wall-wash cones
    r(ctx, 'rgba(253, 224, 71, 0.22)', sx - 4, 7, 9, 8);
    r(ctx, 'rgba(253, 224, 71, 0.22)', sx - 4, 30, 9, 9);
    oval(ctx, 'rgba(251, 191, 36, 0.34)', sx, 22, 6, 10);
    r(ctx, '#451a03', sx - 3, 13, 6, 18);
    r(ctx, '#d4af37', sx - 2, 14, 4, 16); // sculpted brass cylinder
    r(ctx, '#fef08a', sx - 1, 15, 2, 14); // frosted glowing vertical diffuser
    r(ctx, '#ffffff', sx, 19, 1, 6);
  }

  // 3B. LEFT BACK-WALL CRAFT BAR SIGNBOARD FRAME (x: 34..148, y: 8..38)
  r(ctx, 'rgba(8, 3, 2, 0.62)', 36, 38, 112, 3);
  r(ctx, INK, 33, 7, 116, 32);
  r(ctx, '#b88722', 34, 8, 114, 30);
  r(ctx, '#fde047', 35, 9, 112, 28);
  r(ctx, '#210a10', 37, 11, 108, 24); // rich burgundy-espresso interior
  r(ctx, '#f59e0b', 39, 12, 104, 1);
  r(ctx, '#925e14', 39, 33, 104, 1);
  r(ctx, '#fef08a', 39, 14, 3, 2);
  r(ctx, '#fef08a', 140, 14, 3, 2);

  // 3C. RIGHT BACK-WALL PRO CUE GALLERY SIGNBOARD FRAME (x: 492..606, y: 8..38)
  r(ctx, 'rgba(8, 3, 2, 0.62)', 494, 38, 112, 3);
  r(ctx, INK, 491, 7, 116, 32);
  r(ctx, '#b88722', 492, 8, 114, 30);
  r(ctx, '#fde047', 493, 9, 112, 28);
  r(ctx, '#081d26', 495, 11, 108, 24); // deep sapphire-slate cue gallery backing
  r(ctx, '#38bdf8', 497, 12, 104, 1); // crisp Kamui cyan accent top line
  r(ctx, '#d4af37', 497, 33, 104, 1);
  r(ctx, '#67e8f9', 497, 14, 3, 2);
  r(ctx, '#fef08a', 598, 14, 3, 2);
}

/**
 * 4. Continuous 3-Zone Luxury Counter (x: 32..608, y: 45..96):
 *   Left  : Quầy Bar H2S Craft Lounge (Marble countertop, amber backlit display, espresso, cold-brew, coasters, brass accents)
 *   Center: Sân Khấu Cúp & Bảng Tỉ Số LED TV (Bezel TV monitor + twin spotlighted velvet Trophy Glass Vaults w/ star glints)
 *   Right : Tủ Cơ Carbon Pro & Phụ Kiện Thi Đấu (8 distinct Pro Cues, Kamui blue chalk pyramid, Aramith 16-ball case, pro gloves)
 */
function paintLoungeCounter(ctx: CanvasRenderingContext2D) {
  // Grounded counter floor drop shadow & warm amber under-counter toe-kick LED glow
  r(ctx, 'rgba(10, 4, 2, 0.62)', 32, 96, 576, 5);
  r(ctx, 'rgba(251, 191, 36, 0.26)', 36, 95, 568, 3);

  // Base continuous dark mahogany counter chassis (x: 32..608, y: 56..96)
  r(ctx, INK, 32, 56, 576, 40);
  r(ctx, '#472111', 34, 58, 572, 24); // walnut countertop default (Zones 2 & 3)
  r(ctx, '#6b361c', 34, 58, 572, 3);
  r(ctx, '#261007', 34, 80, 572, 2);

  // Front facade with vertical fluted dark-walnut slats & gleaming brass kickplate (y: 82..96)
  r(ctx, '#1e0d06', 32, 82, 576, 14);
  for (let sx = 35; sx < 604; sx += 6) {
    r(ctx, '#3b1b0e', sx, 83, 4, 10);
    r(ctx, '#562915', sx, 83, 1, 10);
  }
  // Brushed-brass toe-kick rail & subtle under-bar golden LED strip
  r(ctx, '#946716', 34, 93, 572, 2);
  r(ctx, '#fef08a', 38, 93, 564, 1);

  // Ornate brass pillar dividers between the 3 zones (x = 198, x = 439)
  for (const dx of [198, 439]) {
    r(ctx, '#261007', dx, 52, 4, 44);
    r(ctx, '#d4af37', dx + 1, 53, 2, 42);
    r(ctx, '#fef08a', dx + 1, 54, 1, 12);
  }

  // =========================================================================
  // ZONE 1 (LEFT, x: 32..198): QUẦY BAR H2S CRAFT LOUNGE (MARBLE TOP!)
  // =========================================================================
  // Glossy Carrara / Calacatta Marble-Top Bar Counter with subtle slate veins & brass bullnose edge
  r(ctx, '#d9e0e8', 34, 58, 164, 22);
  r(ctx, '#f1f5f9', 34, 58, 164, 4); // bright glossy top edge
  r(ctx, '#cbd5e1', 34, 76, 164, 4); // marble bevel underside
  // Subtle diagonal marble mineral veins
  for (let vx = 42; vx < 190; vx += 26) {
    r(ctx, '#94a3b8', vx, 64, 6, 1);
    r(ctx, '#b0bccb', vx + 5, 65, 5, 1);
    r(ctx, '#94a3b8', vx + 9, 66, 4, 1);
    r(ctx, '#cbd5e1', vx + 3, 73, 8, 1);
  }
  r(ctx, '#d4af37', 34, 80, 164, 2); // gleaming brushed-brass marble counter lip!
  r(ctx, '#fef08a', 38, 80, 156, 1);

  // 1a. Gleaming Chrome & Brass Italian Espresso Machine (x: 38..74, y: 46..77)
  r(ctx, INK, 38, 48, 36, 29);
  r(ctx, '#475569', 39, 49, 34, 27); // brushed steel body
  r(ctx, '#cbd5e1', 40, 49, 32, 6); // gleaming chrome upper housing
  r(ctx, '#f8fafc', 41, 50, 30, 2); // mirror chrome specular streak
  r(ctx, '#d4af37', 39, 55, 34, 2); // brass Italian boiler trim
  // Stacked porcelain espresso cups on warmer rail
  r(ctx, '#ffffff', 42, 45, 5, 4);
  r(ctx, '#e2e8f0', 49, 45, 5, 4);
  r(ctx, '#fef3c7', 56, 46, 5, 3);
  r(ctx, '#d4af37', 63, 46, 5, 3); // brass milk frother pitcher
  // Dark brewing alcove, dual chrome group heads & amber pressure gauge
  r(ctx, '#0f172a', 41, 57, 30, 13);
  r(ctx, '#e2e8f0', 44, 57, 8, 4);
  r(ctx, '#e2e8f0', 60, 57, 8, 4);
  r(ctx, '#f59e0b', 54, 58, 4, 4); // warm golden pressure gauge
  r(ctx, '#fef08a', 55, 59, 2, 2);
  // Rich espresso pouring into ceramic cups on stainless drip grid
  r(ctx, '#92400e', 47, 61, 2, 4);
  r(ctx, '#ffffff', 45, 65, 6, 5);
  r(ctx, '#ffffff', 61, 65, 6, 5);
  r(ctx, '#64748b', 40, 71, 32, 4);
  r(ctx, '#e2e8f0', 42, 72, 28, 1);

  // 1b. Illuminated Amber Backlit Craft Bottle & Drink Glass Display (x: 78..126, y: 45..81)
  r(ctx, INK, 78, 45, 48, 36);
  r(ctx, '#b88722', 79, 46, 46, 34); // brass-rimmed showcase frame
  r(ctx, '#261108', 81, 48, 42, 30); // warm espresso-walnut backlit cabinet
  // Warm golden-amber glowing backlit shelves!
  r(ctx, 'rgba(251, 191, 36, 0.34)', 81, 48, 42, 30);
  r(ctx, '#fef08a', 83, 48, 38, 2); // top warm amber gallery LED bar
  r(ctx, '#f59e0b', 82, 58, 40, 1); // backlit amber shelf 1
  r(ctx, '#f59e0b', 82, 68, 40, 1); // backlit amber shelf 2
  r(ctx, '#d4af37', 82, 77, 40, 1); // brass base ledge
  for (let i = 0; i < 4; i++) {
    const bx = 84 + i * 9;
    // Row 1: Warm amber craft soda & cold-brew amber glass bottles
    r(ctx, '#fef9c3', bx + 2, 50, 2, 2);
    r(ctx, i % 2 === 0 ? '#d97706' : '#dc2626', bx, 52, 6, 6);
    r(ctx, '#fde68a', bx + 1, 54, 4, 2);
    // Row 2: Emerald matcha & honey-tea craft bottles
    r(ctx, '#fef9c3', bx + 2, 60, 2, 2);
    r(ctx, i % 2 === 0 ? '#10b981' : '#f59e0b', bx, 62, 6, 6);
    r(ctx, '#ffffff', bx + 1, 63, 1, 4);
    // Row 3: Chilled craft cans & crystal tumblers
    r(ctx, '#e0f2fe', bx + 1, 70, 5, 7);
    r(ctx, i % 2 === 0 ? '#f59e0b' : '#2563eb', bx + 2, 72, 3, 4);
  }
  // Diagonal glass reflection & brass showcase pull
  for (let i = 0; i < 9; i++) {
    r(ctx, 'rgba(255, 251, 235, 0.28)', 83 + i * 2, 49 + i * 2.6, 2, 2);
  }
  r(ctx, '#fde047', 123, 55, 2, 16);

  // 1c. Cold-Brew Glass Dispenser with Brass Tap (x: 130..146, y: 49..78)
  r(ctx, INK, 131, 49, 14, 24);
  r(ctx, '#d4af37', 132, 49, 12, 3); // brass lid
  r(ctx, '#bae6fd', 132, 52, 12, 19); // clear glass vessel
  r(ctx, '#78350f', 133, 55, 10, 15); // rich amber-dark cold brew
  r(ctx, '#b45309', 134, 56, 3, 12); // glowing amber translucency
  r(ctx, '#f8fafc', 134, 54, 2, 3); // floating ice gleam
  r(ctx, '#facc15', 136, 70, 4, 2); // brass dispensing tap
  r(ctx, '#451a03', 133, 73, 10, 5); // walnut dispenser stand
  r(ctx, '#d4af37', 132, 76, 12, 2);

  // 1d. Sleek Craft POS Terminal (x: 149..168, y: 58..77)
  r(ctx, INK, 149, 58, 19, 17);
  r(ctx, '#0f172a', 150, 59, 17, 11);
  r(ctx, '#10b981', 152, 61, 13, 6);
  r(ctx, '#a7f3d0', 153, 62, 8, 2);
  r(ctx, '#334155', 151, 71, 15, 3);
  r(ctx, '#d4af37', 156, 72, 5, 1);

  // 1e. Neat Row of Brass Coasters & Twin Vietnamese Iced Coffee Cups (x: 171..195, y: 58..78)
  for (const gx of [172, 184]) {
    // Gleaming round brass coaster underneath each cup
    r(ctx, '#b88722', gx - 1, 74, 10, 3);
    r(ctx, '#fef08a', gx, 75, 8, 1);
    // Layered Cà Phê Sữa Đá glass
    r(ctx, INK, gx, 61, 8, 14);
    r(ctx, '#e0f2fe', gx + 1, 62, 6, 12);
    r(ctx, '#fef3c7', gx + 1, 69, 6, 5); // condensed milk
    r(ctx, '#78350f', gx + 1, 63, 6, 6); // dark roast coffee
    r(ctx, '#ffffff', gx + 2, 64, 2, 2); // ice sparkle
    r(ctx, '#ef4444', gx + 5, 57, 1, 6); // straw
  }

  // 2 Sleek Brass-Legged Bar Accents & Brass Foot-Rail along Left Bar Front Facade (y: 84..95)
  r(ctx, '#451a03', 44, 86, 140, 3);
  r(ctx, '#d4af37', 46, 87, 136, 2);
  for (const sx of [68, 154]) {
    // Sleek embedded brass-legged bar stool medallion accents flush with counter front
    r(ctx, INK, sx - 7, 84, 14, 11);
    r(ctx, '#7f1d1d', sx - 6, 85, 12, 5); // burgundy leather bar-stool cushion top
    r(ctx, '#be123c', sx - 5, 86, 10, 2);
    r(ctx, '#d4af37', sx - 5, 90, 2, 5); // sleek brass leg left
    r(ctx, '#d4af37', sx + 3, 90, 2, 5); // sleek brass leg right
    r(ctx, '#fef08a', sx - 4, 92, 8, 1); // brass footrest crossbar
  }

  // =========================================================================
  // ZONE 2 (CENTER, x: 202..438): SÂN KHẤU CÚP & BẢNG TỈ SỐ LED TV
  // =========================================================================
  r(ctx, '#240910', 202, 51, 236, 31); // imperial velvet championship stage plinth
  r(ctx, '#420e1b', 204, 53, 232, 27);
  r(ctx, '#d4af37', 204, 80, 232, 2); // gleaming gold stage lip
  r(ctx, '#fef08a', 210, 80, 220, 1);
  // 5 warm brass stage uplight accents along front facade
  for (const ux of [224, 272, 320, 368, 416]) {
    r(ctx, '#b88722', ux - 5, 86, 10, 4);
    r(ctx, '#fef08a', ux - 3, 87, 6, 2);
  }

  // 2a. Left Spotlighted Velvet-Lined Glass Trophy Vault (x: 205..248, y: 45..82)
  r(ctx, INK, 205, 45, 43, 37);
  r(ctx, '#b88722', 206, 46, 41, 35);
  r(ctx, '#fde047', 207, 47, 39, 33);
  r(ctx, '#1b080e', 209, 49, 35, 29); // deep crimson-black velvet vault interior
  // Downward spotlight light-cone inside glass vault
  r(ctx, 'rgba(254, 240, 138, 0.24)', 212, 49, 29, 22);
  r(ctx, 'rgba(254, 249, 195, 0.16)', 216, 49, 21, 26);
  r(ctx, '#fffbeb', 214, 49, 25, 2); // crisp overhead museum LED bar
  // Stepped velvet plinth
  r(ctx, '#6b121e', 211, 72, 31, 6);
  r(ctx, '#9f1239', 213, 72, 27, 3);
  r(ctx, '#fde047', 220, 74, 13, 2); // engraved plaque
  // Cup 1 (Tall Gold H2S Open Trophy)
  r(ctx, '#92400e', 214, 53, 12, 11);
  r(ctx, '#f59e0b', 215, 53, 10, 10);
  r(ctx, '#fef08a', 216, 54, 3, 7);
  r(ctx, '#f59e0b', 212, 55, 2, 5);
  r(ctx, '#f59e0b', 226, 55, 2, 5);
  r(ctx, '#d97706', 218, 63, 4, 6);
  r(ctx, '#fbbf24', 215, 69, 10, 3);
  r(ctx, '#dc2626', 219, 64, 2, 5);
  // Cup 2 (Champagne-Silver Carom Trophy)
  r(ctx, '#92400e', 231, 56, 10, 9);
  r(ctx, '#fbbf24', 232, 56, 8, 8);
  r(ctx, '#ffffff', 233, 57, 2, 5);
  r(ctx, '#d97706', 235, 65, 2, 4);
  r(ctx, '#fde047', 232, 69, 8, 2);
  // Crisp white 4-point star glint on trophy rim!
  starGlint(ctx, 218, 54);
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.26)', 210 + i * 2, 50 + i * 3, 2, 2);
  }

  // 2b. Ultra-Crisp Bezel-Framed LED Tournament TV Monitor (x: 252..388, y: 45..83)
  r(ctx, INK, 252, 45, 136, 38);
  r(ctx, '#1e293b', 253, 46, 134, 36); // matte-obsidian outer TV bezel
  r(ctx, '#d4af37', 254, 47, 132, 34); // gleaming champagne-gold inner TV trim
  r(ctx, '#070b13', 256, 49, 128, 30); // deep OLED tournament display
  r(ctx, '#064e3b', 256, 49, 128, 10); // rich broadcast emerald top header band
  r(ctx, '#facc15', 256, 59, 128, 1); // crisp gold broadcast divider bar
  // Match score panel with crisp twin broadcast accent bars & recessed center score pill (zero overlap on text!)
  r(ctx, '#0f172a', 258, 61, 124, 10);
  r(ctx, '#172554', 307, 62, 26, 8); // subtle recessed live score badge behind "8 - 6"
  r(ctx, 'rgba(250, 204, 21, 0.35)', 307, 62, 1, 8);
  r(ctx, 'rgba(250, 204, 21, 0.35)', 332, 62, 1, 8);
  r(ctx, '#38bdf8', 258, 61, 2, 10); // left player LED accent
  r(ctx, '#fb7185', 380, 61, 2, 10); // right player LED accent
  r(ctx, '#1e293b', 258, 71, 124, 1); // lower ball-tray divider bar
  // Live rack billiard ball indicator strip along bottom of TV monitor (y = 75)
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
      oval(ctx, '#94a3b8', bx, 75, 3, 3);
      oval(ctx, '#09090b', bx, 75, 2.2, 2.2);
      r(ctx, '#f8fafc', bx - 1, 74, 2, 2);
    } else if (idx === 8) {
      // Iconic golden-striped 9-ball!
      oval(ctx, '#f8fafc', bx, 75, 2.6, 2.6);
      r(ctx, '#facc15', bx - 2, 74, 5, 2);
      r(ctx, '#ffffff', bx - 1, 74, 1, 1);
    } else {
      oval(ctx, bc, bx, 75, 2.5, 2.5);
      r(ctx, '#ffffff', bx - 1, 74, 1, 1);
    }
  });
  // Tiny crimson broadcast "REC/LIVE" LED pip on top-right TV bezel
  r(ctx, '#ef4444', 379, 52, 2, 2);
  r(ctx, '#fca5a5', 379, 52, 1, 1);

  // 2c. Right Spotlighted Velvet-Lined Trophy Glass Vault — Grand Gold H2S Master Cup (x: 392..435, y: 45..82)
  r(ctx, INK, 392, 45, 43, 37);
  r(ctx, '#b88722', 393, 46, 41, 35);
  r(ctx, '#fde047', 394, 47, 39, 33);
  r(ctx, '#1b080e', 396, 49, 35, 29);
  r(ctx, 'rgba(254, 240, 138, 0.26)', 399, 49, 29, 22);
  r(ctx, 'rgba(254, 249, 195, 0.16)', 403, 49, 21, 26);
  r(ctx, '#fffbeb', 401, 49, 25, 2);
  r(ctx, '#6b121e', 399, 71, 29, 7);
  r(ctx, '#9f1239', 401, 71, 25, 3);
  r(ctx, '#fde047', 407, 74, 13, 2);
  // Grand Gold H2S Master Championship Chalice
  r(ctx, '#92400e', 405, 52, 17, 12);
  r(ctx, '#f59e0b', 406, 53, 15, 11);
  r(ctx, '#fef08a', 408, 54, 4, 8);
  r(ctx, '#f59e0b', 402, 55, 3, 6);
  r(ctx, '#f59e0b', 422, 55, 3, 6);
  r(ctx, '#d97706', 411, 64, 5, 5);
  r(ctx, '#fbbf24', 407, 68, 13, 3);
  r(ctx, '#ef4444', 420, 62, 5, 9); // draped crimson ribbon
  r(ctx, '#fde047', 421, 64, 3, 2);
  starGlint(ctx, 410, 54);
  for (let i = 0; i < 8; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.26)', 397 + i * 2, 50 + i * 3, 2, 2);
  }

  // =========================================================================
  // ZONE 3 (RIGHT, x: 442..608): TỦ CƠ CARBON PRO & PHỤ KIỆN THI ĐẤU
  // =========================================================================
  // 3a. Glass-Backed Illuminated Pro Cue Gallery (8 Distinct Handcrafted Cues, x: 445..526, y: 45..84)
  r(ctx, INK, 445, 45, 81, 39);
  r(ctx, '#582914', 446, 46, 79, 37); // mahogany gallery cabinet frame
  r(ctx, '#b88722', 447, 47, 77, 35); // brass interior display trim
  r(ctx, '#0f1722', 449, 49, 73, 31); // backlit dark-slate velvet showcase
  r(ctx, 'rgba(186, 230, 253, 0.12)', 449, 49, 73, 22); // cool gallery backlight wash
  r(ctx, '#fffbeb', 451, 49, 69, 2); // overhead LED strip
  r(ctx, '#6b3419', 449, 77, 73, 3); // notched walnut butt shelf
  r(ctx, '#6b3419', 449, 55, 73, 2); // upper brass shaft rest

  // 8 Distinct Handcrafted Pro Cues (Predator Carbon, Maple Classic, Emerald Mezz, Gold H2S, Blue Longoni, etc.)
  const cuePalette: { shaft: string; hi: string; butt: string; wrap: string }[] = [
    { shaft: '#111827', hi: '#475569', butt: '#09090b', wrap: '#facc15' }, // 1. Carbon Black Predator
    { shaft: '#fde68a', hi: '#fef9c3', butt: '#78350f', wrap: '#d97706' }, // 2. Maple Classic
    { shaft: '#fef3c7', hi: '#ffffff', butt: '#064e3b', wrap: '#10b981' }, // 3. Emerald Mezz Pro
    { shaft: '#1e293b', hi: '#64748b', butt: '#92400e', wrap: '#fde047' }, // 4. Gold H2S Master
    { shaft: '#fde68a', hi: '#fef9c3', butt: '#1e3a8a', wrap: '#38bdf8' }, // 5. Blue Longoni Carom
    { shaft: '#0f172a', hi: '#334155', butt: '#7f1d1d', wrap: '#ef4444' }, // 6. Crimson Revo Carbon
    { shaft: '#f1f5f9', hi: '#ffffff', butt: '#581c87', wrap: '#c084fc' }, // 7. Pearl Custom Cue
    { shaft: '#1e293b', hi: '#475569', butt: '#78350f', wrap: '#f59e0b' }, // 8. Championship Hybrid
  ];
  cuePalette.forEach((cue, i) => {
    const cx = 453 + i * 9;
    r(ctx, '#38bdf8', cx, 51, 2, 2); // Kamui blue chalked tip
    r(ctx, '#f8fafc', cx, 53, 2, 2); // ivory ferrule
    r(ctx, cue.shaft, cx, 55, 2, 12); // shaft
    r(ctx, cue.hi, cx, 56, 1, 10); // shaft specular gleam
    r(ctx, '#facc15', cx, 67, 2, 2); // brass joint collar
    r(ctx, cue.butt, cx, 69, 2, 9); // handcrafted butt
    r(ctx, cue.wrap, cx, 71, 2, 3); // signature wrap inlay
  });
  // Crisp diagonal glass showcase reflection across cue gallery
  for (let i = 0; i < 9; i++) {
    r(ctx, 'rgba(255, 255, 255, 0.20)', 451 + i * 4, 50 + i * 3, 3, 2);
  }

  // 3b. Crisp Kamui Blue Chalk Pyramid (6 Cubes on Brass-Trimmed Tray, x: 529..556, y: 56..79)
  r(ctx, '#925e14', 528, 77, 29, 2);
  const drawChalk = (cx: number, cy: number) => {
    r(ctx, INK, cx, cy, 8, 7);
    r(ctx, '#1e3a8a', cx + 1, cy + 2, 6, 4);
    r(ctx, '#0ea5e9', cx + 1, cy + 1, 6, 2);
    r(ctx, '#bae6fd', cx + 2, cy + 1, 3, 1);
  };
  drawChalk(529, 70);
  drawChalk(538, 70);
  drawChalk(547, 70);
  drawChalk(533, 63);
  drawChalk(542, 63);
  drawChalk(538, 56);

  // 3c. Aramith Pro-Cup 16-Ball Presentation Case (x: 559..593, y: 52..79)
  r(ctx, INK, 559, 52, 34, 27);
  r(ctx, '#6b3419', 560, 53, 32, 25); // walnut presentation case
  r(ctx, '#d4af37', 561, 54, 30, 23); // brass case clasp trim
  r(ctx, '#064e3b', 562, 55, 28, 21); // deep emerald baize lining
  // 4×3 miniature gleaming Aramith Pro-Cup ball showcase (including spotted cue ball & black 8-ball)
  const caseColors = [
    '#f8fafc',
    '#facc15',
    '#2563eb',
    '#dc2626',
    '#9333ea',
    '#f97316',
    '#16a34a',
    '#09090b',
    '#991b1b',
    '#facc15',
    '#2563eb',
    '#dc2626',
  ];
  caseColors.forEach((bc, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const bx = 566 + col * 6.5;
    const by = 59 + row * 6.5;
    oval(ctx, bc, bx, by, 2.3, 2.3);
    if (idx === 0) {
      // Iconic Aramith Pro-Cup red-spotted cue ball!
      r(ctx, '#dc2626', bx, by, 1, 1);
    } else if (idx === 7) {
      r(ctx, '#f8fafc', bx - 1, by - 1, 2, 2);
    } else {
      r(ctx, '#ffffff', bx - 1, by - 1, 1, 1);
    }
  });

  // 3d. Black Tournament Shooting Gloves on Stand (x: 595..606, y: 56..78)
  r(ctx, INK, 595, 57, 10, 20);
  r(ctx, '#09090b', 596, 58, 8, 18); // matte-black pro tournament glove
  r(ctx, '#1e293b', 597, 59, 6, 15);
  r(ctx, '#38bdf8', 597, 59, 2, 6); // 3-finger cyan piping
  r(ctx, '#38bdf8', 600, 59, 2, 7);
  r(ctx, '#38bdf8', 603, 60, 1, 6);
  r(ctx, '#facc15', 597, 72, 6, 2); // gold H2S wrist strap

  // Front counter decorative emerald & gold trim strip for Zone 3
  r(ctx, '#064e3b', 452, 86, 146, 4);
  r(ctx, '#d4af37', 456, 87, 138, 2);
}

/** 5. Perimeter Luxury Mahogany Walls, Wall-Wash Brass Sconces, Club Art Posters & Evening Street Bokeh Glass */
function paintPerimeterWalls(ctx: CanvasRenderingContext2D) {
  // LEFT & RIGHT MAHOGANY-WALNUT SIDE WALLS (x: 0..32 and x: 608..640, y: 56..384)
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? 0 : BIDA_W - TILE;
    r(ctx, '#140905', x, 56, TILE, BIDA_H - 56);
    r(ctx, '#32170c', x + 3, 56, 26, 328);
    // Inner polished walnut molding & brushed-brass hall trim
    r(ctx, '#542814', side === 'left' ? x + 25 : x + 3, 56, 4, 328);
    r(ctx, '#b88722', side === 'left' ? x + 29 : x + 2, 56, 2, 328);
    r(ctx, '#fde047', side === 'left' ? x + 29 : x + 3, 60, 1, 320);

    // Fluted dark-walnut wainscot panels
    for (let py = 62; py < 376; py += 30) {
      r(ctx, '#442010', x + 6, py, 18, 25);
      r(ctx, '#261108', x + 8, py + 2, 14, 21);
      r(ctx, '#5a2c17', x + 8, py + 2, 14, 1);
    }

    // 3 SCULPTED WARM BRASS WALL-WASH SCONCES per side wall (y = 74, 200, 326) with vertical light cones!
    for (const sy of [74, 200, 326]) {
      const sx = side === 'left' ? x + 22 : x + 10;
      // Rich vertical up-and-down amber wall-wash light cones
      r(ctx, 'rgba(251, 191, 36, 0.22)', sx - 4, sy - 20, 9, 14);
      r(ctx, 'rgba(251, 191, 36, 0.22)', sx - 4, sy + 7, 9, 14);
      r(ctx, 'rgba(254, 240, 138, 0.16)', sx - 2, sy - 24, 5, 6);
      r(ctx, 'rgba(254, 240, 138, 0.16)', sx - 2, sy + 18, 5, 6);
      oval(ctx, 'rgba(251, 191, 36, 0.34)', sx, sy, 8, 12);
      // Sculpted brass cylinder sconce hardware
      r(ctx, '#451a03', sx - 3, sy - 7, 6, 15);
      r(ctx, '#b88722', sx - 2, sy - 6, 5, 13);
      r(ctx, '#facc15', sx - 3, sy + 2, 7, 2);
      oval(ctx, '#fef08a', sx, sy - 1, 3.2, 4.5);
      r(ctx, '#ffffff', sx - 1, sy - 3, 2, 2);
    }

    // 2 FRAMED CHAMPIONSHIP CLUB ART POSTERS per side wall with gold corner pins (y: 120..174 & y: 246..298)
    const plaqueX = side === 'left' ? x + 5 : x + 7;
    const drawCornerPins = (px: number, py: number, pw: number, ph: number) => {
      r(ctx, '#fef08a', px + 1, py + 1, 2, 2);
      r(ctx, '#fef08a', px + pw - 3, py + 1, 2, 2);
      r(ctx, '#fef08a', px + 1, py + ph - 3, 2, 2);
      r(ctx, '#fef08a', px + pw - 3, py + ph - 3, 2, 2);
    };

    if (side === 'left') {
      // Poster 1 (Upper-Left): "8-BALL PRO"
      r(ctx, 'rgba(8, 3, 2, 0.6)', plaqueX + 1, 122, 20, 54);
      r(ctx, INK, plaqueX, 121, 20, 53);
      r(ctx, '#c89b2d', plaqueX + 1, 122, 18, 51);
      r(ctx, '#052e2b', plaqueX + 2, 123, 16, 49);
      r(ctx, '#065f46', plaqueX + 3, 125, 14, 34);
      oval(ctx, '#09090b', plaqueX + 10, 141, 6, 6);
      r(ctx, '#52525b', plaqueX + 7, 137, 2, 2);
      oval(ctx, '#f8fafc', plaqueX + 10, 141, 3, 3);
      r(ctx, '#09090b', plaqueX + 9, 140, 2, 2);
      r(ctx, '#fde047', plaqueX + 4, 161, 12, 1);
      drawCornerPins(plaqueX + 1, 122, 18, 51);

      // Poster 2 (Lower-Left): "CAROM 3C"
      r(ctx, 'rgba(8, 3, 2, 0.6)', plaqueX + 1, 248, 20, 52);
      r(ctx, INK, plaqueX, 247, 20, 51);
      r(ctx, '#c89b2d', plaqueX + 1, 248, 18, 49);
      r(ctx, '#0f2557', plaqueX + 2, 249, 16, 47);
      r(ctx, '#1d4ed8', plaqueX + 3, 251, 14, 32);
      oval(ctx, '#f8fafc', plaqueX + 7, 260, 2.5, 2.5);
      oval(ctx, '#facc15', plaqueX + 13, 267, 2.5, 2.5);
      oval(ctx, '#ef4444', plaqueX + 8, 275, 2.5, 2.5);
      r(ctx, '#fde047', plaqueX + 9, 262, 1, 1);
      r(ctx, '#fde047', plaqueX + 11, 264, 1, 1);
      r(ctx, '#fde047', plaqueX + 11, 271, 1, 1);
      r(ctx, '#fde047', plaqueX + 4, 285, 12, 1);
      drawCornerPins(plaqueX + 1, 248, 18, 49);
    } else {
      // Poster 3 (Upper-Right): "H2S OPEN"
      r(ctx, 'rgba(8, 3, 2, 0.6)', plaqueX + 1, 122, 20, 54);
      r(ctx, INK, plaqueX, 121, 20, 53);
      r(ctx, '#c89b2d', plaqueX + 1, 122, 18, 51);
      r(ctx, '#470c17', plaqueX + 2, 123, 16, 49);
      r(ctx, '#7f1d1d', plaqueX + 3, 125, 14, 34);
      r(ctx, '#f59e0b', plaqueX + 6, 132, 8, 9);
      r(ctx, '#fef08a', plaqueX + 7, 133, 3, 6);
      r(ctx, '#d97706', plaqueX + 9, 141, 2, 5);
      r(ctx, '#fbbf24', plaqueX + 6, 146, 8, 3);
      r(ctx, '#fde047', plaqueX + 4, 161, 12, 1);
      drawCornerPins(plaqueX + 1, 122, 18, 51);

      // Poster 4 (Lower-Right): "CARBON CUE"
      r(ctx, 'rgba(8, 3, 2, 0.6)', plaqueX + 1, 248, 20, 52);
      r(ctx, INK, plaqueX, 247, 20, 51);
      r(ctx, '#c89b2d', plaqueX + 1, 248, 18, 49);
      r(ctx, '#0b1322', plaqueX + 2, 249, 16, 47);
      r(ctx, '#1e293b', plaqueX + 3, 251, 14, 32);
      for (let d = 0; d < 12; d++) {
        r(ctx, d < 3 ? '#38bdf8' : d < 7 ? '#fde68a' : '#78350f', plaqueX + 14 - d, 255 + d * 2, 2, 2);
      }
      r(ctx, '#2563eb', plaqueX + 12, 273, 4, 4);
      r(ctx, '#67e8f9', plaqueX + 12, 273, 4, 1);
      r(ctx, '#fde047', plaqueX + 4, 285, 12, 1);
      drawCornerPins(plaqueX + 1, 248, 18, 49);
    }
  }

  // BOTTOM STREET-FRONT MAHOGANY & TINTED GLASS WINDOWS WITH BIÊN HÒA EVENING STREET BOKEH (y: 384..416)
  const bottomY = (BIDA_ROWS - 1) * TILE; // 384
  const wings: [number, number][] = [
    [0, 8 * TILE],
    [12 * TILE, 8 * TILE],
  ];
  for (const [wx, ww] of wings) {
    r(ctx, '#140905', wx, bottomY, ww, TILE);
    r(ctx, '#38190d', wx + 2, bottomY + 2, ww - 4, 24);
    r(ctx, '#d4af37', wx + 4, bottomY + 2, ww - 8, 2); // brushed-brass window sill
    r(ctx, '#fef08a', wx + 8, bottomY + 2, ww - 16, 1);
    r(ctx, '#241007', wx + 4, bottomY + 4, ww - 8, 20);
    r(ctx, '#0f0805', wx + 2, bottomY + 26, ww - 4, 6); // dark granite street curb

    // 2 Warm Evening Biên Hòa Street-Front Tinted Glass Windows per wing
    const winStart = wx === 0 ? 44 : 422;
    for (let i = 0; i < 2; i++) {
      const gx = winStart + i * 94;
      r(ctx, '#b88722', gx, bottomY + 6, 78, 16); // brass window casing
      r(ctx, '#0e1726', gx + 2, bottomY + 8, 74, 12); // midnight-tinted street glass
      r(ctx, '#16243b', gx + 2, bottomY + 14, 74, 6); // distant dusk horizon sheen
      // Warm evening Biên Hòa street bokeh orbs visible outside through tinted glass!
      oval(ctx, 'rgba(251, 191, 36, 0.42)', gx + 17, bottomY + 13, 4, 3);
      r(ctx, '#fef08a', gx + 16, bottomY + 12, 2, 2);
      oval(ctx, 'rgba(249, 115, 22, 0.36)', gx + 34, bottomY + 15, 3, 2.5);
      r(ctx, '#fed7aa', gx + 34, bottomY + 14, 1, 1);
      oval(ctx, 'rgba(52, 211, 153, 0.34)', gx + 48, bottomY + 12, 3.5, 2.5);
      r(ctx, '#a7f3d0', gx + 48, bottomY + 11, 1, 1);
      oval(ctx, 'rgba(253, 224, 71, 0.38)', gx + 61, bottomY + 14, 4, 3);
      r(ctx, '#fffbeb', gx + 60, bottomY + 13, 2, 1);
      // Soft burgundy velvet side-curtains inside lounge glass
      r(ctx, '#6b121e', gx + 2, bottomY + 8, 6, 12);
      r(ctx, '#9f1239', gx + 3, bottomY + 8, 2, 12);
      r(ctx, '#6b121e', gx + 70, bottomY + 8, 6, 12);
      r(ctx, '#9f1239', gx + 71, bottomY + 8, 2, 12);
      // Slender brushed-brass mullions & subtle glass reflection
      r(ctx, 'rgba(255, 255, 255, 0.14)', gx + 12, bottomY + 9, 12, 1);
      r(ctx, '#b88722', gx + 26, bottomY + 8, 2, 12);
      r(ctx, '#b88722', gx + 52, bottomY + 8, 2, 12);
    }
  }

  // Brushed-Brass & Mahogany Entrance Doorposts flanking 4-tile south exit (x: 256..384)
  r(ctx, '#472111', 250, bottomY, 6, TILE);
  r(ctx, '#d4af37', 253, bottomY, 3, TILE);
  r(ctx, '#fef08a', 254, bottomY + 2, 1, TILE - 4);
  r(ctx, '#472111', 384, bottomY, 6, TILE);
  r(ctx, '#d4af37', 384, bottomY, 3, TILE);
  r(ctx, '#fef08a', 385, bottomY + 2, 1, TILE - 4);

  // Subtle floor shadow directly north of south walls
  r(ctx, 'rgba(12, 5, 3, 0.42)', 32, bottomY - 3, 224, 3);
  r(ctx, 'rgba(12, 5, 3, 0.42)', 384, bottomY - 3, 224, 3);

  // PLUSH GRAND ENTRANCE MAT centered at cols 8.5..11.5 (x: 266..374, y: 387..413)
  r(ctx, 'rgba(10, 4, 2, 0.52)', 264, 385, 112, 30);
  r(ctx, INK, 266, 387, 108, 26);
  r(ctx, '#d4af37', 267, 388, 106, 24);
  r(ctx, '#580f1c', 269, 390, 102, 20); // deep royal burgundy velvet mat
  r(ctx, '#facc15', 271, 392, 98, 1);
  r(ctx, '#facc15', 271, 407, 98, 1);
  for (let mx = 276; mx < 366; mx += 12) {
    r(ctx, 'rgba(254, 240, 138, 0.1)', mx, 393, 3, 14);
  }
  for (const [cx, cy] of [
    [271, 392],
    [366, 392],
    [271, 405],
    [366, 405],
  ] as const) {
    r(ctx, '#fef08a', cx, cy, 3, 3);
  }
}

/**
 * 6. Paints one ultra-detailed 2.5D Pro Championship Billiards Table strictly inside its 1:1 blocker rect,
 * complete with Simonis nap cloth, realistic dark cushion inner shadows, distinctive rail & pocket hardware,
 * and an overhead suspended matte-black & brushed-gold Championship LED Light Canopy.
 */
function paintChampionshipTable(ctx: CanvasRenderingContext2D, tbl: BidaTableDef, staticDemoBalls: boolean) {
  const { x, y, w, h } = tbl.rect;
  const isPool = tbl.kind === 'pool';
  const isT1 = tbl.id === 'table_1';
  const isT2 = tbl.id === 'table_2';
  const isVip = tbl.id === 'table_3';
  const isFinals = tbl.id === 'table_4';

  // Grounded floor contact shadow beneath table & legs
  r(ctx, 'rgba(8, 4, 2, 0.58)', x - 2, y + 3, w + 4, h + 4);

  // Carved dark mahogany/ebony corner legs with brushed-brass foot ferrules
  for (const lx of [x + 8, x + w - 18]) {
    r(ctx, '#140905', lx, y + h - 4, 10, 8);
    r(ctx, isFinals ? '#262d3d' : '#431e0d', lx + 1, y + h - 3, 8, 6);
    r(ctx, '#d4af37', lx + 1, y + h + 2, 8, 2);
  }

  // Distinct rail woodwork per table identity
  const railBase = isFinals ? '#24141d' : isVip ? '#3b1512' : isT2 ? '#4d2513' : '#3a190d';
  const railTop = isFinals ? '#5c192b' : isVip ? '#66241b' : isT2 ? '#783c1c' : '#5e2b15';
  const railSpec = isFinals ? '#88243c' : isVip ? '#8c3626' : isT2 ? '#9c5228' : '#7d3d1f';
  const railShade = isFinals ? '#170b11' : '#260f07';

  r(ctx, INK, x - 1, y - 1, w + 2, h + 2);
  r(ctx, railBase, x, y, w, h);
  r(ctx, railTop, x + 1, y + 1, w - 2, 6);
  r(ctx, railSpec, x + 2, y + 1, w - 4, 2);
  r(ctx, railShade, x + 1, y + h - 4, w - 2, 3);

  // Signature metallic rail inlays
  if (isFinals) {
    r(ctx, '#f59e0b', x + 7, y + 1, w - 14, 1);
    r(ctx, '#fef08a', x + 18, y + 1, w - 36, 1);
    r(ctx, '#f59e0b', x + 7, y + h - 2, w - 14, 1);
  } else if (isVip) {
    // Brushed-gold VIP rails
    r(ctx, '#d4af37', x + 8, y + 1, w - 16, 2);
    r(ctx, '#fef08a', x + 14, y + 1, w - 28, 1);
    r(ctx, '#d4af37', x + 8, y + h - 3, w - 16, 2);
  } else if (isT2) {
    // Warm walnut-bronze beveled inlay
    r(ctx, '#b88722', x + 8, y + 1, w - 16, 1);
    r(ctx, '#b88722', x + 8, y + h - 2, w - 16, 1);
  }

  // Polished Brass Pocket Castings (Pool 1 & 3) / Bronze-Gold Corner Miters (Carom 2 & 4)
  const cornerShade = isFinals ? '#92400e' : isT2 ? '#784912' : '#7c4f0f';
  const cornerMain = isFinals ? '#f59e0b' : isT2 ? '#c28d2b' : '#d4af37';
  const cornerHi = isFinals ? '#fef9c3' : '#fef08a';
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

  // Side pocket polished brass castings for Pool tables (Table 1 & Table 3)
  if (isPool) {
    r(ctx, '#7c4f0f', x + w / 2 - 6, y, 12, 4);
    r(ctx, '#d4af37', x + w / 2 - 5, y, 10, 4);
    r(ctx, '#fef08a', x + w / 2 - 4, y + 1, 8, 2);
    r(ctx, '#7c4f0f', x + w / 2 - 6, y + h - 4, 12, 4);
    r(ctx, '#d4af37', x + w / 2 - 5, y + h - 4, 10, 4);
    r(ctx, '#fef08a', x + w / 2 - 4, y + h - 3, 8, 2);
  }

  // Crisp White Mother-of-Pearl Diamond Sights along all 4 rails
  for (let d = 1; d <= 5; d++) {
    if (isPool && d === 3) continue;
    const dx = Math.round(x + (w * d) / 6);
    r(ctx, '#f8fafc', dx - 1, y + 3, 2, 2);
    r(ctx, '#f8fafc', dx - 1, y + h - 5, 2, 2);
  }
  for (let d = 1; d <= 3; d++) {
    const dy = Math.round(y + (h * d) / 4);
    r(ctx, '#f8fafc', x + 3, dy - 1, 2, 2);
    r(ctx, '#f8fafc', x + w - 5, dy - 1, 2, 2);
  }

  // Simonis Tournament Cloth Bed with crisp subtle brushed-nap shading & realistic cushion shadows!
  const pad = 8;
  const fx = x + pad;
  const fy = y + pad;
  const fw = w - pad * 2;
  const fh = h - pad * 2;
  const clothColor = isT1
    ? '#067d68' // Simonis Tournament Teal-Green
    : isT2
      ? '#1c56cc' // Simonis Royal Tournament Blue (heated Carom)
      : isVip
        ? '#06684d' // Emerald Pro Tournament Felt
        : '#173a8a'; // Championship Royal Navy-Blue Felt

  r(ctx, '#090d16', fx - 1, fy - 1, fw + 2, fh + 2);
  r(ctx, clothColor, fx, fy, fw, fh);

  // Subtle lengthwise Simonis wool nap texture stripes (zero orphan noise!)
  const napBand = shade(clothColor, -0.06);
  for (let ny = fy + 4; ny < fy + fh - 3; ny += 6) {
    r(ctx, napBand, fx + 3, ny, fw - 6, 2);
  }

  // Realistic 2.5D Dark Cushion Inner Shadows + beveled rubber cushion nose edge
  r(ctx, shade(clothColor, -0.34), fx, fy, fw, 3);
  r(ctx, shade(clothColor, -0.26), fx, fy, 3, fh);
  r(ctx, shade(clothColor, -0.18), fx, fy + fh - 2, fw, 2);
  r(ctx, shade(clothColor, -0.18), fx + fw - 2, fy, 2, fh);
  r(ctx, 'rgba(255, 255, 255, 0.12)', fx + 3, fy + 3, fw - 6, 1);

  // Luminous overhead LED canopy spotlight oval cast smoothly across table cloth
  const sheen = ctx.createRadialGradient(
    x + w / 2,
    y + h / 2,
    4,
    x + w / 2,
    y + h / 2,
    isFinals ? fw * 0.52 : fw * 0.45,
  );
  sheen.addColorStop(0, isFinals ? 'rgba(255, 252, 232, 0.28)' : 'rgba(255, 253, 240, 0.21)');
  sheen.addColorStop(0.65, isFinals ? 'rgba(253, 224, 71, 0.08)' : 'rgba(255, 255, 240, 0.05)');
  sheen.addColorStop(1, 'rgba(255, 255, 240, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(fx + 2, fy + 2, fw - 4, fh - 4);

  // Subtle chalk head-string (baulk line) & precision alignment spots
  r(ctx, 'rgba(255, 255, 255, 0.22)', fx + Math.round(fw * 0.26), fy + 3, 1, fh - 6);
  r(ctx, isFinals ? '#fde047' : 'rgba(255, 255, 255, 0.55)', fx + Math.round(fw * 0.74), y + h / 2 - 1, 2, 2);

  // Helper to paint one glossy pixel Aramith billiard ball
  const drawBall = (bx: number, by: number, color: string, rad = 2.6, striped = false) => {
    oval(ctx, 'rgba(5, 10, 14, 0.48)', bx + 1, by + 1.5, rad, rad * 0.8);
    oval(ctx, striped ? '#f8fafc' : color, bx, by, rad, rad);
    if (striped) {
      r(ctx, color, bx - 2, by - 1, 5, 2);
    }
    r(ctx, '#ffffff', bx - 1, by - 1, 1, 1);
  };

  if (isPool) {
    // 6 Deep Leather Drop Nets & Pocket Mouths
    const pr = 3.9;
    for (const [px, py] of [
      [fx + 1, fy + 1],
      [fx + fw - 1, fy + 1],
      [fx + 1, fy + fh - 1],
      [fx + fw - 1, fy + fh - 1],
    ] as const) {
      oval(ctx, '#29150c', px, py, pr + 0.6, pr + 0.6); // leather rim
      oval(ctx, '#09090b', px, py, pr - 0.2, pr - 0.2); // deep drop pocket
    }
    oval(ctx, '#29150c', x + w / 2, fy, pr, pr - 0.4);
    oval(ctx, '#09090b', x + w / 2, fy, pr - 0.5, pr - 1);
    oval(ctx, '#29150c', x + w / 2, fy + fh, pr, pr - 0.4);
    oval(ctx, '#09090b', x + w / 2, fy + fh, pr - 0.5, pr - 1);

    if (isT1) {
      // Table 1 (Pool 8-Ball): Iconic Tight 8-Ball Opening Break Rack + Cue Ball
      drawBall(fx + 30, y + h / 2, '#f8fafc', 2.6);
      const rx = fx + fw - 42;
      const ry = y + h / 2;
      drawBall(rx, ry, '#facc15', 2.2);
      drawBall(rx + 6, ry - 3.5, '#2563eb', 2.2);
      drawBall(rx + 6, ry + 3.5, '#dc2626', 2.2, true);
      drawBall(rx + 12, ry - 7, '#9333ea', 2.2);
      drawBall(rx + 12, ry, '#09090b', 2.2);
      drawBall(rx + 12, ry + 7, '#f97316', 2.2);
      drawBall(rx + 18, ry - 10.5, '#16a34a', 2.2, true);
      drawBall(rx + 18, ry - 3.5, '#dc2626', 2.2);
      drawBall(rx + 18, ry + 3.5, '#2563eb', 2.2, true);
      drawBall(rx + 18, ry + 10.5, '#991b1b', 2.2);
    } else {
      // Table 3 (VIP Pool & 9-Ball): Stationary resting balls + sleek cue-rest & Kamui chalk cube on rail!
      drawBall(fx + 22, y + h / 2 - 12, '#9333ea', 2.5);
      drawBall(fx + 56, y + h / 2 - 12, '#2563eb', 2.5);
      drawBall(fx + 52, y + h / 2 + 13, '#dc2626', 2.5, true);
      drawBall(fx + 106, y + h / 2 + 13, '#16a34a', 2.5);
      if (staticDemoBalls) {
        drawBall(fx + 38, y + h / 2 + 5, '#f8fafc', 2.7); // Cue ball (animated in live mode!)
        drawBall(fx + 96, y + h / 2 - 4, '#facc15', 2.6, true); // 9-ball target (potted in live mode!)
      }
      // Sleek resting Pro Cue Stick + Kamui Blue Chalk Cube resting neatly on bottom mahogany-gold rail!
      r(ctx, '#38bdf8', x + 15, y + h - 5, 2, 2); // chalked tip
      r(ctx, '#f8fafc', x + 17, y + h - 5, 2, 2); // ivory ferrule
      r(ctx, '#fde68a', x + 19, y + h - 5, 20, 2); // maple shaft
      r(ctx, '#facc15', x + 39, y + h - 5, 2, 2); // brass collar
      r(ctx, '#111827', x + 41, y + h - 5, 18, 2); // ebony butt
      // Miniature Kamui blue chalk cube perched on right-bottom rail corner
      r(ctx, INK, x + w - 28, y + h - 6, 5, 5);
      r(ctx, '#0ea5e9', x + w - 27, y + h - 5, 3, 3);
      r(ctx, '#bae6fd', x + w - 27, y + h - 5, 2, 1);
    }
  } else {
    // Carom 3 Băng (Pocketless Tournament Layout — 3 crisp alignment spots!)
    const spotCol = isFinals ? '#fde047' : 'rgba(255, 255, 255, 0.72)';
    r(ctx, spotCol, fx + Math.round(fw * 0.26) - 1, y + h / 2 - 1, 2, 2); // head spot
    r(ctx, spotCol, x + w / 2 - 1, y + h / 2 - 1, 2, 2); // center spot
    r(ctx, spotCol, fx + Math.round(fw * 0.74) - 1, y + h / 2 - 1, 2, 2); // foot spot
    if (isFinals) {
      // Golden UMB Championship Finals center diamond frame
      r(ctx, 'rgba(250, 204, 21, 0.42)', x + w / 2 - 7, y + h / 2 - 7, 14, 14);
      r(ctx, clothColor, x + w / 2 - 6, y + h / 2 - 6, 12, 12);
      r(ctx, '#fde047', x + w / 2 - 1, y + h / 2 - 1, 2, 2);
    }

    if (staticDemoBalls) {
      if (isT2) {
        drawBall(fx + 34, fy + 15, '#f8fafc', 3.0);
        drawBall(fx + fw / 2 + 4, fy + fh - 14, '#facc15', 3.0);
        drawBall(fx + fw - 30, y + h / 2 - 3, '#ef4444', 3.0);
      } else {
        drawBall(fx + 44, y + h / 2 + 9, '#f8fafc', 3.0);
        drawBall(fx + fw - 44, fy + 13, '#facc15', 3.0);
        drawBall(fx + fw - 26, fy + fh - 14, '#ef4444', 3.0);
      }
    }
  }

  // OVERHEAD SUSPENDED CHAMPIONSHIP MATTE-BLACK & BRUSHED-GOLD LED LIGHT CANOPY
  const barW = 114;
  const barX = Math.round(x + (w - barW) / 2);
  const barY = y - 9;
  // Twin slim steel suspension rods
  r(ctx, '#475569', barX + 18, barY - 2, 2, 2);
  r(ctx, '#475569', barX + barW - 20, barY - 2, 2, 2);
  // Matte-obsidian canopy shell & brushed-gold bevel trim
  r(ctx, INK, barX - 1, barY, barW + 2, 6);
  r(ctx, '#111827', barX, barY + 1, barW, 4); // matte-black tournament housing
  r(ctx, '#334155', barX + 2, barY + 1, barW - 4, 1); // subtle top chamfer
  r(ctx, '#b88722', barX, barY + 1, 4, 4); // left brushed-gold endcap
  r(ctx, '#b88722', barX + barW - 4, barY + 1, 4, 4); // right brushed-gold endcap
  r(ctx, '#facc15', barX + 1, barY + 2, 2, 2);
  r(ctx, '#facc15', barX + barW - 3, barY + 2, 2, 2);
  // Continuous warm-white Championship LED diffuser strip along underside
  r(ctx, isFinals ? '#fef08a' : '#fffbeb', barX + 6, barY + 4, barW - 12, 1);
  r(
    ctx,
    isFinals ? 'rgba(253, 224, 71, 0.24)' : 'rgba(255, 251, 235, 0.18)',
    barX + 4,
    barY + 5,
    barW - 8,
    3,
  );
}

/** 7. Twin Bottom-Corner VIP Spectator Lounges: Lush Palms in Brass Planters, Tufted Chesterfield Sofas & Marble Cocktail Tables */
function paintSpectatorCornerLounge(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  const isLeft = side === 'left';
  // Left blocker: { x: 34, y: 348, w: 84, h: 34 } | Right blocker: { x: 522, y: 348, w: 84, h: 34 }
  const plantX = isLeft ? 34 : 586;
  const sofaX = isLeft ? 56 : 544;
  const tableX = isLeft ? 98 : 522;
  const baseY = 348;

  // Grounded lounge floor contact shadow
  r(ctx, 'rgba(10, 4, 2, 0.54)', isLeft ? 34 : 522, baseY + 28, 84, 7);

  // 7a. Lush Potted Monstera / Areca Palm in Sculpted Brushed-Brass Planter
  r(ctx, INK, plantX + 3, baseY + 14, 14, 19);
  r(ctx, '#784912', plantX + 4, baseY + 15, 12, 17); // sculpted antique brass planter
  r(ctx, '#d4af37', plantX + 5, baseY + 16, 4, 15); // warm gold vertical sheen
  r(ctx, '#fef08a', plantX + 4, baseY + 15, 12, 2); // gleaming rolled brass rim
  r(ctx, '#b88722', plantX + 5, baseY + 29, 10, 2);
  // Hue-shifted lush tropical palm & Monstera fronds
  oval(ctx, '#064e3b', plantX + 10, baseY + 9, 10, 7);
  oval(ctx, '#047857', plantX + 10, baseY + 7, 8, 5);
  r(ctx, '#10b981', plantX + 1, baseY + 4, 7, 3);
  r(ctx, '#10b981', plantX + 12, baseY + 3, 7, 3);
  r(ctx, '#34d399', plantX + 6, baseY + 1, 7, 4);
  r(ctx, '#a7f3d0', plantX + 8, baseY + 2, 3, 2); // sunlit tropical tip

  // 7b. Plush Tufted Burgundy Leather Chesterfield Sofa with Gold Studs (40×32)
  r(ctx, INK, sofaX, baseY + 2, 40, 30);
  r(ctx, '#5c0f1b', sofaX + 1, baseY + 3, 38, 10); // Chesterfield tufted backrest
  r(ctx, '#9f1239', sofaX + 3, baseY + 4, 34, 3);
  r(ctx, '#be123c', sofaX + 5, baseY + 4, 30, 1); // glossy leather crest
  for (const tx of [sofaX + 9, sofaX + 19, sofaX + 29]) {
    r(ctx, '#380810', tx, baseY + 8, 2, 2); // deep diamond button tufts
    r(ctx, '#d4af37', tx, baseY + 8, 1, 1); // subtle gold button catch
  }
  // Twin plush tufted leather seat cushions
  r(ctx, '#4d0b16', sofaX + 5, baseY + 14, 14, 14);
  r(ctx, '#4d0b16', sofaX + 21, baseY + 14, 14, 14);
  r(ctx, '#881337', sofaX + 6, baseY + 15, 12, 10);
  r(ctx, '#881337', sofaX + 22, baseY + 15, 12, 10);
  r(ctx, '#be123c', sofaX + 7, baseY + 16, 10, 2);
  r(ctx, '#be123c', sofaX + 23, baseY + 16, 10, 2);
  // Rolled Chesterfield arms with gleaming gold nailhead studs
  r(ctx, '#7f1d1d', sofaX + 1, baseY + 10, 4, 19);
  r(ctx, '#7f1d1d', sofaX + 35, baseY + 10, 4, 19);
  for (const sy of [12, 16, 20, 24]) {
    r(ctx, '#fde047', sofaX + 2, baseY + sy, 1, 1);
    r(ctx, '#fde047', sofaX + 37, baseY + sy, 1, 1);
  }
  r(ctx, '#2b130a', sofaX + 3, baseY + 29, 34, 3);
  r(ctx, '#d4af37', sofaX + 4, baseY + 29, 32, 1);

  // 7c. Marble-Top Brushed-Brass Cocktail Table with Iced Coffee & Miniature Cue-Ball Coaster (20×24)
  const tcX = tableX + 10;
  const tcY = baseY + 17;
  r(ctx, '#784912', tcX - 2, tcY + 5, 4, 9); // brass pedestal stem
  r(ctx, '#d4af37', tcX - 6, tcY + 13, 12, 2); // brass base
  r(ctx, '#fef08a', tcX - 4, tcY + 13, 8, 1);
  // Round Carrara marble tabletop inside gleaming brushed-brass rim
  oval(ctx, INK, tcX, tcY, 10, 8);
  oval(ctx, '#d4af37', tcX, tcY, 9, 7);
  oval(ctx, '#e2e8f0', tcX, tcY, 7.5, 5.5); // white marble surface
  r(ctx, '#94a3b8', tcX - 4, tcY + 1, 5, 1); // delicate marble vein
  oval(ctx, '#f8fafc', tcX - 1, tcY - 2, 3.5, 2);
  // Iced coffee glass + tiny cue-ball brass coaster/ashtray
  r(ctx, '#bae6fd', tcX - 5, tcY - 4, 4, 5);
  r(ctx, '#78350f', tcX - 4, tcY - 3, 2, 3);
  r(ctx, '#fef3c7', tcX - 4, tcY - 1, 2, 1);
  oval(ctx, '#b88722', tcX + 3, tcY + 1, 3, 2.5); // brass ashtray/coaster
  oval(ctx, '#f8fafc', tcX + 3, tcY + 1, 1.8, 1.5); // miniature cue-ball accent
}

/** Paints the flagship 20×13 Luxury Matchroom / Predator H2S Championship Billiards Lounge */
export function paintBidaInterior(options: PaintBidaOptions = {}): HTMLCanvasElement {
  const staticDemoBalls = options.staticDemoBalls ?? true;
  const c = document.createElement('canvas');
  c.width = BIDA_W;
  c.height = BIDA_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Dark-walnut herringbone parquet, brass walkway inlays, burgundy-velvet runway + crossed cues crest & 4 VIP bays
  paintFloorAndCarpets(ctx);

  // 2. Warm overhead canopy, TV-stage, bar, gallery & wall-wash ambient light pools
  paintAmbientClubGlow(ctx);

  // 3. Fluted dark-walnut acoustic back wall, recessed gold LED cove & 3 beveled brass signage frames
  paintBackWall(ctx);

  // 4. Continuous 3-Zone Marble Craft Bar, LED TV/Trophy Stage & Illuminated Carbon Cue Gallery
  paintLoungeCounter(ctx);

  // 5. Perimeter Mahogany Walls, Wall-Wash Sconces, Club Art Posters, Street Bokeh Windows & Grand Mat
  paintPerimeterWalls(ctx);

  // 6. All 4 Ultra-Detailed Pro Championship Billiards Tables + Overhead Suspended LED Light Canopies
  for (const tbl of BIDA_TABLES) {
    paintChampionshipTable(ctx, tbl, staticDemoBalls);
  }

  // 7. Twin Bottom-Corner Chesterfield VIP Spectator Lounges, Marble Cocktail Tables & Brass-Planter Palms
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
  r(ctx, '#78716c', 16, 40, 2, 1);
  r(ctx, '#78716c', 25, 40, 2, 1);

  if (person.avatarStyle.pose === 'manager') {
    // Anh Tuấn — Tailored Emerald Velvet Waistcoat, Crisp White Shirt, Gold Tie & Tournament Clipboard
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#f8fafc', 18, 19, 8, 7);
    r(ctx, '#b45309', 21, 20, 2, 9);
    r(ctx, accent, 21, 21, 2, 2);
    r(ctx, accent, 21, 25, 2, 1);
    r(ctx, '#fbbf24', 15, 22, 3, 2);

    r(ctx, INK, 7, 21, 7, 10);
    r(ctx, '#f8fafc', 10, 22, 3, 5);
    r(ctx, skin, 9, 26, 3, 3);
    r(ctx, '#582914', 5, 23, 6, 9);
    r(ctx, '#f8fafc', 6, 24, 4, 7);
    r(ctx, '#10b981', 7, 25, 2, 1);
    r(ctx, '#0f172a', 7, 27, 2, 1);
    r(ctx, INK, 30, 20, 6, 9);
    r(ctx, '#f8fafc', 30, 21, 4, 5);
    r(ctx, skin, 31, 24, 4, 4);

    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#334155', 16, 8, 6, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#b91c1c', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'referee') {
    // Trọng Tài Huy — International Navy Referee Waistcoat, Bow Tie & Crisp White Referee Gloves
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#ffffff', 18, 19, 8, 8);
    r(ctx, '#09090b', 19, 20, 6, 2);
    r(ctx, '#facc15', 21, 24, 2, 3);
    r(ctx, '#38bdf8', 25, 22, 3, 2);

    r(ctx, INK, 9, 21, 5, 10);
    r(ctx, '#ffffff', 10, 22, 3, 5);
    r(ctx, '#f8fafc', 10, 27, 3, 3);
    r(ctx, INK, 30, 20, 6, 9);
    r(ctx, '#ffffff', 30, 21, 4, 5);
    r(ctx, '#f8fafc', 31, 24, 4, 4);

    r(ctx, INK, 13, 7, 18, 13);
    r(ctx, hair, 14, 8, 16, 5);
    r(ctx, '#475569', 15, 8, 5, 2);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#991b1b', 20, 17, 4, 1);
  } else if (person.avatarStyle.pose === 'barista') {
    // Lan Pha Chế — Cream Blouse + Burgundy Barista Apron carrying brass tray with Iced Coffee & Espresso
    r(ctx, '#1c1917', 16, 36, 4, 4);
    r(ctx, '#1c1917', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, '#fef3c7', 14, 19, 16, 18);
    r(ctx, shirt, 15, 22, 14, 15);
    r(ctx, shirtDark, 15, 22, 3, 15);
    r(ctx, accent, 16, 23, 12, 1);

    r(ctx, INK, 6, 25, 32, 5);
    r(ctx, '#d4af37', 7, 26, 30, 3);
    r(ctx, INK, 10, 16, 8, 10);
    r(ctx, '#bae6fd', 11, 17, 6, 8);
    r(ctx, '#78350f', 11, 18, 6, 4);
    r(ctx, '#fef3c7', 11, 22, 6, 3);
    r(ctx, '#ef4444', 15, 13, 1, 5);
    r(ctx, INK, 26, 20, 8, 6);
    r(ctx, '#ffffff', 27, 21, 6, 4);
    r(ctx, '#78350f', 28, 21, 4, 2);

    r(ctx, INK, 17, 4, 10, 5);
    r(ctx, hair, 18, 5, 8, 4);
    r(ctx, '#7c3a1d', 19, 5, 4, 1);
    r(ctx, '#facc15', 19, 7, 6, 1);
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
    // Minh Long — Sleek Pro Billiards Black-Emerald Jersey, Black Shooting Glove & Diagonal Predator Carbon Cue
    r(ctx, '#0f172a', 16, 36, 4, 4);
    r(ctx, '#0f172a', 24, 36, 4, 4);
    r(ctx, INK, 12, 18, 20, 20);
    r(ctx, shirt, 13, 19, 18, 18);
    r(ctx, '#1e293b', 13, 19, 3, 18);
    r(ctx, accent, 13, 19, 18, 3);
    r(ctx, '#fbbf24', 17, 24, 10, 2);
    r(ctx, accent, 15, 31, 14, 2);

    r(ctx, INK, 8, 21, 5, 9);
    r(ctx, shirt, 9, 22, 3, 5);
    r(ctx, '#0f172a', 9, 26, 3, 3);
    r(ctx, '#38bdf8', 9, 26, 3, 1);
    r(ctx, INK, 31, 21, 5, 9);
    r(ctx, shirt, 31, 22, 4, 5);
    r(ctx, skin, 31, 26, 4, 3);

    r(ctx, INK, 13, 6, 18, 14);
    r(ctx, hair, 14, 7, 16, 6);
    r(ctx, '#64748b', 15, 7, 7, 2);
    r(ctx, '#94a3b8', 17, 7, 3, 1);
    r(ctx, skin, 15, 12, 14, 7);
    r(ctx, skinShade, 15, 17, 14, 2);
    r(ctx, INK, 18, 14, 2, 2);
    r(ctx, INK, 24, 14, 2, 2);
    r(ctx, '#ffffff', 20, 16, 4, 2);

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
    // Khang Cổ Vũ — Stylish Burgundy Bomber Jacket, White Tee & Iced Coffee cheering beside VIP Sofa
    r(ctx, '#1e293b', 16, 36, 4, 4);
    r(ctx, '#1e293b', 24, 36, 4, 4);
    r(ctx, INK, 13, 18, 18, 20);
    r(ctx, shirt, 14, 19, 16, 18);
    r(ctx, shirtDark, 14, 19, 3, 18);
    r(ctx, '#f8fafc', 18, 19, 8, 17);
    r(ctx, accent, 19, 24, 6, 3);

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
