import { COMPANY_COLS, COMPANY_DESKS, COMPANY_ROWS, TILE, type Rect } from '@cozy/game-data';
import { shade } from './pixel';

/** 2× HD rasterization factor: 1024×704 texture displayed at 512×352 world coords. */
export const OFFICE_ART_SCALE = 2;

type SeatStyle = 'techlead' | 'frontend' | 'backend' | 'qa';
type ColorStop = readonly [number, string];

const PALETTE = {
  outerShell: '#14241f',
  wallTop: '#f6f1e7',
  wallBot: '#ece4d4',
  wallWarm: '#e3d9c5',
  wainscot: '#e6decb',
  wainscotDark: '#cfc4ad',
  walnutLight: '#976c46',
  walnutMid: '#775336',
  walnutDark: '#563a24',
  oakLight: '#f3ddb7',
  oakMid: '#e4c593',
  oakDark: '#c79f68',
  oakEdge: '#a97f4c',
  forestDark: '#132721',
  forestMid: '#1e3c32',
  forestSoft: '#2b5044',
  sageLight: '#d8e3d2',
  sageMid: '#b5c7b0',
  brassDark: '#9e7430',
  brass: '#d4a957',
  brassHi: '#f5df9c',
  steelDark: '#192427',
  steelMid: '#2d3f44',
  steelHi: '#5a7279',
  emerald: '#34d399',
  mint: '#6ee7b7',
  cyan: '#38bdf8',
  amber: '#fbbf24',
  coral: '#fb7185',
} as const;

/**
 * Static, cached 2× HD architectural canvas art for the VietProDev Flagship Tech Studio.
 * Painted once on scene load with smooth Canvas 2D geometry, gradients, and soft shadows.
 */
class StudioPainter {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;

  constructor(worldWidth: number, worldHeight: number) {
    this.w = worldWidth;
    this.h = worldHeight;
    this.canvas.width = worldWidth * OFFICE_ART_SCALE;
    this.canvas.height = worldHeight * OFFICE_ART_SCALE;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.scale(OFFICE_ART_SCALE, OFFICE_ART_SCALE);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
  }

  private linGrad(x0: number, y0: number, x1: number, y1: number, stops: readonly ColorStop[]) {
    const g = this.ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    return g;
  }

  private radGrad(cx: number, cy: number, r0: number, r1: number, stops: readonly ColorStop[]) {
    const g = this.ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    return g;
  }

