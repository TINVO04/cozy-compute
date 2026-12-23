import type Phaser from 'phaser';

export type NameTagKind = 'self' | 'peer' | 'status' | 'prompt';
const LOOK: Record<NameTagKind, { back: string; edge: string; ink: string; size: number }> = {
  self: { back: 'rgba(34, 28, 46, 0.78)', edge: 'rgba(250, 204, 110, 0.95)', ink: '#ffe7a8', size: 7 },
  peer: { back: 'rgba(34, 28, 46, 0.62)', edge: 'rgba(255, 253, 250, 0.22)', ink: '#fffdfa', size: 7 },
  prompt: { back: 'rgba(34, 28, 46, 0.92)', edge: 'rgba(143, 192, 196, 0.95)', ink: '#fffdfa', size: 7.5 },
  status: { back: 'rgba(255, 253, 250, 0.92)', edge: 'rgba(34, 28, 46, 0.18)', ink: '#282136', size: 6.5 },
};
/** Dots per world pixel, so letters stay sharp at the closest zoom. */
const FINE = 6;
const MAX_WIDTH = 104;
let made = 0;

/** A small rounded tag above a head. It hugs its text, so it never hides the neighbours. */
export function createNameTag(
  scene: Phaser.Scene,
  text: string,
  kind: NameTagKind,
  y: number,
): Phaser.GameObjects.Image {
  const { back, edge, ink, size } = LOOK[kind];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `650 ${size * FINE}px "Inter Variable", Inter, system-ui, sans-serif`;
  ctx.font = font;
  const wide = (s: string) => ctx.measureText(s).width / FINE;
  let shown = text;
  if (wide(shown) > MAX_WIDTH) {
    const letters = [...text];
    while (letters.length > 1 && wide(`${letters.join('')}…`) > MAX_WIDTH) letters.pop();
    shown = `${letters.join('').trimEnd()}…`;
  }
  const w = Math.ceil(wide(shown) + 9);
  const h = Math.ceil(size + 4.5);
  canvas.width = w * FINE;
  canvas.height = h * FINE;
  ctx.scale(FINE, FINE);
  ctx.beginPath();
  ctx.roundRect(0.4, 0.4, w - 0.8, h - 0.8, (h - 0.8) / 2);
  ctx.fillStyle = back;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.font = font.replace(`${size * FINE}px`, `${size}px`);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(shown, w / 2, h / 2 + 0.4);

  const key = `name-tag:${++made}`;
  // Letters are not pixel art: let them scale smoothly (0 is Phaser's LINEAR).
  scene.textures.addCanvas(key, canvas)?.setFilter(0);
  const tag = scene.add
    .image(0, y, key)
    .setOrigin(0.5, 1)
    .setScale(1 / FINE);
  tag.once('destroy', () => scene.textures?.exists(key) && scene.textures.remove(key));
  return tag;
}
