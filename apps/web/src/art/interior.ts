import { COMPANY_DESKS, COMPANY_COLS, COMPANY_ROWS, TILE, type Rect } from '@cozy/game-data';
import { shade } from './pixel';

type Palette = {
  floor: string;
  seam: string;
  wall: string;
  trim: string;
  accent: string;
  ink: string;
  wood: string;
  brass: string;
  brassHi: string;
};

const OFFICE: Palette = {
  floor: '#cfb38e',
  seam: '#b1926d',
  wall: '#ece4d0',
  trim: '#3d584e',
  accent: '#a9c7a0',
  ink: '#1d322b',
  wood: '#ebcb99',
  brass: '#c99f4d',
  brassHi: '#f3da96',
};

type SeatStyle = 'techlead' | 'frontend' | 'backend' | 'qa';

/** Static, cached canvas art: high-craft Vietnamese tech-studio pixel art with zero per-frame allocation. */
class RoomPainter {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;

  constructor(
    readonly p: Palette,
    width: number,
    height: number,
  ) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  shell(woodFloor: boolean) {
    const { width: w, height: h } = this.canvas;
    const p = this.p;
    this.rect(0, 0, w, h, shade(p.trim, -0.36));

    // Staggered warm honey-oak wood floor planks with tonal richness & subtle grain
    const plankShades = ['#cfb38e', '#c8aa83', '#d5ba96', '#c5a67f'];
    this.rect(32, 64, w - 64, h - 64, p.floor);
    const rowH = woodFloor ? 16 : 32;
    for (let y = 64, row = 0; y < h; y += rowH, row++) {
      const offset = woodFloor ? (row * 37) % 64 : row % 2 ? 32 : 0;
      const plankW = woodFloor ? 96 : 64;
      let seg = 0;
      for (let x = 32 - offset; x < w - 32; x += plankW, seg++) {
        const sx = Math.max(32, x);
        const ex = Math.min(w - 32, x + plankW);
        const pw = ex - sx;
        if (pw <= 0) continue;
        const tone = plankShades[(row * 3 + seg * 5) % plankShades.length]!;
        this.rect(sx, y, pw, rowH, tone);
        // Subtle sunlit top bevel & warm woodgrain streaks
        this.rect(sx, y + 1, pw, 1, shade(tone, 0.08));
        if (woodFloor && pw > 24) {
          const g1 = sx + 8 + ((row * 11 + seg * 7) % 14);
          const g1w = Math.min(ex - g1 - 4, 24 + ((row + seg) % 16));
          if (g1w > 6) this.rect(g1, y + 5, g1w, 1, shade(tone, -0.07));
          const g2 = sx + 14 + ((row * 7 + seg * 13) % 18);
          const g2w = Math.min(ex - g2 - 4, 18 + ((row * 2 + seg) % 14));
          if (g2w > 6) this.rect(g2, y + 10, g2w, 1, shade(tone, 0.06));
          // Occasional tiny oak wood knot
          if ((row + seg) % 4 === 0 && sx + 32 < ex - 6) {
            this.rect(sx + 30, y + 7, 3, 2, shade(tone, -0.14));
            this.rect(sx + 31, y + 8, 1, 1, shade(tone, -0.22));
          }
        }
        // Plank end joint seam (strictly inside floor bounds so highlight never touches right wall)
        if (x > 32 && x < w - 33) {
          this.rect(x, y, 1, rowH, p.seam);
          this.rect(x + 1, y + 1, 1, rowH - 2, shade(tone, 0.05));
        }
      }
      // Horizontal plank groove
      this.rect(32, y, w - 64, 1, p.seam);
    }

    // Soft perimeter baseboard ambient occlusion shadows
    this.rect(32, 64, w - 64, 6, 'rgba(30, 26, 20, 0.14)');
    this.rect(32, 64, w - 64, 2, 'rgba(20, 28, 24, 0.16)');
    this.rect(32, 64, 5, h - 96, 'rgba(24, 30, 26, 0.12)');
    this.rect(w - 37, 64, 5, h - 96, 'rgba(24, 30, 26, 0.12)');
    this.rect(32, 315, 160, 5, 'rgba(24, 30, 26, 0.14)');
    this.rect(320, 315, w - 352, 5, 'rgba(24, 30, 26, 0.14)');

    // Back wall: architectural crown, warm cream plaster, beadboard wainscot & brass-accented skirting
    this.rect(8, 4, w - 16, 56, p.wall);
    this.rect(4, 0, w - 8, 4, shade(p.trim, 0.22));
    this.rect(8, 4, w - 16, 2, '#fff6e4');
    this.rect(8, 6, w - 16, 2, 'rgba(130, 114, 86, 0.12)');
    // Beadboard wainscoting lower band
    this.rect(8, 44, w - 16, 12, shade(p.wall, -0.09));
    this.rect(8, 44, w - 16, 1, '#fff6e4');
    for (let x = 16; x < w - 16; x += 16) {
      this.rect(x, 45, 1, 11, shade(p.wall, -0.17));
      this.rect(x + 1, 45, 1, 11, '#f7f1e0');
    }
    // Deep forest-sage chair rail & baseboard with antique brass inlay
    this.rect(8, 56, w - 16, 8, p.trim);
    this.rect(8, 56, w - 16, 1, p.brass);
    this.rect(8, 58, w - 16, 2, p.accent);
    this.rect(8, 62, w - 16, 2, shade(p.trim, -0.2));

    // Paneled side walls preserving original server wall collision footprint
    for (const x of [0, w - 32]) {
      this.rect(x + 2, 64, 28, 256, shade(p.wall, -0.16));
      this.rect(x + 2, 64, 3, 256, shade(p.trim, 0.14));
      this.rect(x + 27, 64, 5, 256, p.trim);
      this.rect(x + 27, 64, 1, 256, p.accent);
      // Recessed wainscot molding panels along lower wall
      for (let y = 184; y < 314; y += 32) {
        this.rect(x + 7, y, 17, 26, shade(p.wall, -0.26));
        this.rect(x + 8, y + 1, 15, 24, shade(p.wall, -0.1));
        this.rect(x + 9, y + 2, 13, 1, '#f7f1df');
      }
    }

    // Tall sunlit side windows with lush outdoor foliage & cozy windowsill props
    for (const [idx, x] of [6, w - 26].entries()) {
      this.rect(x, 94, 20, 76, p.ink);
      this.rect(x + 1, 95, 18, 74, '#4c655c');
      // Daylight sky gradient
      this.rect(x + 3, 98, 14, 28, '#c5e4e2');
      this.rect(x + 3, 126, 14, 22, '#dcf0e6');
      // Soft window reflection sheen
      this.rect(x + 4, 100, 4, 24, '#eef9f4');
      this.rect(x + 9, 102, 2, 14, '#e4f5ee');
      // Exterior leafy greenery silhouette
      this.rect(x + 3, 148, 14, 16, '#6e946b');
      this.rect(x + 4, 143, 6, 9, '#8cb17e');
      this.rect(x + 11, 145, 5, 8, '#7ea374');
      this.rect(x + 6, 149, 4, 4, '#a6c68f');
      // Window mullions
      this.rect(x + 3, 132, 14, 3, p.wall);
      this.rect(x + 9, 98, 2, 66, p.wall);
      // Deep oak window sill
      this.rect(x - 1, 168, 22, 5, '#8c6b48');
      this.rect(x, 168, 20, 2, p.wood);
      if (idx === 0) {
        // Left sill: cozy miniature tech book + tiny succulent
        this.rect(x + 2, 164, 8, 4, '#2563eb');
        this.rect(x + 3, 165, 6, 2, '#f8fafc');
        this.rect(x + 12, 163, 5, 5, '#c26d4a');
        this.rect(x + 11, 159, 7, 4, '#4ade80');
        this.rect(x + 13, 158, 3, 2, '#86efac');
      } else {
        // Right sill: miniature hackathon golden trophy + tiny ceramic cup
        this.rect(x + 3, 161, 6, 4, p.brassHi);
        this.rect(x + 5, 165, 2, 2, p.brass);
        this.rect(x + 3, 167, 6, 1, '#5c3d1e');
        this.rect(x + 12, 163, 5, 5, '#f5efe2');
        this.rect(x + 13, 164, 3, 1, '#6f4e37');
      }
    }

    // South foreground wall & cushioned waiting benches
    this.rect(0, 320, 192, 32, p.trim);
    this.rect(320, 320, w - 320, 32, p.trim);
    this.rect(8, 321, 184, 1, p.brass);
    this.rect(320, 321, w - 328, 1, p.brass);
    this.rect(8, 323, 184, 2, p.accent);
    this.rect(320, 323, w - 328, 2, p.accent);
    this.rect(4, 346, 188, 6, shade(p.trim, -0.26));
    this.rect(320, 346, w - 324, 6, shade(p.trim, -0.26));

    for (const x of [48, 352]) {
      // Bench shadow + oak base + stitched sage-velvet cushions
      this.rect(x - 1, 327, 114, 17, 'rgba(15, 25, 22, 0.34)');
      this.rect(x, 327, 112, 15, '#6b4f34');
      this.rect(x + 2, 328, 108, 12, '#4a6b5c');
      for (let i = 0; i < 3; i++) {
        const sx = x + 4 + i * 35;
        this.rect(sx, 329, 33, 9, '#8cb096');
        this.rect(sx + 1, 329, 31, 2, '#bad4bb');
        this.rect(sx + 15, 333, 3, 2, '#5e806b'); // tuft button
        this.rect(sx, 338, 33, 2, '#5c7e6a');
      }
    }

    // Entry threshold mat aligned with shared 4-tile south exit (crisp resolution:3 text added in CompanyScene)
    this.rect(198, 320, 116, 31, p.ink);
    this.rect(200, 322, 112, 27, '#274038');
    this.rect(202, 324, 108, 23, p.brass);
    this.rect(203, 325, 106, 21, '#1d322b');
    this.rect(206, 327, 100, 1, p.accent);
    this.rect(206, 343, 100, 1, p.accent);

    // Lush ceramic potted monstera & snake plants tucked cleanly in side wall niches
    this.monsteraPlant(4, 194, '#ebe1c8');
    this.snakePlant(6, 266, '#c97a57');
    this.snakePlant(w - 26, 188, '#c97a57');
    this.monsteraPlant(w - 28, 256, '#ebe1c8');

    this.sunlight();
  }

