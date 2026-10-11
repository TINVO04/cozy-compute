import type { Appearance } from '@cozy/game-data';
import type Phaser from 'phaser';
import { appearanceKey, AV_FRAME_H, AV_FRAME_W, AV_H, AV_SCALE, avatarSheet, type Dir } from '../art/avatar';
import { drawChibiAvatar } from '../art/chibi';
import { ensureLpcAvatarTexture, LPC_FRAME_H } from '../art/lpc-avatar';

/** Registers (once) an ultra-crisp 2D HD Chibi canvas spritesheet with 4-direction walk animations. */
export function ensureChibiAvatarTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  const fw = 64;
  const fh = LPC_FRAME_H;
  const canvas = document.createElement('canvas');
  canvas.width = fw * 3;
  canvas.height = fh * 4;
  const ctx = canvas.getContext('2d')!;

  for (let d = 0; d < 4; d++) {
    for (let f = 0; f < 3; f++) {
      const cx = f * fw + fw / 2;
      const cy = d * fh + 50;
      drawChibiAvatar(ctx, a, {
        cx,
        cy,
        scale: 0.46,
        dir: d as Dir,
        frame: f,
        showWings: false,
      });
    }
  }

  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let d = 0; d < 4; d++) {
    for (let f = 0; f < 3; f++) {
      tex.add(d * 3 + f, 0, f * fw, d * fh, fw, fh);
    }
  }
  for (let d = 0; d < 4; d++) {
    if (scene.anims.exists(`${key}:walk${d}`)) continue;
    scene.anims.create({
      key: `${key}:walk${d}`,
      frames: [1, 0, 2, 0].map((f) => ({ key, frame: d * 3 + f })),
      frameRate: 8,
      repeat: -1,
    });
  }
  return key;
}

/** Registers (once) a spritesheet texture for an appearance and its walk animations. */
export function ensureAvatarTexture(scene: Phaser.Scene, a: Appearance): string {
  const key = 'av:' + appearanceKey(a);
  if (scene.textures.exists(key)) return key;
  if (a.avatarStyle === 'chibi') return ensureChibiAvatarTexture(scene, a, key);
  if (a.lpc) return ensureLpcAvatarTexture(scene, a, key);
  const canvas = avatarSheet(a, AV_SCALE, { showWings: false });
  const tex = scene.textures.addCanvas(key, canvas)!;
  const fw = AV_FRAME_W;
  const fh = AV_FRAME_H;
  for (let d = 0; d < 4; d++) for (let f = 0; f < 3; f++) tex.add(d * 3 + f, 0, f * fw, d * fh, fw, fh);
  for (let d = 0; d < 4; d++) {
    scene.anims.create({
      key: `${key}:walk${d}`,
      frames: [1, 0, 2, 0].map((f) => ({ key, frame: d * 3 + f })),
      frameRate: 8,
      repeat: -1,
    });
  }
  return key;
}

/** Pixels from the container origin up to the avatar's feet, per renderer. */
export function avatarFeetOffset(a: Appearance): number {
  return a.avatarStyle === 'chibi' || a.lpc ? LPC_FRAME_H : AV_H * AV_SCALE - 6;
}

export const AVATAR_FEET_OFFSET = AV_H * AV_SCALE - 6;
