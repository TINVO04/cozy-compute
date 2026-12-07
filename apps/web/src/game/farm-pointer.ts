import type Phaser from 'phaser';

/**
 * Guards Phaser world pointer handlers so clicks/hovers on React HUD overlays
 * (buttons, panels, modals, chat) floating above the Phaser canvas never leak
 * through and hijack the UI interaction.
 */
export function isCanvasPointerEvent(scene: Phaser.Scene, pointer?: Phaser.Input.Pointer): boolean {
  if (typeof document !== 'undefined' && document.querySelector('.backdrop')) return false;
  const target = pointer?.event?.target;
  const canvas = scene.game?.canvas;
  if (target && canvas && target !== canvas) return false;
  return true;
}