  sunlight() {
    // Soft diagonal afternoon sunbeams from both side windows
    for (let i = 0; i < 3; i++) {
      const lx = 34 + i * 16;
      const ly = 96 + i * 24;
      for (let row = 0; row < 22; row++) {
        this.rect(lx + Math.floor(row * 0.65), ly + row, 34, 1, 'rgba(255, 241, 200, 0.11)');
      }
    }
    for (let i = 0; i < 2; i++) {
      const rx = 434 - i * 16;
      const ry = 100 + i * 26;
      for (let row = 0; row < 18; row++) {
        this.rect(rx - Math.floor(row * 0.65), ry + row, 28, 1, 'rgba(255, 241, 200, 0.08)');
      }
    }
  }

  rug(x: number, y: number, w: number, h: number, baseColor: string, warm = false) {
    // Contact floor shadow
    this.rect(x + 2, y + 2, w, h, 'rgba(24, 34, 28, 0.18)');
    this.rect(x, y, w, h, shade(baseColor, -0.14));
    this.rect(x + 1, y + 1, w - 2, h - 2, baseColor);
    // Subtle woven textile texture
    for (let py = y + 4; py < y + h - 4; py += 4) {
      this.rect(x + 3, py, w - 6, 1, py % 8 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)');
    }
    for (let px = x + 8; px < x + w - 8; px += 8) {
      this.rect(px, y + 6, 1, h - 12, 'rgba(255,255,255,0.045)');
    }
    // Geometric inner double border + corner square ornaments
    const outerRim = warm ? this.p.brass : '#b8cba7';
    const innerRim = warm ? this.p.accent : '#dbe5c8';
    this.rect(x + 4, y + 4, w - 8, 1, outerRim);
    this.rect(x + 4, y + h - 5, w - 8, 1, outerRim);
    this.rect(x + 4, y + 4, 1, h - 8, outerRim);
    this.rect(x + w - 5, y + 4, 1, h - 8, outerRim);

    this.rect(x + 7, y + 7, w - 14, 1, innerRim);
    this.rect(x + 7, y + h - 8, w - 14, 1, innerRim);
    this.rect(x + 7, y + 7, 1, h - 14, innerRim);
    this.rect(x + w - 8, y + 7, 1, h - 14, innerRim);

    // Corner decorative squares
    for (const [cx, cy] of [
      [x + 4, y + 4],
      [x + w - 8, y + 4],
      [x + 4, y + h - 8],
      [x + w - 8, y + h - 8],
    ]) {
      this.rect(cx!, cy!, 4, 4, outerRim);
      this.rect(cx! + 1, cy! + 1, 2, 2, this.p.brassHi);
    }
  }

