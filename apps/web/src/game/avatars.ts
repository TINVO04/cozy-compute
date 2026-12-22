import type { Appearance } from '@cozy/game-data';
import type Phaser from 'phaser';
import {
  AV_FRAME_H,
  AV_FRAME_W,
  AV_H,
  AV_SCALE,
  avatarSheet,
  avatarSheetKey,
  avatarSitSheet,
} from '../art/avatar';
import { ensureLpcAvatarTexture, ensureLpcWeaponlessTexture, LPC_FRAME_H } from '../art/lpc-avatar';

/**
 * First texture frame of the chibi seated column. The three walking frames keep indices `d*3..d*3+2`
 * (every existing `setFrame(dir * 3)` call site stays valid); one sit frame per direction is
 * appended after them at `CHIBI_SIT_BASE + dir`.
 */
export const CHIBI_SIT_BASE = 12;

/** Registers (once) a spritesheet texture for an appearance and its walk + sit animations. */
function bakeAvatarTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (a.lpc) return ensureLpcAvatarTexture(scene, a, key);
  const fw = AV_FRAME_W;
  const fh = AV_FRAME_H;
  // The walking sheet is untouched; a single seated column is appended beside it so a seated chibi
  // never has to fall back to a standing frame. Both halves share one canvas/texture source.
  const walk = avatarSheet(a, AV_SCALE, { showWings: false });
  const sit = avatarSitSheet(a, AV_SCALE);
  const canvas = document.createElement('canvas');
  canvas.width = walk.width + fw;
  canvas.height = walk.height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(walk, 0, 0);
  ctx.drawImage(sit, walk.width, 0);
  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let d = 0; d < 4; d++) for (let f = 0; f < 3; f++) tex.add(d * 3 + f, 0, f * fw, d * fh, fw, fh);
  for (let d = 0; d < 4; d++) tex.add(CHIBI_SIT_BASE + d, 0, walk.width, d * fh, fw, fh);
  for (let d = 0; d < 4; d++) {
    scene.anims.create({
      key: `${key}:walk${d}`,
      frames: [1, 0, 2, 0].map((f) => ({ key, frame: d * 3 + f })),
      frameRate: 8,
      repeat: -1,
    });
    scene.anims.create({
      key: `${key}:sit${d}`,
      frames: [{ key, frame: CHIBI_SIT_BASE + d }],
      frameRate: 4,
      repeat: -1,
    });
  }
  return key;
}

/** Registers (once) the avatar atlas for an appearance, plus its weaponless twin (Task 52). */
export function ensureAvatarTexture(scene: Phaser.Scene, a: Appearance): string {
  const key = 'av:' + avatarSheetKey(a);
  if (!scene.textures.exists(key)) bakeAvatarTexture(scene, a, key);
  // Task 52 — the weaponless twin is pre-baked with the base atlas, so tucked states (fishing,
  // boating, toilet sitting, driving) swap instantly and the rider composite never grabs a
  // half-filled source.
  ensureAvatarWeaponlessTexture(scene, a, key + '#b');
  return key;
}

/**
 * Task 52 — a weaponless variant of the avatar atlas for the states where the avatar must carry
 * zero weapons. Same frame layout as the base atlas, so every `setFrame` index, animation key and
 * rider-composite source coordinate stays valid; baked lazily once per look.
 */
export function ensureAvatarWeaponlessTexture(scene: Phaser.Scene, a: Appearance, key: string): string {
  if (scene.textures.exists(key)) return key;
  // Chibi hides its slung sword by simply not drawing it; LPC strips the held weapon/tool layers.
  if (a.lpc) return ensureLpcWeaponlessTexture(scene, a, key);
  return bakeAvatarTexture(scene, { ...a, sword: null }, key);
}

/** Pixels from the container origin up to the avatar's feet, per renderer. */
export function avatarFeetOffset(a: Appearance): number {
  return a.lpc ? LPC_FRAME_H : AV_H * AV_SCALE - 6;
}

export const AVATAR_FEET_OFFSET = AV_H * AV_SCALE - 6;
