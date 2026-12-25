import type Phaser from 'phaser';
import { paintMagicOrb } from './chibi';

/** Baked at 2x and shown at half size so the ring and glow stay smooth on the pixel-art stage. */
export const ORB_TEXTURE_SCALE = 2;
/** The same shrink the portrait applied to chibi-space art to match the body in the world. */
const CHIBI_TO_WORLD = 0.62;

function bake(
  scene: Phaser.Scene,
  key: string,
  size: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = size * ORB_TEXTURE_SCALE;
  canvas.height = size * ORB_TEXTURE_SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(CHIBI_TO_WORLD * ORB_TEXTURE_SCALE, CHIBI_TO_WORLD * ORB_TEXTURE_SCALE);
  paint(ctx);
  scene.textures.addCanvas(key, canvas);
  return key;
}

export const ensureOrbTexture = (scene: Phaser.Scene) =>
  bake(scene, 'fx:magic-orb', 40, (ctx) => paintMagicOrb(ctx, 0, 0));

/** A round glow with a bright core: at this size wings only turned the firefly into a green cube. */
export function ensureFireflyTexture(scene: Phaser.Scene): string {
  const key = 'fx:firefly';
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 15;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(7.5, 7.5, 1, 7.5, 7.5, 7);
  glow.addColorStop(0, 'rgba(240, 255, 150, 0.75)');
  glow.addColorStop(0.45, 'rgba(180, 240, 90, 0.28)');
  glow.addColorStop(1, 'rgba(160, 230, 80, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 15, 15);
  ctx.fillStyle = '#e9ff8f';
  ctx.fillRect(6, 7, 3, 1);
  ctx.fillRect(7, 6, 1, 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 7, 1, 1);
  scene.textures.addCanvas(key, canvas);
  return key;
}