  monsteraPlant(x: number, y: number, potColor: string) {
    this.rect(x + 4, y + 33, 18, 4, 'rgba(20, 32, 25, 0.28)');
    // Glazed ceramic pot with rim & soil
    this.rect(x + 5, y + 20, 15, 14, shade(potColor, -0.35));
    this.rect(x + 6, y + 21, 13, 12, potColor);
    this.rect(x + 6, y + 21, 5, 12, shade(potColor, 0.1));
    this.rect(x + 4, y + 19, 17, 3, shade(potColor, 0.14));
    this.rect(x + 6, y + 19, 13, 2, '#4a3728');
    // Stems & layered lush monstera leaves
    this.rect(x + 11, y + 6, 3, 14, '#36583d');
    this.rect(x + 2, y + 8, 11, 7, '#2f5e42');
    this.rect(x + 3, y + 9, 9, 5, '#4c855e');
    this.rect(x + 4, y + 10, 4, 2, '#86ba84');
    this.rect(x + 12, y + 2, 11, 8, '#3d724e');
    this.rect(x + 13, y + 3, 9, 6, '#5ea16d');
    this.rect(x + 15, y + 4, 5, 2, '#a3d193');
    this.rect(x + 11, y + 12, 13, 6, '#285239');
    this.rect(x + 12, y + 13, 10, 4, '#477d59');
    this.rect(x + 14, y + 14, 4, 1, '#84b882');
    this.rect(x + 7, y + 1, 7, 7, '#4f8c60');
    this.rect(x + 9, y + 2, 4, 3, '#97c98d');
  }

