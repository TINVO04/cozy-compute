/** The fishing rod carried across the back, drawn pixel by pixel at the characters' own size. */
import { getRodVisualColors } from '@cozy/game-data';
import type Phaser from 'phaser';
import { projectBodyPoint, type BodyPoint } from './body-space';
import { shade } from './pixel';

/** Where the two ends sit against the body: butt by the left hip, tip over the right shoulder. */
const BUTT: BodyPoint = { side: -9, front: -6, y: -12 };
const TIP: BodyPoint = { side: 11, front: -15, y: -68 };
const INK = '#2a2438';

export interface SlungRod {
  key: string;
  /** Top-left of the texture and the rod tip, from the character's ground point. */
  x: number;
  y: number;
  tipX: number;
  tipY: number;
}

/** Builds (once) the rod seen from one side. Facing: 0 down, 1 left, 2 right, 3 up. */
export function ensureSlungRodTexture(scene: Phaser.Scene, rodId: string, dir: number): SlungRod {
  const a = projectBodyPoint(BUTT, dir);
  const b = projectBodyPoint(TIP, dir);
  const pad = 4;
  const x = Math.min(a.x, b.x) - pad;
  const y = b.y - pad;
  const rod = { key: `rod:slung:${rodId}:${dir}`, x, y, tipX: b.x, tipY: b.y };
  if (scene.textures.exists(rod.key)) return rod;

  const canvas = document.createElement('canvas');
  canvas.width = Math.abs(b.x - a.x) + pad * 2 + 1;
  canvas.height = a.y - b.y + pad * 2 + 1;
  const ctx = canvas.getContext('2d')!;
  const colors = getRodVisualColors(rodId);
  const steps = a.y - b.y;
  const lean = Math.sign(b.x - a.x) || 1;
  /** Column of the shaft on one row; it bows gently towards the tip like a real blank. */
  const column = (i: number) => {
    const t = i / steps;
    return Math.round(a.x + (b.x - a.x) * (t + 0.16 * t * (t - 1))) - x;
  };
  const dot = (px: number, py: number, color: string, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(px, py, w, h);
  };
  const bottom = a.y - y;
  // Ink first, so every later pixel sits on a clean outline.
  for (let i = 0; i <= steps; i++) {
    const half = i < steps * 0.34 ? 2 : 1;
    dot(column(i) - half, bottom - i, INK, half * 2 + 1);
  }
  // The line runs from the reel to the tip, just off the shaft.
  for (let i = Math.round(steps * 0.3); i < steps; i++)
    if (i % 2) dot(column(i) + lean * -2, bottom - i, 'rgba(255, 255, 255, 0.5)');
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = column(i);
    const row = bottom - i;
    if (t < 0.3) {
      // Cork grip between two dark collars.
      const collar = t < 0.03 || t > 0.27;
      dot(cx - 1, row, collar ? shade(colors.body, -0.35) : '#e2bd86');
      dot(cx, row, collar ? shade(colors.body, -0.2) : i % 4 === 0 ? '#a97a45' : '#c99a60');
      dot(cx + 1, row, collar ? shade(colors.body, -0.45) : '#a97a45');
    } else {
      const wrap = [0.44, 0.6, 0.76, 0.9].some((at) => Math.abs(t - at) < 0.018);
      dot(cx, row, wrap ? colors.accent : t > 0.94 ? shade(colors.body, 0.45) : colors.body);
      if (t < 0.7) dot(cx - 1, row, wrap ? colors.accent : shade(colors.body, 0.35));
    }
  }
  // Reel under the grip.
  const reelRow = bottom - Math.round(steps * 0.32);
  const reelX = column(Math.round(steps * 0.32)) - lean * 3;
  dot(reelX - 2, reelRow - 2, INK, 5, 5);
  dot(reelX - 1, reelRow - 1, colors.reel, 3, 3);
  dot(reelX - 1, reelRow - 1, shade(colors.reel, 0.5));
  // Tip eyelet.
  dot(column(steps), bottom - steps - 1, colors.glow ?? '#f8fafc');
  scene.textures.addCanvas(rod.key, canvas);
  return rod;
}

/** Colours of the pack's fishing sheets, by what they draw. */
const PACK_SHAFT: Record<string, number> = { '104,68,21': -0.45, '152,106,32': -0.12, '183,140,65': 0.25 };
const PACK_REEL: Record<string, number> = { '77,74,93': -0.35, '114,107,126': 0, '134,126,127': 0.3 };
/** Swing blur. The pack paints it solid, which reads as a brown stain across the face. */
const PACK_BLUR = new Set(['170,133,80', '183,153,106', '143,80,48']);
/** Atlas columns that hold the swing; elsewhere those tones belong to the rod itself. */
const BLUR_COLUMNS = new Set([4, 10, 11, 12]);
const BLUR_ALPHA = 70;

/** Recolours the rod held while fishing to match the equipped one, and lets the blur show through. */
export function dyeHeldRod(data: Uint8ClampedArray, width: number, cell: number, rodId: string): void {
  const colors = getRodVisualColors(rodId);
  const cache = new Map<string, [number, number, number] | null>();
  const swatch = (key: string) => {
    let rgb = cache.get(key);
    if (rgb === undefined) {
      const hex =
        key in PACK_SHAFT
          ? shade(colors.body, PACK_SHAFT[key]!)
          : key in PACK_REEL
            ? shade(colors.reel, PACK_REEL[key]!)
            : null;
      const n = hex ? Number.parseInt(hex.slice(1), 16) : 0;
      rgb = hex ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : null;
      cache.set(key, rgb);
    }
    return rgb;
  };
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    const column = Math.floor(((i / 4) % width) / cell);
    // The cork grip shares one of the blur tones, so a grip pixel is told apart by its dark edge.
    if (PACK_BLUR.has(key) && BLUR_COLUMNS.has(column) && !(key === '143,80,48' && hasInk(data, i, width))) {
      data[i + 3] = BLUR_ALPHA;
      continue;
    }
    const rgb = swatch(key);
    if (rgb) data.set(rgb, i);
  }
}

const hasInk = (data: Uint8ClampedArray, i: number, width: number) =>
  [i - 4, i + 4, i - width * 4, i + width * 4].some((n) => data[n + 3] && data[n]! < 60 && data[n + 1]! < 40);
