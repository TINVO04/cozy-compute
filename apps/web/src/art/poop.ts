import type Phaser from 'phaser';

/**
 * Task 36 — pixel-art poop assets.
 *
 * Three bespoke sprites power "đi vệ sinh tại chỗ":
 *  - the persistent pile dropped on the map (stays forever, until someone cleans it),
 *  - the brown skid smear a soiled player drags behind them while walking,
 *  - the little stain on the back of the player's pants while `isSoiled` is on.
 *
 * Every painter is a plain 2D-canvas function so it can be asserted in unit tests with a recording
 * context; the `ensure*` helpers only register the finished canvas as a Phaser texture once.
 */

export const POOP_PILE_KEY = 'coop:poop-pile';
export const POOP_SKID_KEY = 'coop:poop-skid';
export const SOILED_STAIN_KEY = 'coop:soiled-stain';

/** Pile sprite size in pixels (1:1 with the world, no scaling). */
export const POOP_PILE_W = 26;
export const POOP_PILE_H = 28;
/** Skid smear sprite size. */
export const POOP_SKID_W = 26;
export const POOP_SKID_H = 12;
/** Soiled-pants stain sprite size. */
export const SOILED_STAIN_W = 14;
export const SOILED_STAIN_H = 12;

export const POOP_PALETTE = {
  outline: '#3f2412',
  dark: '#5a3419',
  body: '#7c4a22',
  light: '#9d6533',
  shine: '#bd874f',
  green: '#74b544',
  greenDark: '#3f7a24',
  corn: '#f4d35e',
  shadow: 'rgba(40, 26, 12, 0.26)',
} as const;

/** Single pixel-block fill on integer coordinates (keeps the 1:1 pixel grid crisp). */
function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Filled ellipse drawn row by row, the classic pixel-art way (no anti-aliasing). */
function blob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
): void {
  const radY = Math.max(1, Math.round(ry));
  const radX = Math.max(0, rx);
  for (let dy = -radY; dy <= radY; dy++) {
    const t = dy / radY;
    const dx = Math.round(radX * Math.sqrt(Math.max(0, 1 - t * t)));
    px(ctx, fill, cx - dx, cy + dy, dx * 2 + 1, 1);
  }
}

/** A soft ground shadow under a sprite. */
function groundShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.fillStyle = POOP_PALETTE.shadow;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Paints the coiled cartoon pile: three stacked tiers with a dark outline, a warm body, a light
 * top-left highlight and a few green stink wisps. Origin is the top-left of the 26x28 canvas.
 */
export function paintPoopPile(ctx: CanvasRenderingContext2D, ox = 0, oy = 0): void {
  const cx = ox + POOP_PILE_W / 2;
  const baseY = oy + POOP_PILE_H - 2;

  groundShadow(ctx, cx, baseY + 1, 11, 3);

  // Bottom → top so each new tier's outline cuts a darker seam across the one below it.
  const tiers: Array<{ cx: number; cy: number; rx: number; ry: number }> = [
    { cx, cy: baseY - 6, rx: 10, ry: 6 },
    { cx: cx + 0.5, cy: baseY - 12, rx: 7.5, ry: 4.5 },
    { cx: cx - 0.5, cy: baseY - 17, rx: 4.5, ry: 3.2 },
  ];
  for (const t of tiers) {
    blob(ctx, t.cx, t.cy, t.rx + 1, t.ry + 1, POOP_PALETTE.outline);
    blob(ctx, t.cx, t.cy, t.rx, t.ry, POOP_PALETTE.body);
    blob(ctx, t.cx - t.rx * 0.35, t.cy - t.ry * 0.4, t.rx * 0.34, t.ry * 0.4, POOP_PALETTE.light);
    blob(ctx, t.cx - t.rx * 0.4, t.cy - t.ry * 0.5, t.rx * 0.16, t.ry * 0.22, POOP_PALETTE.shine);
  }

  // Curled tip.
  blob(ctx, cx, oy + 6, 3.2, 2.4, POOP_PALETTE.outline);
  blob(ctx, cx, oy + 6, 2.2, 1.6, POOP_PALETTE.body);
  px(ctx, POOP_PALETTE.light, cx - 1, oy + 5, 2, 1);

  // Comic garnish: a kernel of corn and a couple of dark cracks.
  px(ctx, POOP_PALETTE.corn, cx - 5, baseY - 7, 2, 1);
  px(ctx, POOP_PALETTE.corn, cx - 4, baseY - 6, 1, 1);
  px(ctx, POOP_PALETTE.dark, cx + 3, baseY - 5, 4, 1);
  px(ctx, POOP_PALETTE.dark, cx - 6, baseY - 12, 3, 1);

  // Green stink wisps rising from the crown.
  const wisp = (x: number, topY: number) => {
    px(ctx, POOP_PALETTE.green, x, topY + 5, 2, 1);
    px(ctx, POOP_PALETTE.greenDark, x - 1, topY + 4, 2, 1);
    px(ctx, POOP_PALETTE.green, x + 1, topY + 3, 2, 1);
    px(ctx, POOP_PALETTE.green, x, topY + 2, 2, 1);
    px(ctx, POOP_PALETTE.greenDark, x - 1, topY + 1, 2, 1);
    px(ctx, POOP_PALETTE.green, x, topY, 2, 1);
  };
  wisp(Math.round(cx) - 7, oy + 1);
  wisp(Math.round(cx) + 1, oy);
  wisp(Math.round(cx) + 6, oy + 2);
}