  snakePlant(x: number, y: number, potColor: string) {
    this.rect(x + 3, y + 28, 16, 4, 'rgba(20, 32, 25, 0.25)');
    // Terracotta pot
    this.rect(x + 4, y + 17, 13, 12, shade(potColor, -0.32));
    this.rect(x + 5, y + 18, 11, 10, potColor);
    this.rect(x + 5, y + 18, 4, 10, shade(potColor, 0.14));
    this.rect(x + 3, y + 16, 15, 3, shade(potColor, 0.1));
    this.rect(x + 5, y + 16, 11, 2, '#4a3728');
    // Upright variegated snake-plant blades with gold-green margins
    const blades = [
      [6, 4, 3, 13, '#3b6e49', '#b9d88b'],
      [10, 1, 3, 16, '#2f5e3e', '#d1e59c'],
      [14, 5, 3, 12, '#457c52', '#b9d88b'],
    ] as const;
    for (const [bx, by, bw, bh, mid, edge] of blades) {
      this.rect(x + bx, y + by, bw, bh, mid);
      this.rect(x + bx, y + by, 1, bh - 1, edge);
      this.rect(x + bx + 1, y + by + 3, 1, 2, '#86bd82');
      this.rect(x + bx + 1, y + by + 8, 1, 2, '#86bd82');
    }
  }

  sconce(x: number) {
    // Layered warm amber sconce glow halo
    this.rect(x - 10, 6, 21, 44, 'rgba(255, 232, 166, 0.12)');
    this.rect(x - 7, 10, 15, 34, 'rgba(255, 240, 192, 0.20)');
    // Brushed brass stem & mount
    this.rect(x - 1, 18, 3, 16, this.p.brass);
    this.rect(x, 18, 1, 16, this.p.brassHi);
    this.rect(x - 4, 32, 9, 3, shade(this.p.brass, -0.25));
    this.rect(x - 3, 33, 7, 1, this.p.brassHi);
    // Frosted amber glass shade with glowing core
    this.rect(x - 6, 15, 13, 9, '#d6a456');
    this.rect(x - 5, 16, 11, 7, '#f8d58a');
    this.rect(x - 3, 17, 7, 4, '#fff7d6');
    this.rect(x - 5, 15, 11, 1, '#fffbeb');
  }