  private rrPath(x: number, y: number, w: number, h: number, r: number) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }

  private fillRR(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
    this.rrPath(x, y, w, h, r);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }

  private strokeRR(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    stroke: string | CanvasGradient,
    lineWidth = 1,
  ) {
    this.rrPath(x, y, w, h, r);
    this.ctx.strokeStyle = stroke;
    this.ctx.lineWidth = lineWidth;
    this.ctx.stroke();
  }

  private softShadow(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    blur: number,
    offsetY: number,
    color = 'rgba(20, 28, 24, 0.24)',
    offsetX = 0,
  ) {
    const c = this.ctx;
    c.save();
    c.shadowColor = color;
    c.shadowBlur = blur;
    c.shadowOffsetX = offsetX;
    c.shadowOffsetY = offsetY;
    this.fillRR(x, y, w, h, r, color);
    c.restore();
  }

  private drawEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotation: number,
    fill: string | CanvasGradient,
    stroke?: string,
    lineWidth = 0.75,
  ) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), rotation, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lineWidth;
      c.stroke();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SUNLIT NORDIC HONEY-OAK CHEVRON PARQUET FLOOR
  // ───────────────────────────────────────────────────────────────────────────
  private paintFloor() {
    const c = this.ctx;
    const { w, h } = this;

    // Outer architectural framing background
    c.fillStyle = PALETTE.outerShell;
    c.fillRect(0, 0, w, h);

    c.save();
    // Clip strictly to the interior floor + south doorway threshold
    c.beginPath();
    c.rect(32, 64, w - 64, h - 96);
    c.rect(192, 320, 128, 32);
    c.clip();

    // Luminous honey-oak undercoat
    c.fillStyle = '#ddc298';
    c.fillRect(32, 64, w - 64, h - 64);

    // French Chevron / Herringbone Parquet across 14 vertical bays (32px wide each)
    const plankTones = ['#e3cba3', '#dec398', '#e6cfab', '#dabf93', '#e0c69d', '#dbc095'];
    const bayW = 32;
    const slatH = 12;
    const skew = 11;

    for (let bay = 0; bay < 14; bay++) {
      const bx = 32 + bay * bayW;
      const rightUp = bay % 2 === 1;
      for (let row = -2; row < 28; row++) {
        const y0 = 64 + row * slatH;
        const yL = rightUp ? y0 + skew : y0;
        const yR = rightUp ? y0 : y0 + skew;
        const tone = plankTones[(bay * 5 + (row + 10) * 3) % plankTones.length]!;

        c.beginPath();
        c.moveTo(bx, yL);
        c.lineTo(bx + bayW, yR);
        c.lineTo(bx + bayW, yR + slatH);
        c.lineTo(bx, yL + slatH);
        c.closePath();

        // Warm directional plank gradient for natural satin sheen
        c.fillStyle = this.linGrad(bx, yL, bx + bayW, yR + slatH, [
          [0, shade(tone, 0.032)],
          [0.55, tone],
          [1, shade(tone, -0.032)],
        ]);
        c.fill();

        // Whisper-soft top bevel catchlight
        c.beginPath();
        c.moveTo(bx + 0.5, yL + 0.65);
        c.lineTo(bx + bayW - 0.5, yR + 0.65);
        c.strokeStyle = 'rgba(255, 250, 238, 0.22)';
        c.lineWidth = 0.55;
        c.stroke();

        // Subtle curved woodgrain filament along slat
        const grainShift = ((bay * 7 + (row + 8) * 11) % 5) + 3.5;
        c.beginPath();
        c.moveTo(bx + 3, yL + grainShift);
        c.quadraticCurveTo(
          bx + bayW * 0.5,
          (yL + yR) * 0.5 + grainShift + (rightUp ? -0.9 : 0.9),
          bx + bayW - 3,
          yR + grainShift,
        );
        c.strokeStyle = 'rgba(135, 96, 54, 0.07)';
        c.lineWidth = 0.5;
        c.stroke();

        // Refined tongue-and-groove plank groove
        c.beginPath();
        c.moveTo(bx, yL);
        c.lineTo(bx + bayW, yR);
        c.strokeStyle = 'rgba(136, 98, 58, 0.14)';
        c.lineWidth = 0.5;
        c.stroke();
      }

      // Vertical chevron bay spine seam
      if (bay > 0) {
        c.beginPath();
        c.moveTo(bx, 64);
        c.lineTo(bx, h);
        c.strokeStyle = 'rgba(128, 91, 54, 0.13)';
        c.lineWidth = 0.55;
        c.stroke();
      }
    }

    // Gentle sunlit studio center glow across the oak floor
    c.fillStyle = this.radGrad(256, 178, 20, 240, [
      [0, 'rgba(255, 246, 224, 0.16)'],
      [0.65, 'rgba(255, 238, 204, 0.05)'],
      [1, 'rgba(92, 66, 38, 0.08)'],
    ]);
    c.fillRect(32, 64, w - 64, h - 64);

    // Feathered architectural perimeter ambient occlusion shadows
    c.fillStyle = this.linGrad(0, 64, 0, 82, [
      [0, 'rgba(24, 30, 26, 0.26)'],
      [0.35, 'rgba(32, 34, 28, 0.11)'],
      [1, 'rgba(32, 34, 28, 0)'],
    ]);
    c.fillRect(32, 64, w - 64, 18);

    c.fillStyle = this.linGrad(32, 0, 48, 0, [
      [0, 'rgba(26, 32, 28, 0.20)'],
      [1, 'rgba(26, 32, 28, 0)'],
    ]);
    c.fillRect(32, 64, 16, h - 96);

    c.fillStyle = this.linGrad(w - 32, 0, w - 48, 0, [
      [0, 'rgba(26, 32, 28, 0.20)'],
      [1, 'rgba(26, 32, 28, 0)'],
    ]);
    c.fillRect(w - 48, 64, 16, h - 96);

    c.fillStyle = this.linGrad(0, 320, 0, 306, [
      [0, 'rgba(22, 30, 26, 0.22)'],
      [1, 'rgba(22, 30, 26, 0)'],
    ]);
    c.fillRect(32, 306, 160, 14);
    c.fillRect(320, 306, w - 352, 14);

    c.restore();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. ARCHITECTURAL WALLS, WALNUT SLATS, SCONCES & LOFT WINDOWS
  // ───────────────────────────────────────────────────────────────────────────
  private paintBackWall() {
    const c = this.ctx;
    const { w } = this;

    // Upper ceiling cornice trim
    c.fillStyle = this.linGrad(0, 0, 0, 5, [
      [0, '#182c26'],
      [1, '#264138'],
    ]);
    c.fillRect(4, 0, w - 8, 5);
    c.fillStyle = 'rgba(245, 223, 156, 0.32)';
    c.fillRect(6, 4.2, w - 12, 0.8);

    // Warm airy alabaster-cream architectural limewash plaster
    c.fillStyle = this.linGrad(0, 5, 0, 56, [
      [0, PALETTE.wallTop],
      [0.6, '#f1eadc'],
      [1, PALETTE.wallBot],
    ]);
    c.fillRect(6, 5, w - 12, 51);

    // Subtle soft shadow under ceiling cornice
    c.fillStyle = this.linGrad(0, 5, 0, 11, [
      [0, 'rgba(54, 46, 34, 0.14)'],
      [1, 'rgba(54, 46, 34, 0)'],
    ]);
    c.fillRect(6, 5, w - 12, 6);

    // Refined minimalist architectural wainscoting on left & right plaster bays
    const paintWainscotBay = (sx: number, sw: number) => {
      c.fillStyle = PALETTE.wainscot;
      c.fillRect(sx, 42, sw, 14);
      // Chair rail molding
      c.fillStyle = '#fcf8f0';
      c.fillRect(sx, 41.5, sw, 1.2);
      c.fillStyle = 'rgba(130, 114, 92, 0.28)';
      c.fillRect(sx, 42.7, sw, 0.8);
      // Subtle shaker inset panels
      const panelW = 24;
      for (let px = sx + 5; px + panelW <= sx + sw - 4; px += panelW + 6) {
        this.fillRR(px, 45, panelW, 8.5, 1.2, '#dfd6c2');
        this.fillRR(px + 0.8, 45.8, panelW - 1.6, 7.1, 0.9, '#ede6d7');
        c.fillStyle = 'rgba(255, 252, 245, 0.7)';
        c.fillRect(px + 1.2, 46, panelW - 2.4, 0.7);
      }
    };
    paintWainscotBay(8, 177);
    paintWainscotBay(405, 99);

    // Flagship Roasted-Walnut Acoustic Slat Feature Wall symmetrically framing VietProDev sign (x=185..405)
    c.fillStyle = '#201915';
    c.fillRect(185, 5, 220, 51);
    for (let sx = 186.5; sx < 404; sx += 5.2) {
      const slatW = 3.4;
      c.fillStyle = this.linGrad(sx, 5, sx + slatW, 5, [
        [0, '#b2855b'],
        [0.28, PALETTE.walnutLight],
        [0.72, PALETTE.walnutMid],
        [1, PALETTE.walnutDark],
      ]);
      c.fillRect(sx, 5, slatW, 51);
      // Subtle woodgrain vertical tone variation
      c.fillStyle = 'rgba(255, 236, 206, 0.08)';
      c.fillRect(sx + 0.5, 5, 0.7, 51);
    }
    // Soft ambient top & bottom acoustic wall depth shadow
    c.fillStyle = this.linGrad(0, 5, 0, 13, [
      [0, 'rgba(16, 12, 9, 0.35)'],
      [1, 'rgba(16, 12, 9, 0)'],
    ]);
    c.fillRect(185, 5, 220, 8);
    // Crisp dark walnut frame stiles bounding the slat feature wall
    c.fillStyle = PALETTE.walnutDark;
    c.fillRect(184, 5, 1.5, 51);
    c.fillRect(404.5, 5, 1.5, 51);

    // Deep forest-emerald architectural baseboard with satin brushed-brass inlay
    c.fillStyle = this.linGrad(0, 56, 0, 64, [
      [0, '#234439'],
      [0.5, PALETTE.forestMid],
      [1, PALETTE.forestDark],
    ]);
    c.fillRect(6, 56, w - 12, 8);
    // Brushed satin brass top accent bar
    c.fillStyle = this.linGrad(6, 56, w - 6, 56, [
      [0, PALETTE.brassDark],
      [0.22, PALETTE.brassHi],
      [0.5, PALETTE.brass],
      [0.78, PALETTE.brassHi],
      [1, PALETTE.brassDark],
    ]);
    c.fillRect(6, 56, w - 12, 1.3);
    c.fillStyle = 'rgba(216, 227, 210, 0.28)';
    c.fillRect(6, 58, w - 12, 0.8);
  }

  private paintSconce(x: number) {
    const c = this.ctx;
    // Silky radial warm-amber studio wall wash halo
    c.fillStyle = this.radGrad(x, 22, 2, 26, [
      [0, 'rgba(255, 236, 178, 0.40)'],
      [0.42, 'rgba(255, 222, 144, 0.18)'],
      [0.75, 'rgba(255, 212, 128, 0.06)'],
      [1, 'rgba(255, 212, 128, 0)'],
    ]);
    c.beginPath();
    c.arc(x, 22, 26, 0, Math.PI * 2);
    c.fill();

    // Soft sconce shadow on wall
    this.drawEllipse(x, 34.5, 4.2, 2.2, 0, 'rgba(38, 32, 24, 0.22)');

    // Brushed satin-brass wall medallion backplate
    this.drawEllipse(
      x,
      33.5,
      3.8,
      3.2,
      0,
      this.linGrad(x - 4, 30, x + 4, 37, [
        [0, PALETTE.brassHi],
        [0.55, PALETTE.brass],
        [1, PALETTE.brassDark],
      ]),
      'rgba(92, 66, 24, 0.5)',
      0.5,
    );

    // Slender brass stem & shade collar
    c.fillStyle = this.linGrad(x - 1, 21, x + 1, 21, [
      [0, PALETTE.brassHi],
      [0.6, PALETTE.brass],
      [1, PALETTE.brassDark],
    ]);
    c.fillRect(x - 0.9, 23.5, 1.8, 10);
    this.fillRR(x - 3.2, 23, 6.4, 2, 0.8, PALETTE.brass);

    // Luminous frosted opal-glass globe
    this.drawEllipse(
      x,
      18.5,
      5.2,
      5.0,
      0,
      this.radGrad(x - 1.2, 17.2, 0.6, 5.5, [
        [0, '#fffff8'],
        [0.45, '#fff3c4'],
        [0.82, '#f2ca78'],
        [1, '#d39f49'],
      ]),
      'rgba(186, 138, 58, 0.45)',
      0.5,
    );
    // Tiny glossy glass specular dot
    this.drawEllipse(x - 1.7, 16.5, 1.2, 0.8, -0.5, 'rgba(255, 255, 255, 0.82)');
  }

  private paintSideWallsAndWindows() {
    const c = this.ctx;
    const { w } = this;

    for (const side of ['left', 'right'] as const) {
      const isLeft = side === 'left';
      const x = isLeft ? 0 : w - 32;

      // Outer structural border + warm cream-stone plaster column
      c.fillStyle = PALETTE.outerShell;
      c.fillRect(x, 64, 32, 256);

      c.fillStyle = this.linGrad(x, 64, x + 32, 64, [
        [0, isLeft ? '#dfd5c3' : '#eae2d2'],
        [0.5, '#e8dfd0'],
        [1, isLeft ? '#ece4d4' : '#ddd3c0'],
      ]);
      c.fillRect(x + 2, 64, 28, 256);

      // Matte-charcoal loft pilasters framing inner & outer edges
      const innerX = isLeft ? 27 : w - 32;
      const outerX = isLeft ? 1 : w - 4;
      c.fillStyle = this.linGrad(innerX, 64, innerX + 5, 64, [
        [0, '#1e3930'],
        [0.5, '#294b40'],
        [1, '#142620'],
      ]);
      c.fillRect(innerX, 64, 5, 256);
      c.fillStyle = 'rgba(245, 223, 156, 0.25)';
      c.fillRect(isLeft ? 27.5 : w - 28.2, 64, 0.7, 256);

      c.fillStyle = '#203830';
      c.fillRect(outerX, 64, 3, 256);

      // Subtle architectural stone paneling below the loft windows
      for (let py = 180; py < 312; py += 34) {
        const px = isLeft ? 6 : w - 25;
        this.fillRR(px, py, 19, 28, 2, '#d8ceba');
        this.fillRR(px + 1, py + 1, 17, 26, 1.5, '#eae2d2');
        c.fillStyle = 'rgba(255, 252, 245, 0.65)';
        c.fillRect(px + 2, py + 1.5, 15, 0.8);
      }

      // Tall Matte-Black Steel-Framed Industrial-Loft Window (x=5..27 or 485..507, y=90..172)
      const wx = isLeft ? 5 : w - 27;
      const wy = 90;
      const ww = 22;
      const wh = 82;

      // Recessed architectural window jamb shadow
      this.softShadow(wx, wy, ww, wh, 2.5, 3, 1.5, 'rgba(18, 28, 24, 0.24)');
      this.fillRR(wx, wy, ww, wh, 2.5, '#192421');
      this.strokeRR(wx + 0.5, wy + 0.5, ww - 1, wh - 1, 2.2, '#3d514b', 0.7);

      // Exterior sunlit Biên Hòa sky, clouds & lush tropical treetops
      const gx = wx + 2;
      const gy = wy + 2;
      const gw = ww - 4;
      const gh = wh - 6;

      c.save();
      this.rrPath(gx, gy, gw, gh, 1.2);
      c.clip();

      // Radiant azure morning sky gradient
      c.fillStyle = this.linGrad(gx, gy, gx, gy + gh, [
        [0, '#72c2ef'],
        [0.45, '#b2e1fa'],
        [0.82, '#e2f4ec'],
        [1, '#f3f9eb'],
      ]);
      c.fillRect(gx, gy, gw, gh);

      // Fluffy sunlit cumulus clouds
      this.drawEllipse(gx + 5, gy + 16, 6.5, 3.2, 0, 'rgba(255, 254, 248, 0.85)');
      this.drawEllipse(gx + 10, gy + 14.5, 5.2, 3.4, 0, 'rgba(255, 255, 255, 0.92)');
      this.drawEllipse(gx + 14.5, gy + 17, 4.8, 2.5, 0, 'rgba(255, 254, 248, 0.80)');
      this.drawEllipse(gx + 12, gy + 32, 6, 2.4, 0, 'rgba(255, 254, 248, 0.65)');
      this.drawEllipse(gx + 6, gy + 33, 4.5, 2.1, 0, 'rgba(255, 254, 248, 0.55)');

      // Distant soft Biên Hòa treeline silhouette
      this.drawEllipse(gx + 4, gy + 57, 7, 7, 0, '#7ea87f');
      this.drawEllipse(gx + 13, gy + 55, 8, 8.5, 0, '#6c9970');

      // Lush foreground layered tropical foliage canopy
      this.drawEllipse(gx + 3, gy + 64, 7.5, 8.5, 0, '#44764c');
      this.drawEllipse(gx + 14, gy + 63, 8, 9, 0, '#3a6b44');
      this.drawEllipse(gx + 9, gy + 67, 9, 8, 0, '#548c57');
      // Sunlit canopy crown highlights
      this.drawEllipse(gx + 5, gy + 59.5, 4.2, 3.2, -0.3, '#88bc74');
      this.drawEllipse(gx + 13.5, gy + 59, 4.5, 3.0, 0.25, '#99c97e');
      this.drawEllipse(gx + 9.5, gy + 64, 4.5, 2.8, 0, '#77af6a');

      // Angled glass specular reflection bands
      c.fillStyle = 'rgba(255, 255, 255, 0.26)';
      c.beginPath();
      c.moveTo(gx - 2, gy + 24);
      c.lineTo(gx + gw + 2, gy + 6);
      c.lineTo(gx + gw + 2, gy + 14);
      c.lineTo(gx - 2, gy + 32);
      c.closePath();
      c.fill();

      c.fillStyle = 'rgba(255, 255, 255, 0.14)';
      c.beginPath();
      c.moveTo(gx - 2, gy + 44);
      c.lineTo(gx + gw + 2, gy + 26);
      c.lineTo(gx + gw + 2, gy + 30);
      c.lineTo(gx - 2, gy + 48);
      c.closePath();
      c.fill();

      // Slim industrial matte-black steel muntin grid
      c.fillStyle = '#1b2724';
      c.fillRect(gx + gw / 2 - 0.65, gy, 1.3, gh);
      c.fillRect(gx, gy + 24, gw, 1.4);
      c.fillRect(gx, gy + 50, gw, 1.4);
      c.restore();

      // Solid honey-oak window sill casting soft shadow below
      this.softShadow(wx - 1.5, wy + wh - 4, ww + 3, 5.5, 1.5, 2.5, 2, 'rgba(26, 24, 20, 0.26)');
      this.fillRR(
        wx - 1.5,
        wy + wh - 4.5,
        ww + 3,
        5.5,
        1.5,
        this.linGrad(wx, wy + wh - 4.5, wx, wy + wh + 1, [
          [0, '#f4dfb9'],
          [0.45, PALETTE.oakMid],
          [1, '#9d7442'],
        ]),
      );
      c.fillStyle = 'rgba(255, 250, 238, 0.72)';
      c.fillRect(wx - 0.5, wy + wh - 4.1, ww + 1, 0.8);

      // Bespoke 2× HD windowsill miniature props
      if (isLeft) {
        // Tiny stacked architectural books
        this.fillRR(wx + 1.5, wy + wh - 7.4, 9.5, 3, 0.8, '#255685');
        c.fillStyle = '#f8f4ea';
        c.fillRect(wx + 2.5, wy + wh - 6.4, 7.5, 1.1);
        this.fillRR(wx + 2.5, wy + wh - 9.8, 7.8, 2.5, 0.7, '#d96b52');
        c.fillStyle = '#fff5eb';
        c.fillRect(wx + 3.4, wy + wh - 9.0, 6.0, 0.9);
        // Cute miniature ceramic succulent pot
        this.fillRR(wx + 13.5, wy + wh - 8.8, 6.2, 4.4, 1.2, '#c86f4c');
        this.fillRR(wx + 13, wy + wh - 9.4, 7.2, 1.3, 0.6, '#dc8662');
        this.drawEllipse(wx + 15.2, wy + wh - 10.6, 2.1, 1.4, -0.5, '#3b8c57');
        this.drawEllipse(wx + 18.0, wy + wh - 10.5, 2.1, 1.4, 0.5, '#2f7a4a');
        this.drawEllipse(wx + 16.6, wy + wh - 11.4, 1.9, 1.6, 0, '#6ed187');
      } else {
        // Gleaming miniature golden Hackathon Trophy Cup on walnut plinth
        this.fillRR(wx + 2.2, wy + wh - 6.4, 7.2, 2.1, 0.6, '#5c3c22');
        c.fillStyle = PALETTE.brass;
        c.fillRect(wx + 5.1, wy + wh - 8.6, 1.5, 2.3);
        // Goblet cup & handles
        c.strokeStyle = PALETTE.brass;
        c.lineWidth = 0.8;
        c.beginPath();
        c.arc(wx + 3.2, wy + wh - 10.5, 1.4, Math.PI * 0.5, Math.PI * 1.5);
        c.stroke();
        c.beginPath();
        c.arc(wx + 8.5, wy + wh - 10.5, 1.4, -Math.PI * 0.5, Math.PI * 0.5);
        c.stroke();
        this.fillRR(
          wx + 3.2,
          wy + wh - 12.6,
          5.3,
          4.4,
          1.4,
          this.linGrad(wx + 3, wy + wh - 12.6, wx + 8.5, wy + wh - 12.6, [
            [0, PALETTE.brassHi],
            [0.5, PALETTE.brass],
            [1, PALETTE.brassDark],
          ]),
        );
        // Tiny speckled ivory espresso cup & saucer
        this.drawEllipse(wx + 16.4, wy + wh - 4.8, 3.8, 1.0, 0, '#dfd6c4');
        this.fillRR(wx + 13.8, wy + wh - 9.2, 5.2, 4.4, 1.3, '#f7f2e7');
        c.strokeStyle = '#efe8d9';
        c.lineWidth = 0.9;
        c.beginPath();
        c.arc(wx + 19.1, wy + wh - 7.1, 1.2, -Math.PI * 0.5, Math.PI * 0.5);
        c.stroke();
        this.drawEllipse(wx + 16.4, wy + wh - 8.8, 2.0, 0.7, 0, '#6a4428');
      }
    }
  }

  private paintSunlightBeams() {
    const c = this.ctx;
    c.save();
    // Clip cleanly inside the room floor so sunbeams never bleed over walls
    c.beginPath();
    c.rect(32, 64, this.w - 64, this.h - 96);
    c.clip();

    // Left loft window golden-hour sunbeams split softly into 3 architectural panes
    const leftPanes: [number, number, number][] = [
      [92, 22, 0.27],
      [118, 23, 0.25],
      [145, 21, 0.21],
    ];
    for (const [py, ph, alpha] of leftPanes) {
      const grad = this.linGrad(32, py, 168, py + 66, [
        [0, `rgba(255, 246, 206, ${alpha})`],
        [0.45, `rgba(255, 240, 190, ${alpha * 0.56})`],
        [1, 'rgba(255, 238, 184, 0)'],
      ]);
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(32, py);
      c.lineTo(172, py + 52);
      c.lineTo(164, py + ph + 58);
      c.lineTo(32, py + ph);
      c.closePath();
      c.fill();
    }

    // Right loft window gentle warm bounce shafts
    const rightPanes: [number, number, number][] = [
      [94, 22, 0.19],
      [121, 22, 0.17],
      [147, 20, 0.14],
    ];
    for (const [py, ph, alpha] of rightPanes) {
      const grad = this.linGrad(480, py, 356, py + 58, [
        [0, `rgba(255, 247, 212, ${alpha})`],
        [0.48, `rgba(255, 240, 194, ${alpha * 0.48})`],
        [1, 'rgba(255, 238, 190, 0)'],
      ]);
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(480, py);
      c.lineTo(352, py + 48);
      c.lineTo(358, py + ph + 54);
      c.lineTo(480, py + ph);
      c.closePath();
      c.fill();
    }

    c.restore();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3. ORGANIC HAND-SHADED BOTANICAL STUDIO PLANTS (ZERO BLOCKY RECTANGLES!)
  // ───────────────────────────────────────────────────────────────────────────
  private paintMonsteraLeaf(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    angle: number,
    baseHex: string,
    hiHex: string,
  ) {
    const c = this.ctx;
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);

    // Organic heart-oval Monstera blade silhouette
    c.beginPath();
    c.moveTo(0, ry);
    c.bezierCurveTo(-rx * 1.15, ry * 0.55, -rx * 1.05, -ry * 0.65, 0, -ry);
    c.bezierCurveTo(rx * 1.05, -ry * 0.65, rx * 1.15, ry * 0.55, 0, ry);
    c.closePath();

    c.fillStyle = this.linGrad(-rx, -ry, rx, ry, [
      [0, hiHex],
      [0.48, baseHex],
      [1, shade(baseHex, -0.26)],
    ]);
    c.fill();

    // Subtle sunlit edge highlight
    c.strokeStyle = 'rgba(186, 232, 168, 0.35)';
    c.lineWidth = 0.45;
    c.stroke();

    // Delicate pale-sage central midrib & lateral veins
    c.beginPath();
    c.moveTo(0, ry * 0.82);
    c.quadraticCurveTo(0.4, 0, 0, -ry * 0.78);
    c.strokeStyle = 'rgba(196, 238, 178, 0.62)';
    c.lineWidth = 0.6;
    c.stroke();

    // Characteristic Monstera fenestration slits
    c.strokeStyle = shade(baseHex, -0.35);
    c.lineWidth = 0.75;
    for (const side of [-1, 1]) {
      for (const fy of [-0.28, 0.16]) {
        c.beginPath();
        c.moveTo(side * rx * 0.92, fy * ry);
        c.lineTo(side * rx * 0.36, (fy + 0.14) * ry);
        c.stroke();
      }
    }

    c.restore();
  }

  private paintMonsteraPlant(x: number, y: number, potLight: string, potMid: string) {
    const c = this.ctx;
    // Soft organic shadow beneath ceramic planter
    this.drawEllipse(x + 13, y + 36.5, 9.5, 3.2, 0, 'rgba(18, 28, 22, 0.25)');

    // Minimalist walnut mid-century plant stand legs
    c.strokeStyle = PALETTE.walnutMid;
    c.lineWidth = 1.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + 7.5, y + 31);
    c.lineTo(x + 6.5, y + 36.2);
    c.moveTo(x + 18.5, y + 31);
    c.lineTo(x + 19.5, y + 36.2);
    c.stroke();

    // Sculpted tapered speckled terrazzo ceramic cylinder pot
    c.beginPath();
    c.moveTo(x + 5.5, y + 20.5);
    c.lineTo(x + 20.5, y + 20.5);
    c.lineTo(x + 19, y + 34);
    c.quadraticCurveTo(x + 13, y + 35.8, x + 7, y + 34);
    c.closePath();
    c.fillStyle = this.linGrad(x + 5.5, y + 20, x + 20.5, y + 20, [
      [0, potLight],
      [0.38, potMid],
      [1, shade(potMid, -0.22)],
    ]);
    c.fill();
    c.strokeStyle = 'rgba(84, 74, 60, 0.26)';
    c.lineWidth = 0.55;
    c.stroke();

    // Tiny speckled terrazzo mineral chips
    const specks: [number, number, string][] = [
      [8.5, 25, '#8c7d68'],
      [14.5, 24, '#c48363'],
      [11, 29, '#6a7d6c'],
      [16.5, 30.5, '#8c7d68'],
      [9.2, 31.5, '#c48363'],
    ];
    for (const [sx, sy, col] of specks) {
      this.drawEllipse(x + sx, y + sy, 0.75, 0.55, 0.4, col);
    }

    // Pot top rim & rich dark soil oval
    this.drawEllipse(x + 13, y + 20.6, 7.6, 2.2, 0, potLight, 'rgba(92, 82, 68, 0.35)', 0.5);
    this.drawEllipse(x + 13, y + 20.7, 6.2, 1.5, 0, '#3d2c20');

    // Graceful arching stems
    c.strokeStyle = '#2b583a';
    c.lineWidth = 1.15;
    const stems: [number, number, number, number][] = [
      [12, 20, 6.5, 12],
      [13, 20, 13, 7],
      [14, 20, 19.5, 11.5],
      [12.5, 20, 8.5, 17.5],
      [14, 20, 18.5, 17.8],
    ];
    for (const [x0, y0, x1, y1] of stems) {
      c.beginPath();
      c.moveTo(x + x0, y + y0);
      c.quadraticCurveTo(x + (x0 + x1) * 0.5, y + Math.min(y0, y1) - 1, x + x1, y + y1);
      c.stroke();
    }

    // Layered organic Monstera leaves (back-to-front depth)
    this.paintMonsteraLeaf(x + 6.5, y + 11.5, 5.2, 6.4, -0.68, '#295e3f', '#4e9162');
    this.paintMonsteraLeaf(x + 19.5, y + 11, 5.4, 6.6, 0.65, '#2b6644', '#5ca06a');
    this.paintMonsteraLeaf(x + 13, y + 6.5, 5.3, 6.6, 0.05, '#3b7e51', '#7ab87b');
    this.paintMonsteraLeaf(x + 8.2, y + 16.5, 4.6, 5.2, -1.05, '#255639', '#4f8e61');
    this.paintMonsteraLeaf(x + 18.2, y + 16.8, 4.8, 5.4, 0.95, '#34744a', '#6eb074');
  }

  private paintSnakePlant(x: number, y: number) {
    const c = this.ctx;
    this.drawEllipse(x + 11, y + 31.5, 8.2, 2.7, 0, 'rgba(20, 28, 22, 0.25)');

    // Sculpted warm ribbed terracotta pot
    c.beginPath();
    c.moveTo(x + 4.5, y + 18);
    c.lineTo(x + 17.5, y + 18);
    c.lineTo(x + 16, y + 30.2);
    c.quadraticCurveTo(x + 11, y + 32, x + 6, y + 30.2);
    c.closePath();
    c.fillStyle = this.linGrad(x + 4.5, y + 18, x + 17.5, y + 18, [
      [0, '#db8560'],
      [0.42, '#c56a46'],
      [1, '#93472c'],
    ]);
    c.fill();
    // Subtle vertical ceramic ribbing
    c.strokeStyle = 'rgba(255, 222, 198, 0.22)';
    c.lineWidth = 0.55;
    for (const rx of [7.5, 10.5, 13.5]) {
      c.beginPath();
      c.moveTo(x + rx, y + 19.5);
      c.lineTo(x + rx + (rx < 11 ? 0.4 : -0.4), y + 29.8);
      c.stroke();
    }
    // Rim collar + soil
    this.fillRR(x + 3.6, y + 16.5, 14.8, 2.8, 1.1, '#d37b56');
    this.drawEllipse(x + 11, y + 17.2, 6.2, 1.4, 0, '#402c1e');

    // Graceful curving tapered Sansevieria sword blades with golden-chartreuse edges
    const blades: [number, number, number, number, string][] = [
      [7.2, 17, 4.4, 4.2, '#2b6140'],
      [14.8, 17, 17.6, 5.2, '#2f6b46'],
      [9.4, 17, 7.6, 1.5, '#37764e'],
      [13.0, 17, 14.6, 2.4, '#3c7e53'],
      [11.0, 17, 11.2, 0.2, '#458a5c'],
    ];
    for (const [bx, by, tx, ty, body] of blades) {
      c.beginPath();
      c.moveTo(x + bx - 1.9, y + by);
      c.quadraticCurveTo(x + (bx + tx) * 0.5 - 1.8, y + (by + ty) * 0.5, x + tx, y + ty);
      c.quadraticCurveTo(x + (bx + tx) * 0.5 + 1.8, y + (by + ty) * 0.5, x + bx + 1.9, y + by);
      c.closePath();
      c.fillStyle = body;
      c.fill();
      // Signature golden-chartreuse variegation edge
      c.strokeStyle = '#d8eb97';
      c.lineWidth = 0.65;
      c.stroke();
      // Subtle transverse tiger-stripes
      c.strokeStyle = 'rgba(170, 224, 152, 0.35)';
      c.lineWidth = 0.6;
      for (const f of [0.35, 0.58, 0.78]) {
        const mx = x + bx + (tx - bx) * f;
        const my = y + by + (ty - by) * f;
        c.beginPath();
        c.moveTo(mx - 1.1, my);
        c.lineTo(mx + 1.1, my);
        c.stroke();
      }
    }
  }

  private paintFiddleLeafPlant(x: number, y: number) {
    const c = this.ctx;
    this.drawEllipse(x + 11.5, y + 32.5, 8.2, 2.6, 0, 'rgba(20, 28, 22, 0.24)');

    // Rounded warm terracotta-ochre ceramic bowl pot
    c.beginPath();
    c.moveTo(x + 4.5, y + 20.5);
    c.bezierCurveTo(x + 3.5, y + 28, x + 6, y + 32, x + 11.5, y + 32);
    c.bezierCurveTo(x + 17, y + 32, x + 19.5, y + 28, x + 18.5, y + 20.5);
    c.closePath();
    c.fillStyle = this.linGrad(x + 4, y + 20, x + 19, y + 20, [
      [0, '#dc8b64'],
      [0.45, '#c46f4a'],
      [1, '#924b2e'],
    ]);
    c.fill();
    this.drawEllipse(x + 11.5, y + 20.5, 7.1, 1.9, 0, '#e39974', 'rgba(116, 62, 38, 0.35)', 0.5);
    this.drawEllipse(x + 11.5, y + 20.6, 5.7, 1.2, 0, '#3e2a1d');

    // Organic branching stems for Bird-of-Paradise / Rubber-Fig foliage
    c.strokeStyle = '#315d3e';
    c.lineWidth = 1.15;
    c.lineCap = 'round';
    const figStems: [number, number, number, number][] = [
      [11.5, 20.5, 5.2, 11.8],
      [11.5, 20.5, 17.8, 10.6],
      [11.5, 20.5, 9.6, 4.8],
      [11.5, 20.5, 15.2, 6.2],
      [11.5, 20.5, 6.4, 17.2],
      [11.5, 20.5, 16.8, 17.4],
    ];
    for (const [x0, y0, x1, y1] of figStems) {
      c.beginPath();
      c.moveTo(x + x0, y + y0);
      c.quadraticCurveTo(x + (x0 + x1) * 0.5, y + Math.min(y0, y1) + 2, x + x1, y + y1);
      c.stroke();
    }

    // Sculpted glossy curving teardrop foliage pointing outward naturally
    const leaves: [number, number, number, number, number, string, string][] = [
      [5.2, 11.4, 3.2, 6.0, -0.78, '#23593c', '#539966'],
      [17.8, 10.4, 3.3, 6.2, 0.72, '#286343', '#5fa66e'],
      [9.4, 5.4, 3.1, 6.0, -0.22, '#35784f', '#7cc17d'],
      [14.8, 6.2, 3.0, 5.6, 0.32, '#3c8356', '#89cc86'],
      [6.4, 16.8, 2.8, 4.8, -1.12, '#215237', '#4a8b5d'],
      [16.8, 17.0, 2.9, 4.9, 1.08, '#2d6c47', '#66aa70'],
    ];
    for (const [lx, ly, rx, ry, rot, dark, light] of leaves) {
      c.save();
      c.translate(x + lx, y + ly);
      c.rotate(rot);
      c.beginPath();
      c.moveTo(0, ry);
      c.bezierCurveTo(-rx * 1.15, ry * 0.35, -rx * 0.9, -ry * 0.6, 0, -ry);
      c.bezierCurveTo(rx * 0.9, -ry * 0.6, rx * 1.15, ry * 0.35, 0, ry);
      c.closePath();
      c.fillStyle = this.linGrad(-rx, -ry, rx, ry, [
        [0, light],
        [0.52, dark],
        [1, shade(dark, -0.26)],
      ]);
      c.fill();
      c.strokeStyle = 'rgba(202, 240, 184, 0.36)';
      c.lineWidth = 0.4;
      c.stroke();
      // Central cream midrib vein + glossy highlight
      c.beginPath();
      c.moveTo(0, ry * 0.78);
      c.lineTo(0, -ry * 0.75);
      c.strokeStyle = 'rgba(224, 246, 208, 0.62)';
      c.lineWidth = 0.55;
      c.stroke();
      this.drawEllipse(-rx * 0.28, -ry * 0.2, rx * 0.26, ry * 0.32, -0.15, 'rgba(255, 255, 255, 0.20)');
      c.restore();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 4. BACK WALL HERO FIXTURES (1:1 ALIGNED WITH COMPANYSCENE OVERLAYS!)
  // ───────────────────────────────────────────────────────────────────────────
  private paintFeatureSign() {
    const c = this.ctx;
    // Soft warm-emerald indirect architectural backlight glow onto walnut slats
    c.save();
    c.shadowColor = 'rgba(110, 231, 183, 0.24)';
    c.shadowBlur = 10;
    this.fillRR(191, 9, 208, 40, 5, 'rgba(16, 40, 32, 0.65)');
    c.restore();

    // Grounded wall drop shadow
    this.softShadow(190, 9, 210, 41, 5, 4.5, 2.5, 'rgba(12, 20, 17, 0.42)');

    // Brushed satin-brass beveled perimeter frame (x=190..400, y=8..50)
    this.fillRR(
      190,
      8,
      210,
      42,
      5,
      this.linGrad(190, 8, 400, 50, [
        [0, PALETTE.brassDark],
        [0.24, PALETTE.brassHi],
        [0.52, PALETTE.brass],
        [0.78, PALETTE.brassHi],
        [1, PALETTE.brassDark],
      ]),
    );

    // Recessed deep forest-emerald velvet-matte architectural sign face
    this.fillRR(
      192.2,
      10.2,
      205.6,
      37.6,
      3.6,
      this.linGrad(192, 10, 192, 48, [
        [0, '#18362c'],
        [0.48, '#132a22'],
        [1, '#0e201a'],
      ]),
    );

    // Subtle smoked-glass diagonal reflection band (cleanly clipped inside face)
    c.save();
    this.rrPath(192.2, 10.2, 205.6, 37.6, 3.6);
    c.clip();
    c.fillStyle = 'rgba(255, 255, 255, 0.045)';
    c.beginPath();
    c.moveTo(212, 8);
    c.lineTo(258, 8);
    c.lineTo(232, 50);
    c.lineTo(186, 50);
    c.closePath();
    c.fill();
    c.restore();

    // Inner hairline satin-gold accent frame
    this.strokeRR(193.6, 11.6, 202.8, 34.8, 2.8, 'rgba(245, 223, 156, 0.24)', 0.55);

    // Glowing emerald architectural light bars flanking the typography
    c.save();
    c.shadowColor = 'rgba(52, 211, 153, 0.65)';
    c.shadowBlur = 4.5;
    this.fillRR(197.5, 15.5, 2.6, 27, 1.3, '#6ee7b7');
    c.restore();
    this.fillRR(390.5, 15.5, 2.4, 27, 1.2, 'rgba(110, 231, 183, 0.42)');

    // Precision brushed-brass corner fasteners
    for (const [rx, ry] of [
      [194.6, 12.6],
      [395.4, 12.6],
      [194.6, 45.4],
      [395.4, 45.4],
    ]) {
      this.drawEllipse(rx!, ry!, 1.0, 1.0, 0, PALETTE.brassHi);
    }
  }

  private paintSprintBoard() {
    const c = this.ctx;
    // Floating frameless frosted-glass Kanban board (x=110..178, y=10..53)
    this.softShadow(110.5, 11.5, 67, 40, 3.5, 4, 2.2, 'rgba(22, 34, 28, 0.24)');

    // Tempered low-iron sea-glass backing edge
    this.fillRR(
      110,
      10,
      68,
      41.5,
      3.5,
      this.linGrad(110, 10, 178, 52, [
        [0, '#b5cec6'],
        [0.5, '#d5e4df'],
        [1, '#8faea4'],
      ]),
    );

    // Warm ivory frosted glass panel
    this.fillRR(
      111.2,
      11.2,
      65.6,
      39.1,
      2.6,
      this.linGrad(111, 11, 111, 50, [
        [0, '#fcfaf5'],
        [0.65, '#f6f8f5'],
        [1, '#eaf1ee'],
      ]),
    );

    // Clean frosted header strip behind 'SPRINT' text at (144, 17.5)
    c.save();
    this.rrPath(111.2, 11.2, 65.6, 39.1, 2.6);
    c.clip();
    c.fillStyle = '#e3ede8';
    c.fillRect(111, 11, 66, 11.4);
    c.fillStyle = '#c5d6ce';
    c.fillRect(111, 22.3, 66, 0.7);

    // 3 sleek Kanban columns (TO DO | IN PROG | DONE)
    c.fillStyle = 'rgba(148, 173, 163, 0.38)';
    c.fillRect(133, 23, 0.6, 26);
    c.fillRect(155, 23, 0.6, 26);

    // Rounded column indicator pills
    this.fillRR(116, 24.4, 13, 2, 1, '#e59226');
    this.fillRR(138, 24.4, 13, 2, 1, '#0ea5e9');
    this.fillRR(160, 24.4, 13, 2, 1, '#10b981');

    // Rounded pastel Kanban cards with tiny shadows, status lines & checkmarks
    const cards: [number, number, string, string, boolean][] = [
      [114.5, 28, '#fde093', '#b45309', false],
      [114.5, 38.2, '#f9b4a8', '#be123c', false],
      [136.5, 28, '#a4dcf5', '#0369a1', false],
      [136.5, 38.2, '#fbc78d', '#9a3412', false],
      [158.5, 28, '#9be4be', '#047857', true],
      [158.5, 38.2, '#b6ecd0', '#047857', true],
    ];
    for (const [nx, ny, bg, ink, done] of cards) {
      this.fillRR(nx + 0.4, ny + 0.7, 16, 8.4, 1.6, 'rgba(30, 44, 38, 0.10)');
      this.fillRR(nx, ny, 16, 8.4, 1.6, bg);
      // Subtle top accent strip
      this.fillRR(nx + 1.5, ny + 1.4, 5, 1.1, 0.55, ink);
      this.fillRR(nx + 1.5, ny + 3.8, 9.5, 0.9, 0.45, 'rgba(30, 41, 59, 0.42)');
      this.fillRR(nx + 1.5, ny + 5.7, 7, 0.9, 0.45, 'rgba(30, 41, 59, 0.28)');
      if (done) {
        c.strokeStyle = '#047857';
        c.lineWidth = 0.9;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(nx + 11.4, ny + 5.1);
        c.lineTo(nx + 12.6, ny + 6.3);
        c.lineTo(nx + 14.5, ny + 3.9);
        c.stroke();
      }
    }

    // Subtle glass specular diagonal streak
    c.fillStyle = 'rgba(255, 255, 255, 0.25)';
    c.beginPath();
    c.moveTo(114, 11);
    c.lineTo(128, 11);
    c.lineTo(116, 50);
    c.lineTo(111, 50);
    c.closePath();
    c.fill();
    c.restore();

    // Brushed steel glass standoff pins in the 4 corners
    for (const [sx, sy] of [
      [113.2, 13.2],
      [174.8, 13.2],
      [113.2, 48.2],
      [174.8, 48.2],
    ]) {
      this.drawEllipse(sx!, sy!, 1.15, 1.15, 0, '#9fb5ae', '#516860', 0.45);
      this.drawEllipse(sx! - 0.3, sy! - 0.3, 0.4, 0.4, 0, '#ffffff');
    }

    // Slim anodized aluminum marker ledge + felt eraser + 3 dry-erase markers
    this.fillRR(116, 50.2, 56, 2.8, 1.1, '#7f948c');
    c.fillStyle = '#d4e2dc';
    c.fillRect(117, 50.3, 54, 0.8);
    // Felt eraser
    this.fillRR(120, 47.6, 7.5, 2.8, 0.8, '#28363c');
    this.fillRR(120.8, 47.9, 5.9, 1.1, 0.4, '#4b5f68');
    // 3 sleek markers
    this.fillRR(133, 48.6, 8.5, 1.8, 0.7, '#ef4444');
    this.fillRR(139.2, 48.6, 2.3, 1.8, 0.5, '#f8fafc');
    this.fillRR(143.5, 48.6, 8.5, 1.8, 0.7, '#0ea5e9');
    this.fillRR(149.7, 48.6, 2.3, 1.8, 0.5, '#f8fafc');
    this.fillRR(154, 48.6, 8.5, 1.8, 0.7, '#10b981');
    this.fillRR(160.2, 48.6, 2.3, 1.8, 0.5, '#f8fafc');
  }

  private paintServerRack() {
    const c = this.ctx;
    // Floor contact shadow & subtle cool-emerald chassis ambient floor glow (x=34..86, y=12..89)
    this.drawEllipse(60, 90.5, 28, 4.5, 0, 'rgba(14, 24, 22, 0.34)');
    c.fillStyle = this.radGrad(60, 88, 2, 26, [
      [0, 'rgba(52, 211, 153, 0.16)'],
      [1, 'rgba(52, 211, 153, 0)'],
    ]);
    c.fillRect(30, 74, 60, 22);

    // Leveling rubber feet
    this.fillRR(37, 87.5, 7.5, 2.8, 0.8, '#0b1316');
    this.fillRR(75.5, 87.5, 7.5, 2.8, 0.8, '#0b1316');

    // Obsidian-slate enterprise rack enclosure
    this.softShadow(34.5, 13, 51, 75, 3.5, 4, 2.5, 'rgba(12, 20, 20, 0.32)');
    this.fillRR(
      34,
      12,
      52,
      76.5,
      3.5,
      this.linGrad(34, 12, 86, 12, [
        [0, '#223339'],
        [0.14, '#172529'],
        [0.86, '#131f23'],
        [1, '#0e171a'],
      ]),
    );
    // Satin top aluminum chamfer highlight
    this.fillRR(35.5, 12.6, 49, 1.4, 0.7, '#5a7882');
    this.strokeRR(34.4, 12.4, 51.2, 75.7, 3.3, 'rgba(116, 148, 158, 0.25)', 0.6);

    // Deep recessed rack bay interior
    this.fillRR(36.8, 15.8, 46.4, 59, 1.8, '#0a1215');

    // Perforated silver mounting rails
    c.fillStyle = '#25373d';
    c.fillRect(37.2, 16.5, 2, 57.5);
    c.fillRect(80.8, 16.5, 2, 57.5);

    // 5 Precision 2U Enterprise Server Blades aligned 1:1 with CompanyScene live LEDs!
    // CompanyScene renders live LEDs at (42, by+4, 2, 2), (46, by+4, 2, 2), and (75, by+3, 3, 2) for by = 18 + i*11
    for (let i = 0; i < 5; i++) {
      const by = 18 + i * 11;
      // Blade titanium-slate face
      this.fillRR(
        39.2,
        by,
        41.6,
        9.4,
        1.2,
        this.linGrad(39.2, by, 39.2, by + 9.4, [
          [0, '#374c54'],
          [0.18, '#283940'],
          [0.86, '#1e2c32'],
          [1, '#141e22'],
        ]),
      );
      c.fillStyle = 'rgba(180, 212, 224, 0.22)';
      c.fillRect(40, by + 0.4, 40, 0.6);

      // Rack ear mounting screws
      this.drawEllipse(38.2, by + 2.6, 0.65, 0.65, 0, '#9fb5be');
      this.drawEllipse(38.2, by + 6.8, 0.65, 0.65, 0, '#9fb5be');
      this.drawEllipse(81.8, by + 2.6, 0.65, 0.65, 0, '#9fb5be');
      this.drawEllipse(81.8, by + 6.8, 0.65, 0.65, 0, '#9fb5be');

      // Recessed dark LED telemetry bay (houses live blinking LEDs cleanly)
      this.fillRR(40.6, by + 1.8, 9.6, 5.8, 1, '#0b1418');
      this.strokeRR(40.6, by + 1.8, 9.6, 5.8, 1, 'rgba(104, 138, 148, 0.25)', 0.45);
      // Base resting LED glow pips under CompanyScene live overlays
      this.fillRR(42, by + 4, 2, 2, 0.5, '#198765');
      this.fillRR(46, by + 4, 2, 2, 0.5, i === 2 ? '#b47a12' : '#1b7ca8');

      // Precision vertical cooling intake grille slots
      for (let slot = 0; slot < 6; slot++) {
        this.fillRR(52 + slot * 3.3, by + 2.1, 1.7, 5.2, 0.5, '#101a1e');
      }

      // Hot-swap NVMe drive latch & activity window (matches live activity bar at 75, by+3)
      this.fillRR(73.6, by + 1.8, 6.0, 5.8, 1, '#3a5058');
      this.fillRR(74.8, by + 2.8, 3.5, 2.4, 0.5, i % 2 === 0 ? '#1f7058' : '#1d658a');
      c.fillStyle = '#182428';
      c.fillRect(74.6, by + 6.0, 4.0, 0.9);
    }

    // Subtle smoked glass door sheen streak across the blades
    c.save();
    this.rrPath(36.8, 15.8, 46.4, 59, 1.8);
    c.clip();
    c.fillStyle = 'rgba(200, 240, 255, 0.055)';
    c.beginPath();
    c.moveTo(64, 15);
    c.lineTo(76, 15);
    c.lineTo(54, 75);
    c.lineTo(42, 75);
    c.closePath();
    c.fill();
    c.restore();

    // Glowing emerald status accent bar above 'SERVER' title strip
    c.save();
    c.shadowColor = 'rgba(52, 211, 153, 0.7)';
    c.shadowBlur = 3;
    this.fillRR(38, 75.0, 44, 1.1, 0.55, PALETTE.emerald);
    c.restore();

    // Matte dark-emerald footer plate cleanly framing 'SERVER' centered at (60, 82)
    this.fillRR(36.2, 76.8, 47.6, 10.2, 2, '#132421');
    this.strokeRR(36.5, 77.1, 47, 9.6, 1.8, 'rgba(110, 231, 183, 0.18)', 0.5);
  }

  private paintCoffeeBar() {
    const c = this.ctx;
    // Soft warm floor contact shadow beneath walnut coffee bar (x=416..480, y=8..82)
    this.drawEllipse(448, 82.5, 31, 4.2, 0, 'rgba(24, 18, 12, 0.28)');

    // Roasted-Walnut Architectural Cabinet Body (x=419..477, y=38..81)
    this.fillRR(
      419,
      38,
      58,
      43.5,
      2.5,
      this.linGrad(419, 38, 477, 81, [
        [0, '#855f3e'],
        [0.45, '#724f33'],
        [1, '#583c26'],
      ]),
    );
    this.strokeRR(419.4, 38.4, 57.2, 42.7, 2.3, 'rgba(52, 34, 20, 0.45)', 0.6);

    // Subtle recessed walnut shadow immediately under countertop overhang
    c.fillStyle = 'rgba(24, 16, 10, 0.28)';
    c.fillRect(419.5, 38.8, 57, 2.2);

    // Sleek Recessed Dark-Espresso Brass-Trimmed Plaque framing 'COFFEE' centered at (448, 49)
    this.fillRR(
      423,
      42.5,
      50,
      13.2,
      2.4,
      this.linGrad(423, 42.5, 423, 55.7, [
        [0, '#2a1d16'],
        [1, '#1c120d'],
      ]),
    );
    this.strokeRR(423.8, 43.3, 48.4, 11.6, 1.8, 'rgba(212, 169, 87, 0.72)', 0.7);

    // Twin fluted walnut shaker cabinet doors with brushed-brass bar pulls (y=58..79)
    for (const dx of [422.5, 449.5]) {
      this.fillRR(dx, 58.2, 24, 20.5, 1.8, '#5f422b');
      this.fillRR(dx + 1.2, 59.4, 21.6, 18.1, 1.3, '#725136');
      // Subtle vertical walnut fluting lines inside door panel
      for (let fx = dx + 3.8; fx < dx + 21.5; fx += 3.2) {
        c.fillStyle = 'rgba(42, 26, 14, 0.22)';
        c.fillRect(fx, 60.2, 0.7, 16.5);
        c.fillStyle = 'rgba(255, 224, 188, 0.08)';
        c.fillRect(fx + 0.7, 60.2, 0.6, 16.5);
      }
      // Minimalist horizontal satin-brass bar handle
      this.fillRR(
        dx + 7.5,
        61.6,
        9,
        1.7,
        0.85,
        this.linGrad(dx + 7.5, 61.6, dx + 16.5, 61.6, [
          [0, PALETTE.brass],
          [0.5, PALETTE.brassHi],
          [1, PALETTE.brassDark],
        ]),
      );
    }

    // Honed Warm-Cream Marble / Stone Countertop (x=416..480, y=33.5..39)
    this.softShadow(416.5, 34.5, 63, 4.8, 2, 2.5, 1.5, 'rgba(28, 20, 12, 0.24)');
    this.fillRR(
      416,
      33.5,
      64,
      5.5,
      2,
      this.linGrad(416, 33.5, 416, 39, [
        [0, '#fbf6ec'],
        [0.52, '#ece1cd'],
        [0.78, '#d5c1a1'],
        [1, '#b89f7c'],
      ]),
    );
    // Subtle Carrara stone sheen, delicate veining wisps & bullnose top catchlight
    c.strokeStyle = 'rgba(168, 152, 130, 0.24)';
    c.lineWidth = 0.55;
    c.beginPath();
    c.moveTo(422, 36.2);
    c.quadraticCurveTo(432, 34.8, 442, 36.4);
    c.moveTo(454, 36.5);
    c.quadraticCurveTo(464, 34.7, 475, 36.0);
    c.stroke();
    c.fillStyle = 'rgba(255, 255, 255, 0.72)';
    c.fillRect(417.5, 33.9, 61, 0.85);

    // ── La Marzocco-Inspired Specialty Dual-Group Espresso Machine (x=420..447, y=12..34) ──
    this.softShadow(420.5, 13, 26, 20.5, 2.5, 2.5, 1.2, 'rgba(20, 26, 24, 0.22)');
    // Stacked porcelain demitasse cups on top cup-warmer rail
    for (const cx of [424.5, 431.5]) {
      this.fillRR(cx, 9.2, 4.8, 3.6, 1.1, '#fbf8f1');
      this.strokeRR(cx, 9.2, 4.8, 3.6, 1.1, 'rgba(130, 120, 108, 0.35)', 0.45);
      c.strokeStyle = '#efe9dc';
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(cx + 4.9, 11.1, 1.0, -Math.PI * 0.5, Math.PI * 0.5);
      c.stroke();
    }
    // Chrome cup-warmer safety rail
    c.strokeStyle = '#cfdcd9';
    c.lineWidth = 0.75;
    c.beginPath();
    c.moveTo(422, 10.6);
    c.lineTo(445, 10.6);
    c.stroke();

    // Brushed stainless-steel & deep-forest side chassis
    this.fillRR(
      420,
      12.2,
      27,
      21.5,
      2.4,
      this.linGrad(420, 12.2, 447, 12.2, [
        [0, '#1e3a32'],
        [0.11, '#26473d'],
        [0.13, '#dce6e4'],
        [0.42, '#9fb5b1'],
        [0.68, '#cedbd8'],
        [0.88, '#778f8b'],
        [0.9, '#1b352e'],
        [1, '#142923'],
      ]),
    );
    // Recessed dark brushed fascia control panel
    this.fillRR(422.8, 15.2, 21.4, 7.6, 1.2, '#223135');
    // Round analog boiler pressure gauge
    this.drawEllipse(426.6, 19.0, 2.3, 2.3, 0, '#fef9e7', '#94a3b8', 0.65);
    c.strokeStyle = '#dc2626';
    c.lineWidth = 0.6;
    c.beginPath();
    c.moveTo(426.6, 19.0);
    c.lineTo(427.8, 17.6);
    c.stroke();
    // Chrome brew group head + walnut portafilter handle
    this.fillRR(431.2, 18.2, 7.8, 3.6, 0.9, '#b8c8c5');
    this.fillRR(432.6, 21.2, 5.0, 1.6, 0.5, '#475569');
    c.strokeStyle = '#7a4e2c';
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(437.2, 21.8);
    c.lineTo(442.8, 22.8);
    c.stroke();
    // Power emerald indicator LED
    this.drawEllipse(442.2, 17.2, 1.0, 1.0, 0, PALETTE.emerald);
    // Curved chrome steam wand
    c.strokeStyle = '#d4e2df';
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(441.5, 22.8);
    c.quadraticCurveTo(443.5, 26.2, 442.4, 29.4);
    c.stroke();

    // Recessed extraction bay + steaming porcelain latte cup centered near x=435, y=28 (aligns with steam at 434/440, 25!)
    this.fillRR(423.8, 23.0, 19.4, 8.8, 1.1, '#142024');
    // White ceramic saucer + cup with rich espresso crema
    this.drawEllipse(435.0, 31.2, 4.4, 1.1, 0, '#e5dfd2');
    this.fillRR(431.8, 26.2, 6.4, 4.8, 1.6, '#fcfaf4');
    c.strokeStyle = '#f3eee2';
    c.lineWidth = 0.9;
    c.beginPath();
    c.arc(438.4, 28.5, 1.3, -Math.PI * 0.5, Math.PI * 0.5);
    c.stroke();
    this.drawEllipse(435.0, 26.8, 2.5, 0.85, 0, '#6a4020');
    this.drawEllipse(434.7, 26.7, 1.1, 0.35, 0, '#d6a468');
    // Slotted brushed stainless drip tray
    this.fillRR(422.5, 31.8, 22, 1.9, 0.7, '#758b8e');
    c.fillStyle = '#334155';
    for (let gx = 424.5; gx < 443; gx += 2.6) {
      c.fillRect(gx, 32.2, 1.2, 1.0);
    }

    // ── Floating Walnut Wall Shelf & Pour-Over Coffee Gear (x=450..476, y=8..18) ──
    this.softShadow(450.5, 16.5, 25.5, 2.5, 0.8, 2, 1.5, 'rgba(34, 24, 16, 0.22)');
    this.fillRR(450, 15.6, 26.5, 2.6, 0.9, '#7a5436');
    c.fillStyle = '#c89e6a';
    c.fillRect(450.6, 15.8, 25.3, 0.7);

    // Specialty coffee bean canister with satin-brass label
    this.fillRR(451.5, 8.4, 8.0, 7.2, 1.3, '#3f2214');
    this.fillRR(451.2, 7.6, 8.6, 1.4, 0.6, '#9c6e44');
    this.fillRR(452.6, 10.6, 5.8, 2.6, 0.5, PALETTE.brassHi);

    // Mint ceramic V60 pour-over dripper on glass carafe
    this.fillRR(462.4, 11.4, 5.6, 4.2, 1.4, 'rgba(218, 240, 248, 0.55)');
    this.strokeRR(462.4, 11.4, 5.6, 4.2, 1.4, 'rgba(148, 198, 214, 0.7)', 0.5);
    c.fillStyle = '#5c341a';
    c.fillRect(463.2, 13.4, 4.0, 1.8);
    // Conical sage-mint V60 dripper
    c.beginPath();
    c.moveTo(461.8, 8.6);
    c.lineTo(468.6, 8.6);
    c.lineTo(466.4, 11.6);
    c.lineTo(464.0, 11.6);
    c.closePath();
    c.fillStyle = '#62b093';
    c.fill();
    c.fillStyle = '#a7f3d0';
    c.fillRect(462.2, 8.6, 6.0, 0.8);

    // Tiny speckled ceramic tasting mug
    this.fillRR(470.5, 11.2, 4.6, 4.4, 1.1, '#f7f2e6');
    this.strokeRR(470.5, 11.2, 4.6, 4.4, 1.1, 'rgba(130, 118, 100, 0.3)', 0.45);

    // ── Domed Glass Pastry Cloche with Golden Butter Croissant (x=451..475, y=20..34) ──
    // Turned walnut cake stand base
    this.fillRR(451.5, 31.6, 23, 2.4, 1, '#825735');
    c.fillStyle = '#bd8e5e';
    c.fillRect(452.5, 31.8, 21, 0.7);

    // Golden flaky curved butter croissant inside cloche
    this.drawEllipse(463, 29.8, 6.2, 2.5, 0, '#b86214');
    this.drawEllipse(458.8, 29.9, 2.6, 1.9, -0.35, '#d97e1e');
    this.drawEllipse(467.2, 29.9, 2.6, 1.9, 0.35, '#d97e1e');
    this.drawEllipse(463, 29.0, 4.2, 2.4, 0, '#f3a82c');
    this.drawEllipse(462.6, 28.4, 2.4, 1.2, -0.1, '#fde69a');

    // Translucent curved glass dome bell
    c.beginPath();
    c.moveTo(453.2, 31.6);
    c.bezierCurveTo(453.2, 22.6, 456.8, 21.4, 463, 21.4);
    c.bezierCurveTo(469.2, 21.4, 472.8, 22.6, 472.8, 31.6);
    c.closePath();
    c.fillStyle = this.linGrad(453, 22, 473, 31, [
      [0, 'rgba(232, 248, 255, 0.44)'],
      [0.45, 'rgba(220, 244, 254, 0.18)'],
      [1, 'rgba(186, 228, 248, 0.34)'],
    ]);
    c.fill();
    c.strokeStyle = 'rgba(186, 228, 248, 0.82)';
    c.lineWidth = 0.75;
    c.stroke();

    // Curved specular white glass glint on left shoulder
    c.beginPath();
    c.moveTo(455.2, 29.2);
    c.quadraticCurveTo(455.6, 24.4, 458.6, 23.0);
    c.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    c.lineWidth = 1.15;
    c.lineCap = 'round';
    c.stroke();

    // Glass dome finial knob
    this.drawEllipse(463, 20.4, 1.5, 1.2, 0, '#e6f6ff', 'rgba(148, 198, 224, 0.85)', 0.5);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 5. CENTER AISLE FOCAL POINT: SEV-1 DEVOPS TERMINAL & FLUSH STUDIO PAD
  //    (Walkable center aisle stays 100% open & free of yellow highway lines!)
  // ───────────────────────────────────────────────────────────────────────────
  private paintSev1FocalStation() {
    const c = this.ctx;
    // Soft ambient cyan telemetry glow spilling gently onto oak floor around standing terminal
    c.fillStyle = this.radGrad(256, 76, 4, 26, [
      [0, 'rgba(34, 211, 238, 0.18)'],
      [0.6, 'rgba(52, 211, 153, 0.06)'],
      [1, 'rgba(34, 211, 238, 0)'],
    ]);
    c.beginPath();
    c.arc(256, 76, 26, 0, Math.PI * 2);
    c.fill();

    // Standing DevOps Terminal Console tucked cleanly at x=238..274, y=62..84
    // Slim grounded pedestal foot anchoring console cleanly to oak floor
    this.drawEllipse(256, 84.4, 15, 2.2, 0, 'rgba(14, 24, 22, 0.24)');
    this.fillRR(245, 82.8, 22, 2.2, 0.9, '#334843');
    this.softShadow(238.5, 63.5, 35, 20.5, 3.8, 3.2, 1.8, 'rgba(14, 24, 22, 0.28)');
    // Warm oak & anodized dark-charcoal console housing
    this.fillRR(
      238,
      62,
      36,
      22,
      3.8,
      this.linGrad(238, 62, 238, 84, [
        [0, '#273c36'],
        [0.55, '#1a2b27'],
        [1, '#121f1c'],
      ]),
    );
    this.strokeRR(238.5, 62.5, 35, 21, 3.4, 'rgba(212, 169, 87, 0.55)', 0.7);
    // Warm walnut slim top edge accent
    this.fillRR(241, 63.1, 30, 1.5, 0.75, PALETTE.oakMid);

    // High-res recessed DevOps display at x=243..269, y=66..81
    // (1:1 alignment with CompanyScene's pulsing cyan fillRoundedRect(243, 66, 26, 15, 2) & cursor (260, 77)!)
    this.fillRR(
      243,
      66,
      26,
      15,
      2,
      this.linGrad(243, 66, 243, 81, [
        [0, '#0a1820'],
        [1, '#0e242e'],
      ]),
    );
    // Micro telemetry header pills (cyan system tag + rose SEV-1 alert dot)
    this.fillRR(245.2, 68.0, 6.5, 1.6, 0.8, '#22d3ee');
    this.fillRR(259.5, 68.0, 7.2, 1.6, 0.8, '#f43f5e');
    // Smooth live emerald latency sparkline curve
    c.beginPath();
    c.moveTo(245.5, 74.2);
    c.quadraticCurveTo(249, 71.2, 252.5, 73.2);
    c.quadraticCurveTo(256, 75.0, 260, 71.4);
    c.quadraticCurveTo(263.5, 70.0, 266.8, 72.4);
    c.strokeStyle = PALETTE.emerald;
    c.lineWidth = 0.9;
    c.stroke();
    // Subtle terminal prompt lines
    this.fillRR(245.5, 77.0, 12.5, 1.0, 0.5, 'rgba(125, 211, 252, 0.65)');
    // Brushed aluminum slim keyboard deck lip
    this.fillRR(
      242,
      81.2,
      28,
      2.4,
      1.1,
      this.linGrad(242, 81.2, 270, 81.2, [
        [0, '#94a3b8'],
        [0.5, '#e2e8f0'],
        [1, '#94a3b8'],
      ]),
    );

    // Subtle Flush Recessed Brushed-Brass & Dark-Slate Terrazzo Studio Pad (x=236..276, y=88..110)
    // Cleanly frames '</>' at (256, 96) and 'SEV-1' at (256, 104.5)
    // Ultra-subtle flush bevel groove into the oak floor (no bulky sticking-out frame!)
    this.fillRR(235.5, 87.5, 41, 23, 6.2, 'rgba(98, 72, 42, 0.28)');
    this.fillRR(
      236.2,
      88.2,
      39.6,
      21.6,
      5.6,
      this.linGrad(236, 88, 276, 110, [
        [0, '#1e352e'],
        [0.5, '#172a25'],
        [1, '#12221d'],
      ]),
    );
    // Hairline brushed satin-brass flush metallic inlay
    this.strokeRR(
      236.7,
      88.7,
      38.6,
      20.6,
      5.1,
      this.linGrad(236, 88, 276, 110, [
        [0, 'rgba(212, 169, 87, 0.62)'],
        [0.5, 'rgba(245, 223, 156, 0.85)'],
        [1, 'rgba(212, 169, 87, 0.58)'],
      ]),
      0.85,
    );
    // Whisper-thin symmetric tech circuit wing accents flanking the center text
    c.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    c.lineWidth = 0.75;
    c.beginPath();
    c.moveTo(239.5, 99);
    c.lineTo(244.5, 99);
    c.moveTo(267.5, 99);
    c.lineTo(272.5, 99);
    c.stroke();
    this.drawEllipse(244.8, 99, 1.0, 1.0, 0, '#6ee7b7');
    this.drawEllipse(267.2, 99, 1.0, 1.0, 0, '#6ee7b7');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 6. PLUSH NORDIC BOUCLÉ STUDIO AREA RUGS & BESPOKE WORKSTATION ISLANDS
  // ───────────────────────────────────────────────────────────────────────────
  private paintBoucleRug(x: number, y: number, w: number, h: number) {
    const c = this.ctx;
    // Soft organic grounded shadow on chevron oak floor
    this.softShadow(x + 0.5, y + 1.2, w - 1, h - 1, 10, 4.5, 1.8, 'rgba(42, 32, 20, 0.16)');

    // Plush warm oatmeal-cream Nordic bouclé base with generous rounded corners
    this.fillRR(
      x,
      y,
      w,
      h,
      9.5,
      this.linGrad(x, y, x + w, y + h, [
        [0, '#ebe5d7'],
        [0.5, '#e3dccb'],
        [1, '#d9d1be'],
      ]),
    );

    // Clipped subtle woven bouclé herringbone-diamond textile grain & eucalyptus sage border
    c.save();
    this.rrPath(x, y, w, h, 9.5);
    c.clip();

    // Soft muted eucalyptus-sage woven border framing band
    this.strokeRR(x + 3.2, y + 3.2, w - 6.4, h - 6.4, 7.2, 'rgba(154, 178, 152, 0.52)', 4.2);

    // Subtle tactile diagonal woven bouclé diamond texture
    c.strokeStyle = 'rgba(116, 128, 112, 0.065)';
    c.lineWidth = 0.65;
    const step = 12;
    for (let d = -h; d < w + h; d += step) {
      c.beginPath();
      c.moveTo(x + d, y);
      c.lineTo(x + d + h, y + h);
      c.stroke();

      c.beginPath();
      c.moveTo(x + d, y + h);
      c.lineTo(x + d + h, y);
      c.stroke();
    }

    // Whisper-light soft sunlit fabric highlight toward top-left
    c.fillStyle = this.radGrad(x + w * 0.35, y + h * 0.25, 10, w * 0.8, [
      [0, 'rgba(255, 253, 246, 0.24)'],
      [1, 'rgba(255, 253, 246, 0)'],
    ]);
    c.fillRect(x, y, w, h);
    c.restore();

    // Fine stitched cream hem seam & soft sage-linen outer piping
    this.strokeRR(x + 0.5, y + 0.5, w - 1, h - 1, 9.2, 'rgba(148, 140, 122, 0.42)', 0.75);
    c.save();
    c.setLineDash([2.5, 2.2]);
    this.strokeRR(x + 6.8, y + 6.8, w - 13.6, h - 13.6, 5.2, 'rgba(128, 148, 128, 0.45)', 0.6);
    c.restore();
  }

  private paintWorkstationSeat(x: number, y: number, style: SeatStyle) {
    const c = this.ctx;
    const glowHex =
      style === 'techlead'
        ? '#22d3ee'
        : style === 'frontend'
          ? '#fb7185'
          : style === 'backend'
            ? '#34d399'
            : '#fbbf24';
    const glowRgba =
      style === 'techlead'
        ? 'rgba(34, 211, 238, 0.20)'
        : style === 'frontend'
          ? 'rgba(251, 113, 133, 0.18)'
          : style === 'backend'
            ? 'rgba(52, 211, 153, 0.20)'
            : 'rgba(251, 191, 36, 0.18)';

    // Plush rounded dark-anthracite wool-felt desk pad (53 × 46)
    this.fillRR(
      x,
      y,
      53,
      46,
      4.2,
      this.linGrad(x, y, x, y + 46, [
        [0, '#2d3e3b'],
        [1, '#21302d'],
      ]),
    );
    // Subtle stitched felt perimeter
    c.save();
    c.setLineDash([1.6, 1.6]);
    this.strokeRR(x + 1.4, y + 1.4, 50.2, 43.2, 3.2, 'rgba(116, 144, 138, 0.34)', 0.5);
    c.restore();

    // Soft warm desk-bar LED ambient wash spilling across the keyboard zone
    c.fillStyle = this.radGrad(x + 22, y + 26, 3, 25, [
      [0, 'rgba(255, 234, 186, 0.14)'],
      [0.6, glowRgba],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    c.fillRect(x + 1, y + 1, 51, 44);

    // Articulated brushed-aluminum monitor arms & clamp bases
    this.drawEllipse(x + 18.5, y + 20.5, 5.2, 1.8, 0, '#182326');
    this.fillRR(x + 17.2, y + 15.8, 2.6, 4.8, 0.8, '#6a7f84');
    this.drawEllipse(x + 40.5, y + 19.6, 3.5, 1.4, 0, '#182326');
    this.fillRR(x + 39.6, y + 15.6, 1.8, 4.2, 0.6, '#6a7f84');

    // Primary Monitor (curved ultrawide for Tech Lead; sleek pro wide for others)
    const mx = x + 3.5;
    const my = y + 2.2;
    const mw = 29;
    const mh = 16;

    // Ambient monitor screen glow onto desk mat
    c.fillStyle = this.radGrad(mx + mw / 2, my + mh + 2, 1, 16, [
      [0, glowRgba],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    c.fillRect(mx - 2, my + mh - 3, mw + 4, 14);

    if (style === 'techlead') {
      // Gently curved ultrawide dark-glass monitor bezel
      c.beginPath();
      c.moveTo(mx + 1.5, my + 0.8);
      c.quadraticCurveTo(mx + mw / 2, my - 0.8, mx + mw - 1.5, my + 0.8);
      c.lineTo(mx + mw, my + mh - 0.8);
      c.quadraticCurveTo(mx + mw / 2, my + mh + 0.8, mx, my + mh - 0.8);
      c.closePath();
      c.fillStyle = '#141e22';
      c.fill();
      c.strokeStyle = '#4e666e';
      c.lineWidth = 0.65;
      c.stroke();

      // Inner dark glass display
      this.fillRR(mx + 1.4, my + 1.4, mw - 2.8, mh - 2.8, 1.2, '#0b171d');
    } else {
      this.fillRR(mx, my, mw, mh, 2, '#141e22');
      this.strokeRR(mx + 0.3, my + 0.3, mw - 0.6, mh - 0.6, 1.8, '#4a6068', 0.55);
      this.fillRR(mx + 1.3, my + 1.3, mw - 2.6, mh - 2.6, 1.1, '#0b171d');
    }

    // Secondary Vertical Portrait Side Monitor (12 × 15)
    const sx = x + 34.5;
    const sy = y + 2.6;
    const sw = 12.2;
    const sh = 15.2;
    this.fillRR(sx, sy, sw, sh, 1.8, '#141e22');
    this.strokeRR(sx + 0.3, sy + 0.3, sw - 0.6, sh - 0.6, 1.5, '#4a6068', 0.5);
    this.fillRR(sx + 1.2, sy + 1.2, sw - 2.4, sh - 2.4, 0.9, '#0d1b22');

    // ── Bespoke 2× HD Monitor Screen Content per Developer Role ──
    if (style === 'techlead') {
      // VS Code TypeScript syntax lines (left pane)
      this.fillRR(mx + 2.8, my + 3.2, 4.5, 1.0, 0.4, '#c084fc');
      this.fillRR(mx + 8.0, my + 3.2, 8.2, 1.0, 0.4, '#38bdf8');
      this.fillRR(mx + 4.2, my + 5.6, 11.4, 1.0, 0.4, '#34d399');
      this.fillRR(mx + 4.2, my + 8.0, 6.2, 1.0, 0.4, '#fbbf24');
      this.fillRR(mx + 11.2, my + 8.0, 5.5, 1.0, 0.4, '#94a3b8');
      this.fillRR(mx + 2.8, my + 10.4, 9.5, 1.0, 0.4, '#38bdf8');
      this.fillRR(mx + 4.2, my + 12.6, 7.0, 1.0, 0.4, '#c084fc');

      // Mini Git branch graph (right pane)
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 0.75;
      c.beginPath();
      c.moveTo(mx + 20.5, my + 3.2);
      c.lineTo(mx + 20.5, my + 13.0);
      c.stroke();
      c.strokeStyle = '#34d399';
      c.beginPath();
      c.moveTo(mx + 20.5, my + 5.2);
      c.quadraticCurveTo(mx + 24.5, my + 6.4, mx + 24.5, my + 8.6);
      c.quadraticCurveTo(mx + 24.5, my + 10.8, mx + 20.5, my + 11.8);
      c.stroke();
      this.drawEllipse(mx + 20.5, my + 4.0, 1.05, 1.05, 0, '#38bdf8');
      this.drawEllipse(mx + 24.5, my + 8.5, 1.05, 1.05, 0, '#34d399');
      this.drawEllipse(mx + 20.5, my + 12.2, 1.05, 1.05, 0, '#c084fc');

      // Side portrait monitor: Passing green CI/CD checks
      for (let ci = 0; ci < 4; ci++) {
        const cy = sy + 3.0 + ci * 2.8;
        this.drawEllipse(sx + 3.0, cy + 0.5, 0.9, 0.9, 0, '#34d399');
        this.fillRR(sx + 4.7, cy, 5.2 - (ci % 2), 1.0, 0.4, ci === 2 ? '#7dd3fc' : '#a7f3d0');
      }
    } else if (style === 'frontend') {
      // Figma UI Component Cards & Swatch Palette
      this.fillRR(mx + 2.8, my + 2.8, 11.5, 10.4, 1.5, '#1d2b38');
      this.fillRR(mx + 3.8, my + 3.8, 9.5, 4.2, 1.0, '#f472b6');
      this.fillRR(mx + 4.6, my + 4.8, 5.2, 1.1, 0.5, '#fdf2f8');
      this.fillRR(mx + 3.8, my + 9.0, 4.4, 3.1, 0.8, '#38bdf8');
      this.fillRR(mx + 8.9, my + 9.0, 4.4, 3.1, 0.8, '#34d399');
      // Right UI inspector cards + color tokens
      this.fillRR(mx + 16.0, my + 2.8, 10.2, 4.6, 1.2, '#fbbf24');
      this.fillRR(mx + 17.0, my + 4.2, 6.2, 1.0, 0.5, '#fffbeb');
      this.fillRR(mx + 16.0, my + 8.6, 10.2, 4.6, 1.2, '#223544');
      this.drawEllipse(mx + 18.2, my + 10.9, 1.1, 1.1, 0, '#fb7185');
      this.drawEllipse(mx + 21.1, my + 10.9, 1.1, 1.1, 0, '#34d399');
      this.drawEllipse(mx + 24.0, my + 10.9, 1.1, 1.1, 0, '#38bdf8');

      // Side portrait monitor: Sleek smartphone mockup with live mobile preview
      this.fillRR(sx + 2.6, sy + 2.3, 7.0, 10.8, 1.6, '#1e293b');
      this.strokeRR(sx + 2.6, sy + 2.3, 7.0, 10.8, 1.6, '#64748b', 0.45);
      this.fillRR(sx + 3.4, sy + 3.4, 5.4, 3.4, 0.8, '#fb7185');
      this.fillRR(sx + 3.4, sy + 7.6, 5.4, 2.2, 0.6, '#38bdf8');
      this.fillRR(sx + 4.2, sy + 10.8, 3.8, 1.0, 0.5, '#94a3b8');
    } else if (style === 'backend') {
      // Smooth glowing Grafana telemetry area chart + Docker/K8s cluster nodes
      c.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      c.lineWidth = 0.4;
      for (let gy = my + 4.5; gy <= my + 12.5; gy += 3) {
        c.beginPath();
        c.moveTo(mx + 2.5, gy);
        c.lineTo(mx + 26.5, gy);
        c.stroke();
      }
      // Smooth glowing area chart fill
      c.beginPath();
      c.moveTo(mx + 2.8, my + 13.2);
      c.lineTo(mx + 2.8, my + 10.8);
      c.quadraticCurveTo(mx + 7.5, my + 7.0, mx + 11.5, my + 8.8);
      c.quadraticCurveTo(mx + 15.5, my + 10.2, mx + 19.2, my + 5.2);
      c.quadraticCurveTo(mx + 22.8, my + 3.6, mx + 26.2, my + 6.4);
      c.lineTo(mx + 26.2, my + 13.2);
      c.closePath();
      c.fillStyle = this.linGrad(mx, my + 4, mx, my + 13.2, [
        [0, 'rgba(52, 211, 153, 0.46)'],
        [1, 'rgba(52, 211, 153, 0.03)'],
      ]);
      c.fill();
      // Glowing telemetry curve stroke
      c.beginPath();
      c.moveTo(mx + 2.8, my + 10.8);
      c.quadraticCurveTo(mx + 7.5, my + 7.0, mx + 11.5, my + 8.8);
      c.quadraticCurveTo(mx + 15.5, my + 10.2, mx + 19.2, my + 5.2);
      c.quadraticCurveTo(mx + 22.8, my + 3.6, mx + 26.2, my + 6.4);
      c.strokeStyle = '#34d399';
      c.lineWidth = 0.95;
      c.stroke();
      this.drawEllipse(mx + 20.6, my + 4.7, 1.1, 1.1, 0, '#a7f3d0');

      // Mini K8s cluster node pills in top-left
      this.fillRR(mx + 3.2, my + 3.0, 2.8, 2.2, 0.6, '#38bdf8');
      this.fillRR(mx + 6.8, my + 3.0, 2.8, 2.2, 0.6, '#34d399');
      this.fillRR(mx + 10.4, my + 3.0, 2.8, 2.2, 0.6, '#38bdf8');

      // Side portrait monitor: Live Docker/K8s log stream
      this.fillRR(sx + 2.4, sy + 3.0, 6.8, 1.0, 0.4, '#6ee7b7');
      this.fillRR(sx + 2.4, sy + 5.6, 7.6, 1.0, 0.4, '#38bdf8');
      this.fillRR(sx + 2.4, sy + 8.2, 5.2, 1.0, 0.4, '#fbbf24');
      this.fillRR(sx + 2.4, sy + 10.8, 7.2, 1.0, 0.4, '#34d399');
    } else {
      // QA Automated Test Runner & Mini Bug Kanban Board
      this.fillRR(mx + 2.8, my + 2.8, 6.8, 10.4, 1.1, '#162a31');
      this.fillRR(mx + 11.0, my + 2.8, 6.8, 10.4, 1.1, '#162a31');
      this.fillRR(mx + 19.2, my + 2.8, 6.8, 10.4, 1.1, '#162a31');
      // Bug cards
      this.fillRR(mx + 3.8, my + 4.0, 4.8, 3.0, 0.7, '#f87171');
      this.fillRR(mx + 3.8, my + 8.2, 4.8, 3.0, 0.7, '#fbbf24');
      this.fillRR(mx + 12.0, my + 4.0, 4.8, 3.0, 0.7, '#38bdf8');
      this.fillRR(mx + 20.2, my + 4.0, 4.8, 3.0, 0.7, '#34d399');
      this.fillRR(mx + 20.2, my + 8.2, 4.8, 3.0, 0.7, '#34d399');

      // Side portrait monitor: Spec pass/fail rows
      this.fillRR(sx + 2.4, sy + 3.0, 7.4, 1.1, 0.4, '#34d399');
      this.fillRR(sx + 2.4, sy + 5.6, 5.6, 1.1, 0.4, '#f87171');
      this.fillRR(sx + 2.4, sy + 8.2, 7.0, 1.1, 0.4, '#fbbf24');
      this.fillRR(sx + 2.4, sy + 10.8, 6.4, 1.1, 0.4, '#34d399');
    }

    // Subtle glass screen highlight glare on both monitors
    c.fillStyle = 'rgba(255, 255, 255, 0.06)';
    c.fillRect(mx + 1.5, my + 1.5, mw - 3, 2.2);
    c.fillRect(sx + 1.4, sy + 1.4, sw - 2.8, 2.0);

    // ── Mechanical Keyboard with Coiled Cable & Soft RGB Rim Underglow ──
    if (style === 'techlead' || style === 'backend') {
      // Cute coiled aviator cable curving toward rear spine
      c.strokeStyle = style === 'techlead' ? '#38bdf8' : '#34d399';
      c.lineWidth = 0.85;
      c.beginPath();
      c.moveTo(x + 15, y + 29.2);
      c.quadraticCurveTo(x + 15, y + 25.2, x + 21, y + 25.2);
      c.quadraticCurveTo(x + 25, y + 25.2, x + 25, y + 22.0);
      c.stroke();
    }

    // Soft RGB rim halo
    c.save();
    c.shadowColor = glowHex;
    c.shadowBlur = 3.5;
    this.fillRR(x + 5.5, y + 29.5, 25, 9.8, 2.1, glowHex);
    c.restore();

    const kbBody = style === 'frontend' ? '#f3ece4' : '#1b2630';
    const keyCol = style === 'frontend' ? '#fffaf4' : '#d6e0ea';
    const modCol = style === 'frontend' ? '#fbcfe8' : '#94a3b8';
    this.fillRR(x + 6.3, y + 30.3, 23.4, 8.2, 1.6, kbBody);

    // Sculpted individual rounded keycaps
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 7; col++) {
        const kx = x + 7.5 + col * 3.0;
        const ky = y + 31.4 + row * 2.3;
        const capColor = row === 0 && col === 0 ? glowHex : col === 6 ? modCol : keyCol;
        this.fillRR(kx, ky, 2.2, 1.5, 0.45, capColor);
      }
    }
    // Glowing spacebar & bottom modifiers
    this.fillRR(x + 7.5, y + 36.1, 3.0, 1.4, 0.45, modCol);
    this.fillRR(x + 11.4, y + 36.1, 13.0, 1.4, 0.55, glowHex);
    this.fillRR(x + 25.3, y + 36.1, 3.0, 1.4, 0.45, modCol);

    // ── Sculpted Ergonomic Wireless Mouse ──
    this.drawEllipse(x + 37.8, y + 34.8, 3.3, 4.6, 0, 'rgba(10, 16, 18, 0.35)');
    this.drawEllipse(
      x + 37.5,
      y + 34.4,
      3.1,
      4.4,
      0,
      style === 'frontend' ? '#f8f5ef' : '#263440',
      style === 'frontend' ? '#cbd5e1' : '#475569',
      0.5,
    );
    // Scroll wheel accent
    this.fillRR(x + 37.0, y + 31.4, 1.0, 2.0, 0.5, glowHex);

    // ── Bespoke Desk Personal Trinkets per Developer ──
    if (style === 'techlead') {
      // Steaming porcelain coffee mug (right side)
      this.drawEllipse(x + 46.2, y + 26.8, 3.8, 3.4, 0, 'rgba(10, 16, 18, 0.28)');
      c.strokeStyle = '#f8f4ea';
      c.lineWidth = 1.0;
      c.beginPath();
      c.arc(x + 49.0, y + 26.0, 1.4, -Math.PI * 0.5, Math.PI * 0.5);
      c.stroke();
      this.drawEllipse(x + 45.8, y + 26.0, 3.3, 3.3, 0, '#faf6ee', '#d6cfc0', 0.45);
      this.drawEllipse(x + 45.8, y + 26.0, 2.3, 2.3, 0, '#5a351b');
      this.drawEllipse(x + 45.3, y + 25.4, 0.9, 0.6, -0.4, '#c7925c');

      // Adorable miniature yellow Rubber-Duck Debugger (left side)
      this.drawEllipse(x + 5.2, y + 25.5, 3.4, 1.8, 0, 'rgba(10, 16, 18, 0.26)');
      this.drawEllipse(x + 4.8, y + 24.4, 3.0, 2.2, -0.1, '#facc15');
      this.drawEllipse(x + 5.6, y + 22.0, 2.1, 1.9, 0, '#fde047');
      this.drawEllipse(x + 7.7, y + 22.3, 1.2, 0.7, 0.1, '#f97316'); // orange beak
      this.drawEllipse(x + 6.2, y + 21.6, 0.45, 0.45, 0, '#0f172a'); // glossy eye
      this.drawEllipse(x + 4.2, y + 24.4, 1.5, 0.9, -0.2, '#eab308'); // wing
    } else if (style === 'frontend') {
      // Iced Matcha Latte cup with ice cubes & dark emerald straw (right side)
      this.drawEllipse(x + 46.2, y + 26.8, 3.6, 3.4, 0, 'rgba(10, 16, 18, 0.26)');
      this.drawEllipse(x + 45.8, y + 26.0, 3.2, 3.2, 0, 'rgba(241, 248, 244, 0.85)', '#cbd5e1', 0.45);
      this.drawEllipse(x + 45.8, y + 26.0, 2.5, 2.5, 0, '#84cc16');
      this.drawEllipse(x + 45.2, y + 25.3, 1.2, 1.2, 0, 'rgba(255, 255, 255, 0.58)'); // ice cube
      this.fillRR(x + 46.2, y + 25.6, 1.2, 1.2, 0.3, 'rgba(255, 255, 255, 0.46)');
      // Dark green straw
      c.strokeStyle = '#14532d';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(x + 46.6, y + 25.6);
      c.lineTo(x + 48.6, y + 22.6);
      c.stroke();

      // Fanned pastel sticky notes (left side)
      c.save();
      c.translate(x + 5.2, y + 23.8);
      c.rotate(-0.14);
      this.fillRR(-3.2, -3.0, 6.4, 6.2, 0.7, '#fbcfe8');
      c.rotate(0.26);
      this.fillRR(-2.8, -2.8, 6.4, 6.2, 0.7, '#fef08a');
      c.fillStyle = 'rgba(120, 53, 15, 0.45)';
      c.fillRect(-1.8, -1.2, 4.0, 0.65);
      c.fillRect(-1.8, 0.4, 3.1, 0.65);
      c.restore();
    } else if (style === 'backend') {
      // Sage-glazed ceramic coffee mug (right side)
      this.drawEllipse(x + 46.2, y + 26.8, 3.8, 3.4, 0, 'rgba(10, 16, 18, 0.28)');
      c.strokeStyle = '#a7f3d0';
      c.lineWidth = 1.0;
      c.beginPath();
      c.arc(x + 49.0, y + 26.0, 1.4, -Math.PI * 0.5, Math.PI * 0.5);
      c.stroke();
      this.drawEllipse(x + 45.8, y + 26.0, 3.3, 3.3, 0, '#9be6c3', '#4ea884', 0.45);
      this.drawEllipse(x + 45.8, y + 26.0, 2.3, 2.3, 0, '#4a2c16');

      // Dark-leather architectural notebook & tiny brass pen (left side)
      this.fillRR(x + 2.2, y + 20.5, 6.6, 7.6, 1, '#3b2619');
      this.strokeRR(x + 2.2, y + 20.5, 6.6, 7.6, 1, '#5e402c', 0.45);
      c.fillStyle = '#f4ecd8';
      c.fillRect(x + 8.1, y + 21.3, 0.7, 6.0);
      c.fillStyle = '#1f140d';
      c.fillRect(x + 6.8, y + 20.6, 0.7, 7.4); // elastic strap
      // Brass pen resting diagonally
      c.strokeStyle = PALETTE.brassHi;
      c.lineWidth = 0.9;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x + 3.0, y + 26.6);
      c.lineTo(x + 8.0, y + 21.8);
      c.stroke();
    } else {
      // Cute miniature potted succulent rosette in warm terracotta pot (right side)
      this.drawEllipse(x + 46.2, y + 26.8, 3.8, 3.3, 0, 'rgba(10, 16, 18, 0.28)');
      this.drawEllipse(x + 45.8, y + 25.8, 3.2, 3.2, 0, '#c96b47', '#8f4428', 0.5);
      this.drawEllipse(x + 45.8, y + 25.8, 2.4, 2.4, 0, '#442c1d');
      for (let petal = 0; petal < 6; petal++) {
        const ang = (petal * Math.PI) / 3;
        this.drawEllipse(
          x + 45.8 + Math.cos(ang) * 1.5,
          y + 25.8 + Math.sin(ang) * 1.5,
          1.4,
          0.95,
          ang,
          petal % 2 === 0 ? '#34d399' : '#6ee7b7',
        );
      }
      this.drawEllipse(x + 45.8, y + 25.8, 1.0, 1.0, 0, '#bbf7d0');

      // Cream QA checklist notepad + pastel-pink highlighter (left side)
      this.fillRR(x + 2.0, y + 20.8, 6.4, 7.2, 0.8, '#faf6ec');
      c.fillStyle = '#34d399';
      c.fillRect(x + 2.8, y + 22.2, 1.0, 1.0);
      c.fillRect(x + 2.8, y + 24.1, 1.0, 1.0);
      c.fillStyle = '#94a3b8';
      c.fillRect(x + 4.3, y + 22.4, 3.2, 0.65);
      c.fillRect(x + 4.3, y + 24.3, 3.0, 0.65);
      c.fillRect(x + 4.3, y + 26.1, 2.5, 0.65);
      // Angled pink highlighter
      c.strokeStyle = '#f472b6';
      c.lineWidth = 1.4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x + 8.4, y + 27.6);
      c.lineTo(x + 9.6, y + 21.6);
      c.stroke();
    }
  }

  private paintDeskIsland(rect: Rect, leftStyle: SeatStyle, rightStyle: SeatStyle) {
    const c = this.ctx;
    const { x, y, w, h } = rect;

    // Grounded soft ambient drop shadow onto the Nordic bouclé rug
    this.softShadow(x + 1.5, y + 3, w - 3, h - 1, 5.5, 6.5, 3.8, 'rgba(22, 32, 26, 0.30)');

    // Tapered matte-black architectural desk legs peeking at front corners
    this.fillRR(x + 7.5, y + h - 4.5, 7, 5.2, 1.4, '#162022');
    this.fillRR(x + w - 14.5, y + h - 4.5, 7, 5.2, 1.4, '#162022');

    // Chamfered solid oak lower thickness edge
    this.fillRR(
      x,
      y + 3,
      w,
      h - 3.5,
      5.5,
      this.linGrad(x, y + h - 8, x, y + h, [
        [0, PALETTE.oakDark],
        [1, '#8d6639'],
      ]),
    );

    // Solid Nordic white-oak rounded tabletop surface
    this.fillRR(
      x + 0.5,
      y + 0.5,
      w - 1,
      h - 6.5,
      5.2,
      this.linGrad(x, y, x, y + h - 6, [
        [0, PALETTE.oakLight],
        [0.45, PALETTE.oakMid],
        [1, '#d7b27b'],
      ]),
    );

    // Delicate flowing natural white-oak woodgrain curves
    c.save();
    this.rrPath(x + 0.5, y + 0.5, w - 1, h - 6.5, 5.2);
    c.clip();
    c.strokeStyle = 'rgba(148, 106, 56, 0.13)';
    c.lineWidth = 0.7;
    for (let g = 0; g < 4; g++) {
      const gy = y + 10 + g * 13.5;
      c.beginPath();
      c.moveTo(x + 2, gy);
      c.bezierCurveTo(x + w * 0.33, gy - 1.5, x + w * 0.66, gy + 1.5, x + w - 2, gy);
      c.stroke();
    }
    // Crisp sunlit top-edge rim bevel highlight
    c.fillStyle = 'rgba(255, 251, 240, 0.68)';
    c.fillRect(x + 4, y + 1, w - 8, 1.2);
    c.restore();

    this.strokeRR(x + 0.5, y + 0.5, w - 1, h - 6.5, 5.2, 'rgba(116, 82, 44, 0.36)', 0.7);

    // Brushed matte-black rear cable management spine, grommets & slim LED task-light strip
    this.fillRR(x + 12, y + 2.0, w - 24, 2.6, 1.2, '#1d2a2d');
    this.fillRR(x + 16, y + 2.7, 34, 0.9, 0.45, 'rgba(255, 238, 196, 0.58)');
    this.fillRR(x + w - 50, y + 2.7, 34, 0.9, 0.45, 'rgba(255, 238, 196, 0.58)');
    this.drawEllipse(x + 32, y + 3.3, 1.8, 0.75, 0, '#0f171a');
    this.drawEllipse(x + w - 32, y + 3.3, 1.8, 0.75, 0, '#0f171a');

    // Two bespoke 2× HD developer setups
    this.paintWorkstationSeat(x + 5.5, y + 6.5, leftStyle);
    this.paintWorkstationSeat(x + 69.5, y + 6.5, rightStyle);

    // Slim Scandinavian sage-felt acoustic center divider with satin-brass cap
    this.fillRR(
      x + 62.3,
      y + 6.2,
      3.4,
      47.6,
      1.7,
      this.linGrad(x + 62.3, y, x + 65.7, y, [
        [0, '#8ba491'],
        [0.5, '#b2c7b6'],
        [1, '#6f8776'],
      ]),
    );
    this.fillRR(x + 63.0, y + 26.5, 2.0, 7.0, 0.9, PALETTE.brassHi);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 7. AIRY BOUTIQUE STUDIO WELCOME RUG (REPLACES OLD DARK FUNERAL PLAQUE!)
  // ───────────────────────────────────────────────────────────────────────────
  private paintWelcomeRug() {
    const c = this.ctx;
    const rx = 169;
    const ry = 254;
    const rw = 174;
    const rh = 50;

    // Soft flush shadow onto the sunlit honey-oak chevron walkway (sits flat like real woven textile)
    this.softShadow(rx + 0.8, ry + 1.0, rw - 1.6, rh - 1.2, 11, 3.0, 1.1, 'rgba(42, 32, 20, 0.14)');

    // Delicate hand-knotted warm-cream cotton fringe tassels on left & right edges
    for (let fy = ry + 6; fy <= ry + rh - 6; fy += 3.2) {
      const lenL = 4.6 + ((Math.round(fy) * 7) % 3) * 0.55;
      const lenR = 4.6 + ((Math.round(fy) * 5) % 3) * 0.55;
      c.strokeStyle = 'rgba(72, 54, 34, 0.16)';
      c.lineWidth = 1.25;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(rx + 1, fy + 0.8);
      c.lineTo(rx - lenL, fy + 0.8);
      c.moveTo(rx + rw - 1, fy + 0.8);
      c.lineTo(rx + rw + lenR, fy + 0.8);
      c.stroke();

      c.strokeStyle = Math.round(fy) % 2 === 0 ? '#f1e7d2' : '#e3d5ba';
      c.lineWidth = 1.05;
      c.beginPath();
      c.moveTo(rx + 1, fy);
      c.lineTo(rx - lenL, fy);
      c.moveTo(rx + rw - 1, fy);
      c.lineTo(rx + rw + lenR, fy);
      c.stroke();
    }

    // Refined hand-loomed Botanical Sage-Teal Studio Linen Rug (generous r=11 corners)
    this.fillRR(
      rx,
      ry,
      rw,
      rh,
      11,
      this.radGrad(256, 277, 14, 110, [
        [0, '#427163'],
        [0.58, '#365f53'],
        [1, '#2c4e44'],
      ]),
    );

    // Tactile woven linen crosshatch texture & subtle woven end-band stripes clipped cleanly inside
    c.save();
    this.rrPath(rx, ry, rw, rh, 11);
    c.clip();
    c.fillStyle = 'rgba(255, 250, 238, 0.045)';
    for (let ty = ry + 2; ty < ry + rh; ty += 3) {
      c.fillRect(rx, ty, rw, 1);
    }
    c.fillStyle = 'rgba(14, 28, 24, 0.055)';
    for (let tx = rx + 4; tx < rx + rw; tx += 6) {
      c.fillRect(tx, ry, 1, rh);
    }
    // Delicate hand-loomed cream end-weave stripes near left & right fringe edges
    c.fillStyle = 'rgba(238, 228, 204, 0.16)';
    c.fillRect(rx + 9.5, ry + 2, 1.4, rh - 4);
    c.fillRect(rx + 12.2, ry + 2, 0.8, rh - 4);
    c.fillRect(rx + rw - 10.9, ry + 2, 1.4, rh - 4);
    c.fillRect(rx + rw - 13.0, ry + 2, 0.8, rh - 4);
    c.restore();

    // Subtle whipped hem outer edge & hairline antique-gold inset frame
    this.strokeRR(rx + 0.6, ry + 0.6, rw - 1.2, rh - 1.2, 10.6, 'rgba(202, 224, 210, 0.28)', 0.85);
    this.strokeRR(rx + 5.2, ry + 5.2, rw - 10.4, rh - 10.4, 7.6, 'rgba(226, 194, 122, 0.52)', 0.75);
    c.save();
    c.setLineDash([2.2, 2.2]);
    this.strokeRR(rx + 8.0, ry + 8.0, rw - 16.0, rh - 16.0, 5.8, 'rgba(232, 244, 234, 0.24)', 0.55);
    c.restore();

    // Minimalist woven studio diamond-leaf accent emblems on left & right wings
    // (Leaves center completely serene & unobstructed for 'VietProDev' & 'Không gian làm việc chung')
    for (const ex of [rx + 17.5, rx + rw - 17.5]) {
      const ey = ry + rh / 2;
      c.strokeStyle = 'rgba(234, 206, 142, 0.55)';
      c.lineWidth = 0.75;
      c.beginPath();
      c.moveTo(ex, ey - 4.2);
      c.lineTo(ex + 3.6, ey);
      c.lineTo(ex, ey + 4.2);
      c.lineTo(ex - 3.6, ey);
      c.closePath();
      c.stroke();
      this.drawEllipse(ex, ey, 1.2, 1.2, 0, 'rgba(245, 223, 156, 0.65)');
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 8. SOUTH WALL, SCANDINAVIAN FLUTED-OAK BENCHES & ENTRANCE THRESHOLD MAT
  // ───────────────────────────────────────────────────────────────────────────
  private paintSouthWallAndLounge() {
    const c = this.ctx;
    const { w } = this;

    // Matte dark-forest architectural foreground wall (x=0..192 and x=320..512, y=320..352)
    for (const [sx, sw] of [
      [0, 192],
      [320, w - 320],
    ] as const) {
      c.fillStyle = this.linGrad(0, 320, 0, 352, [
        [0, '#1f3b31'],
        [0.45, '#172e26'],
        [1, '#10201a'],
      ]);
      c.fillRect(sx, 320, sw, 32);

      // Gleaming satin brushed-brass architectural coping strip along top edge
      c.fillStyle = this.linGrad(sx, 320, sx + sw, 320, [
        [0, PALETTE.brassDark],
        [0.35, PALETTE.brassHi],
        [0.7, PALETTE.brass],
        [1, PALETTE.brassDark],
      ]);
      c.fillRect(sx + (sx === 0 ? 4 : 0), 320.2, sw - 4, 1.3);
      c.fillStyle = 'rgba(216, 227, 210, 0.22)';
      c.fillRect(sx + (sx === 0 ? 4 : 0), 322.2, sw - 4, 0.75);
      // Lower architectural base bevel
      c.fillStyle = '#0c1814';
      c.fillRect(sx, 347.5, sw, 4.5);
    }

    // Twin Scandinavian Fluted-Oak Waiting Benches (x=44..164 & x=348..468, y=324..345)
    for (const [idx, bx] of [44, 348].entries()) {
      const by = 324.5;
      const bw = 120;
      const bh = 20.5;

      // Grounded lounge shadow
      this.softShadow(bx + 1, by + 2, bw - 2, bh - 1, 5, 4, 2, 'rgba(6, 14, 11, 0.45)');

      // Sculpted rounded honey-oak bench frame
      this.fillRR(
        bx,
        by,
        bw,
        bh,
        5,
        this.linGrad(bx, by, bx, by + bh, [
          [0, '#c89e68'],
          [0.55, '#9d7444'],
          [1, '#6f4f2c'],
        ]),
      );

      // Fine vertical Scandinavian fluted oak slats along front apron
      c.save();
      this.rrPath(bx + 1, by + 13.5, bw - 2, 6.2, 2.5);
      c.clip();
      for (let fx = bx + 3; fx < bx + bw - 2; fx += 3.2) {
        c.fillStyle = 'rgba(60, 38, 18, 0.34)';
        c.fillRect(fx, by + 13.5, 0.9, 6.5);
        c.fillStyle = 'rgba(255, 232, 198, 0.16)';
        c.fillRect(fx + 1.0, by + 13.5, 0.7, 6.5);
      }
      c.restore();

      // 3 plump rounded cream-sage bouclé upholstered seat cushions
      for (let i = 0; i < 3; i++) {
        const cx = bx + 4 + i * 37.8;
        const cy = by + 2.0;
        const cw = 36.2;
        const ch = 12.2;
        this.fillRR(
          cx,
          cy,
          cw,
          ch,
          4.2,
          this.linGrad(cx, cy, cx, cy + ch, [
            [0, '#ede7d8'],
            [0.45, '#d5dfd0'],
            [1, '#aec2ae'],
          ]),
        );
        this.strokeRR(cx + 0.3, cy + 0.3, cw - 0.6, ch - 0.6, 3.9, 'rgba(92, 118, 100, 0.38)', 0.55);
        // Plump top highlight & subtle tailored upholstery seam
        this.fillRR(cx + 3.5, cy + 1.2, cw - 7, 1.4, 0.7, 'rgba(255, 254, 248, 0.62)');
        this.fillRR(cx + cw / 2 - 3.5, cy + ch * 0.56, 7, 0.7, 0.35, 'rgba(84, 110, 92, 0.26)');
        this.fillRR(cx + cw / 2 - 3.5, cy + ch * 0.56 + 0.7, 7, 0.5, 0.25, 'rgba(255, 254, 248, 0.40)');
      }

      // Cozy accent throw pillows & tiny open tech magazine!
      if (idx === 0) {
        // Warm terracotta throw pillow tilted at left end
        c.save();
        c.translate(bx + 12.5, by + 7.5);
        c.rotate(-0.18);
        this.fillRR(-7.2, -5.0, 14.4, 10.0, 3.6, '#d06c4b');
        this.fillRR(-5.5, -3.6, 10.5, 2.2, 1.1, 'rgba(255, 224, 206, 0.32)');
        this.strokeRR(-7.2, -5.0, 14.4, 10.0, 3.6, '#9a472c', 0.55);
        c.restore();

        // Tiny open architectural/tech magazine resting casually on right cushion
        c.save();
        c.translate(bx + 99, by + 8.0);
        c.rotate(0.11);
        this.fillRR(-7.2, -4.4, 14.4, 8.8, 0.8, '#faf7f0');
        this.strokeRR(-7.2, -4.4, 14.4, 8.8, 0.8, 'rgba(68, 78, 72, 0.35)', 0.45);
        c.fillStyle = '#cbd5e1';
        c.fillRect(-0.3, -4.2, 0.6, 8.4); // spine crease
        this.fillRR(-5.8, -3.0, 4.4, 3.2, 0.4, '#38bdf8'); // photo thumbnail
        c.fillStyle = '#64748b';
        c.fillRect(-5.8, 1.2, 4.2, 0.7);
        c.fillRect(-5.8, 2.6, 3.2, 0.7);
        c.fillRect(1.2, -2.8, 4.6, 0.7);
        c.fillRect(1.2, -1.2, 4.0, 0.7);
        c.fillRect(1.2, 0.4, 4.4, 0.7);
        this.fillRR(1.2, 1.8, 4.4, 1.8, 0.3, '#34d399');
        c.restore();
      } else {
        // Deep sage-teal bolster pillow on left + warm mustard-ochre pillow on right
        c.save();
        c.translate(bx + 12.0, by + 7.6);
        c.rotate(0.14);
        this.fillRR(-6.8, -4.6, 13.6, 9.2, 3.5, '#356658');
        this.fillRR(-5.0, -3.2, 9.5, 1.8, 0.9, 'rgba(202, 236, 222, 0.25)');
        this.strokeRR(-6.8, -4.6, 13.6, 9.2, 3.5, '#20453a', 0.55);
        c.restore();

        c.save();
        c.translate(bx + bw - 12.5, by + 7.5);
        c.rotate(0.16);
        this.fillRR(-7.2, -5.0, 14.4, 10.0, 3.6, '#dfa438');
        this.fillRR(-5.4, -3.6, 10.2, 2.0, 1.0, 'rgba(255, 246, 214, 0.38)');
        this.strokeRR(-7.2, -5.0, 14.4, 10.0, 3.6, '#a4721c', 0.55);
        c.restore();
      }
    }

    // Sleek Dark-Slate & Brushed-Brass Entrance Threshold Mat (x=196..316, y=321..350)
    // Cleanly frames '↓  THỊ TRẤN' centered at (256, 335.5)
    this.softShadow(197, 322, 118, 28, 5, 3.5, 1.2, 'rgba(18, 24, 20, 0.26)');
    this.fillRR(
      196,
      321,
      120,
      29,
      5.2,
      this.linGrad(196, 321, 196, 350, [
        [0, '#233a33'],
        [0.5, '#192b25'],
        [1, '#12201b'],
      ]),
    );
    // Subtle ribbed architectural coir texture
    c.save();
    this.rrPath(196, 321, 120, 29, 5.2);
    c.clip();
    c.fillStyle = 'rgba(255, 255, 255, 0.032)';
    for (let my = 323; my < 349; my += 2.5) {
      c.fillRect(197, my, 118, 0.8);
    }
    c.restore();
    // Sleek slim brushed-brass inlaid metallic frame
    this.strokeRR(
      199.5,
      324.2,
      113,
      22.6,
      3.4,
      this.linGrad(199, 324, 313, 347, [
        [0, PALETTE.brass],
        [0.5, PALETTE.brassHi],
        [1, PALETTE.brassDark],
      ]),
      0.9,
    );
    this.strokeRR(202, 326.6, 108, 17.8, 2.4, 'rgba(176, 204, 186, 0.22)', 0.55);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 9. SUBTLE ARCHITECTURAL OVERHEAD STUDIO LIGHTING POOLS
  // ───────────────────────────────────────────────────────────────────────────
  private paintStudioLightingPolish() {
    const c = this.ctx;
    // Soft warm overhead pendant light pools over both workstation islands & coffee bar
    const pools: [number, number, number, string][] = [
      [160, 162, 86, 'rgba(255, 244, 214, 0.10)'],
      [352, 162, 86, 'rgba(255, 244, 214, 0.10)'],
      [448, 36, 46, 'rgba(255, 232, 174, 0.14)'],
      [256, 278, 76, 'rgba(255, 246, 224, 0.06)'],
    ];
    for (const [px, py, radius, col] of pools) {
      c.fillStyle = this.radGrad(px, py, 6, radius, [
        [0, col],
        [1, 'rgba(255, 244, 214, 0)'],
      ]);
      c.beginPath();
      c.arc(px, py, radius, 0, Math.PI * 2);
      c.fill();
    }
  }

  paint(): HTMLCanvasElement {
    this.paintFloor();
    this.paintBackWall();
    this.paintSconce(98);
    this.paintSconce(412);
    this.paintFeatureSign();
    this.paintSprintBoard();
    this.paintServerRack();
    this.paintCoffeeBar();

    this.paintSideWallsAndWindows();

    // Plush woven Nordic bouclé studio rugs under both workstation islands
    this.paintBoucleRug(82, 118, 156, 126);
    this.paintBoucleRug(274, 118, 156, 126);

    // Golden afternoon sunbeams gracefully illuminating the oak floor & rug edges
    this.paintSunlightBeams();

    // Two bespoke solid-oak workstation islands (aligned 1:1 with COMPANY_DESKS)
    if (COMPANY_DESKS[0]) this.paintDeskIsland(COMPANY_DESKS[0], 'techlead', 'frontend');
    if (COMPANY_DESKS[1]) this.paintDeskIsland(COMPANY_DESKS[1], 'backend', 'qa');

    // Center aisle SEV-1 DevOps Console + subtle flush floor beacon (NO yellow dashed line!)
    this.paintSev1FocalStation();

    // Airy woven botanical sage-teal boutique studio welcome rug
    this.paintWelcomeRug();

    // South foreground architectural wall, Scandinavian fluted-oak benches & entrance threshold mat
    this.paintSouthWallAndLounge();

    // Lush organic hand-shaded botanical studio plants in side wall niches
    this.paintMonsteraPlant(3, 192, '#f5efe2', '#dfd5c0');
    this.paintSnakePlant(5, 266);
    this.paintFiddleLeafPlant(this.w - 27, 188);
    this.paintMonsteraPlant(this.w - 29, 254, '#f5efe2', '#dfd5c0');

    // Final architectural studio warm pendant lighting polish
    this.paintStudioLightingPolish();

    return this.canvas;
  }
}

export function paintOfficeInterior(): HTMLCanvasElement {
  return new StudioPainter(COMPANY_COLS * TILE, COMPANY_ROWS * TILE).paint();
}
