/** Baked one-shot effects (see `tools/pixelfx-bake.mjs`), played as ordinary sprite animations. */
import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import SHEETS from './pixel-fx-sheets.json';

export type PixelFxName = keyof typeof SHEETS;

const keyOf = (name: PixelFxName) => `pixelfx:${name}`;
/** The effects are drawn round someone whose middle is this far above their feet. */
const BODY_MIDDLE = 28;

/** Call from `preload()` in every scene that can play them. */
export function preloadPixelFx(scene: Phaser.Scene) {
  for (const name of Object.keys(SHEETS) as PixelFxName[]) {
    if (scene.textures.exists(keyOf(name))) continue;
    const { w, h } = SHEETS[name];
    scene.load.spritesheet(keyOf(name), `/fx/${name}.png`, { frameWidth: w, frameHeight: h });
  }
}

export interface PixelFxOptions {
  x: number;
  y: number;
  depth: number;
  /** `0xRRGGBB`; only the grey sheets are meant to be tinted. */
  tint?: number;
  flipX?: boolean;
  /** Radians, turning round the middle of the body. */
  angle?: number;
  /** `(x, y)` is where the effect touches the ground instead of the middle of the body. */
  ground?: boolean;
}

/** Plays one effect and removes it afterwards. Does nothing under reduced motion. */
export function playPixelFx(scene: Phaser.Scene, name: PixelFxName, o: PixelFxOptions) {
  const key = keyOf(name);
  if (useUi.getState().reducedMotion || !scene.textures.exists(key)) return;
  const sheet = SHEETS[name];
  if (!scene.anims.exists(key)) {
    const frames = scene.anims.generateFrameNumbers(key, { start: 0, end: sheet.frames - 1 });
    scene.anims.create({ key, frames, frameRate: sheet.fps });
  }
  const originX = o.flipX ? 1 - sheet.originX : sheet.originX;
  const originY = sheet.originY - (o.ground ? 0 : BODY_MIDDLE / sheet.h);
  const sprite = scene.add
    .sprite(Math.round(o.x), Math.round(o.y), key, 0)
    .setOrigin(originX, originY)
    .setDepth(o.depth)
    .setFlipX(o.flipX ?? false)
    .setRotation(o.angle ?? 0);
  if (o.tint !== undefined) sprite.setTint(o.tint);
  sprite.once('animationcomplete', () => sprite.destroy());
  sprite.play(key);
}