  workstationSeat(x: number, y: number, style: SeatStyle) {
    // Sleek charcoal-sage stitched desk mat
    this.rect(x, y, 52, 46, '#293b37');
    this.rect(x + 1, y + 1, 50, 44, '#344944');
    this.rect(x + 2, y + 2, 48, 1, '#4b635d');

    // Dual-monitor arm & base
    this.rect(x + 14, y + 19, 10, 3, '#1f2d2a');
    this.rect(x + 17, y + 16, 4, 5, '#5b706c');
    this.rect(x + 36, y + 18, 6, 3, '#1f2d2a');
    this.rect(x + 38, y + 15, 2, 4, '#5b706c');

    // Primary wide monitor (28x17)
    this.rect(x + 4, y + 2, 28, 17, '#1b272a');
    this.rect(x + 5, y + 3, 26, 14, '#0d1b20');
    // Subtle monitor top bevel
    this.rect(x + 5, y + 2, 26, 1, '#4d6166');

    // Secondary vertical side monitor (12x15)
    this.rect(x + 34, y + 3, 12, 15, '#1b272a');
    this.rect(x + 35, y + 4, 10, 12, '#102026');
    this.rect(x + 35, y + 3, 10, 1, '#4d6166');

    // Distinct screen content per developer role!
    if (style === 'techlead') {
      // Syntax-highlighted IDE (cyan/emerald/amber/purple) + green test suite on side monitor
      this.rect(x + 7, y + 5, 5, 1, '#c084fc');
      this.rect(x + 13, y + 5, 10, 1, '#38bdf8');
      this.rect(x + 9, y + 8, 14, 1, '#34d399');
      this.rect(x + 9, y + 11, 8, 1, '#fbbf24');
      this.rect(x + 18, y + 11, 8, 1, '#94a3b8');
      this.rect(x + 7, y + 14, 11, 1, '#38bdf8');
      this.rect(x + 36, y + 6, 8, 1, '#34d399');
      this.rect(x + 36, y + 9, 6, 1, '#34d399');
      this.rect(x + 36, y + 12, 7, 1, '#38bdf8');
    } else if (style === 'frontend') {
      // Figma UI wireframe cards + mobile preview on side monitor
      this.rect(x + 7, y + 5, 11, 10, '#f472b6');
      this.rect(x + 8, y + 6, 9, 3, '#fbcfe8');
      this.rect(x + 20, y + 5, 9, 4, '#fbbf24');
      this.rect(x + 20, y + 11, 9, 4, '#34d399');
      this.rect(x + 37, y + 5, 6, 10, '#1e293b');
      this.rect(x + 38, y + 6, 4, 3, '#fb7185');
      this.rect(x + 38, y + 10, 4, 3, '#38bdf8');
    } else if (style === 'backend') {
      // Live API latency chart & metrics + log stream on side monitor
      this.rect(x + 7, y + 5, 9, 1, '#34d399');
      this.rect(x + 7, y + 13, 3, 2, '#10b981');
      this.rect(x + 11, y + 11, 3, 4, '#34d399');
      this.rect(x + 15, y + 9, 3, 6, '#38bdf8');
      this.rect(x + 19, y + 12, 3, 3, '#34d399');
      this.rect(x + 23, y + 8, 3, 7, '#fbbf24');
      this.rect(x + 27, y + 10, 2, 5, '#34d399');
      this.rect(x + 36, y + 6, 7, 1, '#6ee7b7');
      this.rect(x + 36, y + 9, 8, 1, '#38bdf8');
      this.rect(x + 36, y + 12, 5, 1, '#fbbf24');
    } else {
      // QA Kanban / Bug Tracker columns + test runner console
      this.rect(x + 7, y + 5, 6, 10, '#1e353b');
      this.rect(x + 15, y + 5, 6, 10, '#1e353b');
      this.rect(x + 23, y + 5, 6, 10, '#1e353b');
      this.rect(x + 8, y + 6, 4, 3, '#f87171'); // bug!
      this.rect(x + 8, y + 10, 4, 3, '#fbbf24');
      this.rect(x + 16, y + 6, 4, 3, '#38bdf8');
      this.rect(x + 24, y + 6, 4, 3, '#34d399');
      this.rect(x + 24, y + 10, 4, 3, '#34d399');
      this.rect(x + 36, y + 6, 8, 1, '#34d399');
      this.rect(x + 36, y + 9, 6, 1, '#f87171');
      this.rect(x + 36, y + 12, 8, 1, '#fbbf24');
    }

    // Backlit mechanical keyboard with subtle underglow
    const glowColor =
      style === 'techlead'
        ? '#22d3ee'
        : style === 'frontend'
          ? '#fb7185'
          : style === 'backend'
            ? '#34d399'
            : '#fbbf24';
    this.rect(x + 5, y + 29, 25, 10, glowColor);
    this.rect(x + 6, y + 30, 23, 8, '#1e293b');
    for (let kx = 0; kx < 6; kx++) {
      this.rect(x + 8 + kx * 3, y + 32, 2, 1, '#e2e8f0');
      this.rect(x + 8 + kx * 3, y + 34, 2, 1, '#cbd5e1');
    }
    this.rect(x + 11, y + 36, 13, 1, glowColor); // glowing spacebar

    // Wireless ergonomic mouse
    this.rect(x + 34, y + 31, 6, 8, '#1e293b');
    this.rect(x + 35, y + 32, 4, 6, '#e8e2d5');
    this.rect(x + 36, y + 32, 2, 2, glowColor);

    // Cozy personal desk trinkets: coffee mug + rubber-duck debugger OR mini succulent!
    if (style === 'techlead' || style === 'backend') {
      // Steaming ceramic coffee mug
      this.rect(x + 42, y + 23, 7, 7, '#1f2937');
      this.rect(x + 43, y + 24, 5, 5, style === 'techlead' ? '#f8f5ec' : '#a7f3d0');
      this.rect(x + 44, y + 25, 3, 2, '#5c3a21');
      this.rect(x + 48, y + 25, 2, 3, '#f8f5ec');
      // Tiny yellow rubber-duck debugger!
      this.rect(x + 2, y + 22, 6, 5, '#ca8a04');
      this.rect(x + 3, y + 21, 4, 5, '#facc15');
      this.rect(x + 7, y + 23, 2, 2, '#f97316'); // beak
      this.rect(x + 5, y + 22, 1, 1, '#0f172a'); // eye
    } else {
      // Miniature desk succulent in terracotta pot
      this.rect(x + 43, y + 24, 6, 5, '#9a3412');
      this.rect(x + 44, y + 24, 4, 4, '#c26748');
      this.rect(x + 42, y + 20, 8, 4, '#22c55e');
      this.rect(x + 44, y + 19, 4, 3, '#86efac');
      // Colorful sticky notes pad
      this.rect(x + 2, y + 22, 6, 6, style === 'frontend' ? '#fde047' : '#fda4af');
      this.rect(x + 3, y + 24, 4, 1, '#78350f');
    }
  }

