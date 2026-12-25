import type Phaser from 'phaser';

const KEY = 'light:glow';
/** Half the width of the glow picture. */
export const GLOW_RADIUS = 64;

/** A soft white glow, bright in the middle; tint it and add it over the night. */
export function ensureGlow(scene: Phaser.Scene): string {
  if (scene.textures.exists(KEY)) return KEY;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GLOW_RADIUS * 2;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(GLOW_RADIUS, GLOW_RADIUS, 0, GLOW_RADIUS, GLOW_RADIUS, GLOW_RADIUS);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.12, 'rgba(255,255,255,0.62)');
  fade.addColorStop(0.35, 'rgba(255,255,255,0.2)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, GLOW_RADIUS * 2, GLOW_RADIUS * 2);
  scene.textures.addCanvas(KEY, canvas);
  return KEY;
}
/** The night tint lies at 2600; light goes over it. */
export const OVER_NIGHT = 2601;
