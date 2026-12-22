import type Phaser from 'phaser';
import { paintFirefly, paintMagicOrb } from './chibi';

/** Baked at 2x and shown at half size so the ring and glow stay smooth on the pixel-art stage. */
export const ORB_TEXTURE_SCALE = 2;
/** The same shrink the portrait applied to chibi-space art to match the LPC body. */
const CHIBI_TO_LPC = 0.62;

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
  ctx.scale(CHIBI_TO_LPC * ORB_TEXTURE_SCALE, CHIBI_TO_LPC * ORB_TEXTURE_SCALE);
  paint(ctx);
  scene.textures.addCanvas(key, canvas);
  return key;
}

export const ensureOrbTexture = (scene: Phaser.Scene) =>
  bake(scene, 'fx:magic-orb', 40, (ctx) => paintMagicOrb(ctx, 0, 0));

export const ensureFireflyTexture = (scene: Phaser.Scene) =>
  bake(scene, 'fx:firefly', 24, (ctx) => paintFirefly(ctx, 0, 0, 0.3));