  desk(rect: Rect, leftStyle: SeatStyle, rightStyle: SeatStyle) {
    const { x, y, w, h } = rect;
    const p = this.p;
    // Soft contact shadow onto sage rug
    this.rect(x + 3, y + h, w - 2, 6, 'rgba(18, 30, 26, 0.30)');
    // Brushed steel desk frame & warm oak surface
    this.rect(x, y, w, h, p.ink);
    this.rect(x + 1, y + 1, w - 2, h - 4, p.trim);
    this.rect(x + 2, y + 2, w - 4, h - 9, p.wood);
    this.rect(x + 3, y + 3, w - 6, 2, '#fff5df');
    // Subtle woodgrain streaks
    for (let grain = 0; grain < 3; grain++) {
      this.rect(x + 6, y + 16 + grain * 15, w - 12, 1, 'rgba(150, 110, 62, 0.14)');
    }
    // Front edge trim + recessed steel legs
    this.rect(x + 2, y + h - 7, w - 4, 3, '#c8a26d');
    this.rect(x + 4, y + h - 4, w - 8, 1, p.accent);
    this.rect(x + 8, y + h - 3, 8, 3, p.ink);
    this.rect(x + w - 16, y + h - 3, 8, 3, p.ink);

    // Two complete dual-monitor workstation setups + center oak divider
    this.workstationSeat(x + 6, y + 6, leftStyle);
    this.workstationSeat(x + 70, y + 6, rightStyle);
    // Slim oak & brass privacy strip down the middle
    this.rect(x + 62, y + 6, 4, 48, '#a68255');
    this.rect(x + 63, y + 6, 2, 48, '#cfa977');
    this.rect(x + 63, y + 25, 2, 6, p.brassHi);
  }