/**
 * Paints an elongated brown smear: the ground skid a soiled player leaves behind. Origin is the
 * top-left of the 26x12 canvas.
 */
export function paintPoopSkid(ctx: CanvasRenderingContext2D, ox = 0, oy = 0): void {
  const cx = ox + POOP_SKID_W / 2;
  const cy = oy + 7;

  px(ctx, POOP_PALETTE.shadow, ox + 3, cy + 2, POOP_SKID_W - 6, 2);

  blob(ctx, cx, cy, 11, 4, POOP_PALETTE.outline);
  blob(ctx, cx, cy, 10, 3.2, POOP_PALETTE.body);
  blob(ctx, cx - 1.5, cy - 0.8, 7, 1.6, POOP_PALETTE.light);

  // Longitudinal drag streaks give the smear its "vẹt" texture.
  px(ctx, POOP_PALETTE.dark, ox + 5, cy - 1, 12, 1);
  px(ctx, POOP_PALETTE.dark, ox + 8, cy + 2, 9, 1);
  px(ctx, POOP_PALETTE.outline, ox + 12, cy, 1, 1);

  // Flicked droplets at both tips.
  blob(ctx, ox + 2, oy + 9, 1.6, 1.2, POOP_PALETTE.body);
  blob(ctx, ox + POOP_SKID_W - 2, oy + 9, 1.4, 1.1, POOP_PALETTE.body);
  px(ctx, POOP_PALETTE.body, ox + 1, oy + 4, 2, 1);
  px(ctx, POOP_PALETTE.body, ox + POOP_SKID_W - 3, oy + 5, 2, 1);
}

/** Paints the small wet stain worn on the back of the pants while soiled (14x12). */
export function paintSoiledStain(ctx: CanvasRenderingContext2D, ox = 0, oy = 0): void {
  const cx = ox + SOILED_STAIN_W / 2;
  const cy = oy + 5;

  blob(ctx, cx, cy, 5, 4, POOP_PALETTE.outline);
  blob(ctx, cx, cy, 4, 3, POOP_PALETTE.body);
  blob(ctx, cx - 1.2, cy - 0.8, 2, 1.2, POOP_PALETTE.light);

  // Drips running down the leg.
  px(ctx, POOP_PALETTE.outline, cx - 4, cy + 3, 2, 4);
  px(ctx, POOP_PALETTE.body, cx - 4, cy + 3, 1, 3);
  px(ctx, POOP_PALETTE.outline, cx + 2, cy + 3, 2, 3);
  px(ctx, POOP_PALETTE.body, cx + 2, cy + 3, 1, 2);
  px(ctx, POOP_PALETTE.dark, cx - 1, cy + 4, 2, 1);
}

function canvasFor(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  return canvas;
}

/** Registers the persistent-pile texture on the scene (idempotent). */
export function ensurePoopPileTexture(scene: Phaser.Scene): string {
  if (!scene.textures.exists(POOP_PILE_KEY)) {
    scene.textures.addCanvas(POOP_PILE_KEY, canvasFor(POOP_PILE_W, POOP_PILE_H, paintPoopPile));
  }
  return POOP_PILE_KEY;
}

/** Registers the skid-smear texture on the scene (idempotent). */
export function ensurePoopSkidTexture(scene: Phaser.Scene): string {
  if (!scene.textures.exists(POOP_SKID_KEY)) {
    scene.textures.addCanvas(POOP_SKID_KEY, canvasFor(POOP_SKID_W, POOP_SKID_H, paintPoopSkid));
  }
  return POOP_SKID_KEY;
}

/** Registers the soiled-pants stain texture on the scene (idempotent). */
export function ensureSoiledStainTexture(scene: Phaser.Scene): string {
  if (!scene.textures.exists(SOILED_STAIN_KEY)) {
    scene.textures.addCanvas(SOILED_STAIN_KEY, canvasFor(SOILED_STAIN_W, SOILED_STAIN_H, paintSoiledStain));
  }
  return SOILED_STAIN_KEY;
}