  office() {
    const p = this.p;
    this.shell(true);

    // 1. Acoustic oak wall slats framing the VietProDev studio plaque
    for (let x = 184; x < 406; x += 6) {
      this.rect(x, 6, 4, 49, '#b5976f');
      this.rect(x, 6, 1, 49, '#dec69f');
      this.rect(x + 4, 6, 2, 49, '#5e4c36');
    }

    // Flanking antique brass wall sconces with warm glow halos
    this.sconce(98);
    this.sconce(409);

    // 2. VietProDev Studio Plaque (brass & oak framed; crisp resolution:3 text overlaid in CompanyScene)
    this.rect(190, 50, 210, 4, 'rgba(16, 28, 24, 0.38)');
    this.rect(190, 8, 210, 42, p.brass);
    this.rect(191, 9, 208, 40, p.brassHi);
    this.rect(193, 11, 204, 36, '#152923');
    this.rect(193, 11, 204, 15, '#1d362e');
    // Left emerald glow strip + subtle right accent + brass corner rivets
    this.rect(197, 15, 3, 28, '#6ee7b7');
    this.rect(390, 15, 3, 28, 'rgba(110, 231, 183, 0.35)');
    for (const [rx, ry] of [
      [194, 12],
      [394, 12],
      [194, 44],
      [394, 44],
    ]) {
      this.rect(rx!, ry!, 2, 2, p.brassHi);
    }

    // 3. Sprint Kanban Whiteboard (x=110..178, y=11..53)
    this.rect(112, 52, 66, 3, 'rgba(20, 32, 26, 0.28)');
    this.rect(110, 11, 68, 41, '#687b73');
    this.rect(111, 12, 66, 39, '#9fb0a7');
    this.rect(112, 13, 64, 36, '#f8f5ec');
    // Header strip (crisp 'SPRINT' text overlaid in CompanyScene)
    this.rect(112, 13, 64, 9, '#e5ece7');
    this.rect(112, 22, 64, 1, '#c3d0c8');
    // 3 Kanban column dividers (TO DO | IN PROG | DONE)
    this.rect(133, 23, 1, 25, '#d5ded8');
    this.rect(155, 23, 1, 25, '#d5ded8');
    // Tiny column indicator header bars
    this.rect(116, 24, 13, 2, '#d97706');
    this.rect(138, 24, 13, 2, '#0284c7');
    this.rect(159, 24, 13, 2, '#059669');
    // Colorful sticky notes with crisp pixel lines & checkmarks
    const notes: [number, number, string, string, boolean][] = [
      [115, 28, '#f6cf78', '#b45309', false],
      [115, 38, '#ee9e8e', '#9f1239', false],
      [137, 28, '#8ad0e8', '#0369a1', false],
      [137, 38, '#f5ba7d', '#9a3412', false],
      [158, 28, '#7fd1a8', '#065f46', true],
      [158, 38, '#a0dfb8', '#065f46', true],
    ];
    for (const [nx, ny, bg, ink, done] of notes) {
      this.rect(nx, ny, 15, 8, bg);
      this.rect(nx, ny, 15, 1, shade(bg, -0.15));
      this.rect(nx + 2, ny + 3, 8, 1, ink);
      this.rect(nx + 2, ny + 5, 6, 1, 'rgba(30, 41, 59, 0.45)');
      if (done) {
        this.rect(nx + 11, ny + 4, 1, 2, '#047857');
        this.rect(nx + 12, ny + 3, 2, 1, '#047857');
      }
    }
    // Bottom aluminum marker tray with eraser & 3 dry-erase markers
    this.rect(116, 49, 56, 3, '#7b8f87');
    this.rect(117, 49, 54, 1, '#c8d6cf');
    this.rect(121, 47, 7, 3, '#334155');
    this.rect(134, 48, 8, 2, '#ef4444');
    this.rect(144, 48, 8, 2, '#0284c7');
    this.rect(154, 48, 8, 2, '#16a34a');

    // 4. Brushed Dark-Slate Server Rack (x=34..86, y=13..90)
    this.rect(32, 88, 56, 5, 'rgba(14, 24, 22, 0.34)');
    this.rect(34, 13, 52, 76, '#142226');
    this.rect(35, 14, 50, 1, '#466168');
    this.rect(37, 16, 46, 59, '#0b1417');
    // Rack rails & mounting screw pips
    this.rect(37, 16, 2, 59, '#2b3d42');
    this.rect(81, 16, 2, 59, '#2b3d42');
    for (let i = 0; i < 5; i++) {
      const by = 18 + i * 11;
      // 2U Server Blade Chassis
      this.rect(39, by, 42, 9, '#28393f');
      this.rect(39, by, 42, 1, '#486068');
      this.rect(39, by + 8, 42, 1, '#142024');
      // Screw dots
      this.rect(38, by + 2, 1, 1, '#94a3b8');
      this.rect(81, by + 2, 1, 1, '#94a3b8');
      // LED bezel recess (live animated LEDs blink cleanly over these in CompanyScene)
      this.rect(41, by + 2, 10, 5, '#0e191d');
      this.rect(42, by + 4, 2, 2, '#34d399');
      this.rect(46, by + 4, 2, 2, i === 2 ? '#fbbf24' : '#38bdf8');
      // Vented blade cooling grilles & drive latches
      for (let slot = 0; slot < 5; slot++) {
        this.rect(53 + slot * 4, by + 2, 2, 5, '#132024');
      }
      this.rect(74, by + 2, 5, 5, '#3b5159');
      this.rect(75, by + 3, 3, 2, i % 2 === 0 ? '#6ee7b7' : '#7dd3fc');
    }
    // Status strip & lower plinth (crisp 'SERVER' label overlaid in CompanyScene)
    this.rect(37, 75, 46, 1, '#34d399');
    this.rect(35, 76, 50, 12, '#1b2c2a');
    this.rect(37, 88, 7, 2, '#0b1417');
    this.rect(76, 88, 7, 2, '#0b1417');

    // 5. Coffee & Pantry Bar (x=417..479, y=8..82)
    this.rect(418, 80, 60, 5, 'rgba(24, 18, 12, 0.30)');
    // Walnut cabinet body & paneled twin shaker doors
    this.rect(420, 38, 56, 44, '#6e5038');
    this.rect(421, 39, 54, 42, '#826146');
    // Dark espresso plaque strip for crisp 'COFFEE' label
    this.rect(423, 42, 50, 14, '#2a1e16');
    this.rect(424, 43, 48, 1, p.brass);
    this.rect(424, 54, 48, 1, p.brass);
    // Shaker doors & brushed brass pulls
    this.rect(423, 59, 23, 20, '#624630');
    this.rect(425, 61, 19, 16, '#75563c');
    this.rect(450, 59, 23, 20, '#624630');
    this.rect(452, 61, 19, 16, '#75563c');
    this.rect(431, 63, 7, 2, p.brassHi);
    this.rect(458, 63, 7, 2, p.brassHi);
    // Butcher-block oak countertop
    this.rect(417, 34, 62, 6, '#c49d68');
    this.rect(417, 34, 62, 4, p.wood);
    this.rect(418, 34, 60, 1, '#fff6e0');

    // Stainless-steel dual-group espresso machine (x=421..447, y=13..35)
    this.rect(421, 13, 26, 21, '#263438');
    this.rect(422, 14, 24, 18, '#95aba7');
    this.rect(422, 14, 24, 3, '#d6e3e0'); // cup warmer rail
    this.rect(423, 17, 22, 7, '#34464b');
    this.rect(425, 19, 4, 4, '#fef9c3'); // pressure gauge
    this.rect(431, 20, 10, 2, '#1e293b'); // brew group
    this.rect(443, 19, 2, 2, '#34d399'); // power LED
    // Recessed pour bay & white ceramic espresso cup
    this.rect(425, 24, 18, 8, '#1a272b');
    this.rect(431, 26, 6, 5, '#f8f5ec');
    this.rect(437, 27, 2, 3, '#f8f5ec');
    this.rect(432, 27, 4, 2, '#5c3a21');
    this.rect(423, 32, 22, 2, '#64748b'); // stainless drip grate
    // Stacked demitasse cups on top warmer
    this.rect(425, 10, 5, 4, '#f8f5ec');
    this.rect(432, 10, 5, 4, '#f8f5ec');

    // Warm wooden floating wall shelf above pastry bar (x=450..476, y=16..18)
    this.rect(450, 16, 26, 3, '#7c5838');
    this.rect(450, 16, 26, 1, p.wood);
    // Coffee bean canister & mint ceramic dripper on shelf
    this.rect(452, 8, 9, 8, '#451a03');
    this.rect(453, 10, 7, 3, p.brassHi);
    this.rect(464, 10, 6, 6, '#5ea88d');
    this.rect(465, 9, 4, 2, '#a7f3d0');
    this.rect(471, 11, 4, 5, '#f8f5ec');

    // Glass pastry cloche with golden croissant on wooden platter (x=452..474, y=22..34)
    this.rect(452, 32, 22, 3, '#8b5e38');
    this.rect(454, 23, 18, 9, 'rgba(224, 242, 254, 0.36)');
    this.rect(454, 23, 1, 9, '#93c5fd');
    this.rect(471, 23, 1, 9, '#93c5fd');
    this.rect(455, 22, 16, 1, '#bae6fd');
    this.rect(456, 23, 14, 1, '#f0f9ff');
    this.rect(462, 20, 2, 2, '#e0f2fe'); // glass knob
    // Golden butter croissant inside cloche
    this.rect(457, 28, 12, 4, '#b45309');
    this.rect(458, 27, 10, 4, '#f59e0b');
    this.rect(460, 27, 5, 2, '#fde68a');
    this.rect(456, 24, 2, 5, 'rgba(255, 255, 255, 0.60)'); // glass specular glint

    // 6. Sage Carpet Rugs under both Workstation Islands
    this.rug(84, 120, 152, 120, '#789275');
    this.rug(276, 120, 152, 120, '#789275');

    // 7. Dual Workstation Islands (aligned 1:1 with COMPANY_DESKS)
    if (COMPANY_DESKS[0]) this.desk(COMPANY_DESKS[0], 'techlead', 'frontend');
    if (COMPANY_DESKS[1]) this.desk(COMPANY_DESKS[1], 'backend', 'qa');

    // 8. Center Aisle Focal Point: Trạm Trực Chiến SEV-1 Mini-Console + Brass-Rimmed </> Floor Pad
    // Sleek on-call terminal podium tucked right against north skirting (walkable center aisle remains 100% open!)
    this.rect(239, 65, 34, 22, 'rgba(18, 28, 25, 0.24)');
    this.rect(240, 63, 32, 21, p.ink);
    this.rect(241, 64, 30, 18, '#2b433c');
    this.rect(242, 65, 28, 2, p.brass);
    // Open glowing SEV-1 laptop screen & deck
    this.rect(245, 68, 22, 12, '#0c1b22');
    this.rect(246, 69, 20, 10, '#0f252e');
    this.rect(248, 71, 6, 1, '#22d3ee');
    this.rect(256, 71, 8, 1, '#f43f5e'); // SEV-1 alert badge
    this.rect(248, 74, 14, 1, '#34d399');
    this.rect(248, 77, 10, 1, '#fbbf24');
    this.rect(244, 80, 24, 3, '#cbd5e1'); // laptop base lip

    // Recessed dark-emerald & antique-brass </> tech medallion flush in floor (x=236..276, y=88..110)
    this.rect(236, 88, 40, 22, p.brass);
    this.rect(237, 89, 38, 20, '#243a33');
    this.rect(239, 91, 34, 16, '#1b2e28');
    // Subtle cyan circuit traces on floor medallion
    this.rect(240, 98, 5, 1, '#38bdf8');
    this.rect(267, 98, 5, 1, '#38bdf8');
    this.rect(245, 97, 2, 3, '#6ee7b7');
    this.rect(265, 97, 2, 3, '#6ee7b7');

    // Center aisle brass-and-oak inlaid walkway divider strip
    this.rect(244, 115, 24, 2, p.brass);
    this.rect(254, 121, 4, 126, '#ddc49f');
    this.rect(255, 121, 2, 126, '#c8aa80');
    for (let dy = 128; dy <= 240; dy += 16) {
      this.rect(255, dy, 2, 4, p.brass);
    }

    // 9. Braided Welcome Runner Rug (x=172..340, y=254..304; crisp resolution:3 text overlaid in CompanyScene)
    // Woven side fringes
    for (let fy = 258; fy < 300; fy += 4) {
      this.rect(169, fy, 3, 2, '#e8dcc0');
      this.rect(340, fy, 3, 2, '#e8dcc0');
    }
    this.rug(172, 254, 168, 50, '#334b42', true);
    this.rect(182, 263, 148, 32, '#273c35');

    return this.canvas;
  }
}

export function paintOfficeInterior(): HTMLCanvasElement {
  return new RoomPainter(OFFICE, COMPANY_COLS * TILE, COMPANY_ROWS * TILE).office();
}
