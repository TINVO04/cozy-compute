import type Phaser from 'phaser';

/**
 * Guards Phaser world pointer handlers so clicks/hovers on React HUD overlays
 * (buttons, panels, modals, chat) floating above the Phaser canvas never leak
 * through and hijack the UI interaction.
 */
export function isCanvasPointerEvent(
  scene: Phaser.Scene | undefined,
  pointer?: Phaser.Input.Pointer,
): boolean {
  if (typeof document !== 'undefined') {
    if (document.querySelector('.backdrop')) return false;
    if (document.pointerLockElement) return false;
  }
  const target = pointer?.event?.target;
  const canvas = scene?.game?.canvas;
  if (target && canvas && target !== canvas) return false;
  return true;
}

/**
 * Returns true when a Phaser pointer event represents a right mouse button click/hold.
 * Returns false for programmatic `emit('pointerdown')` calls where `pointer` is undefined.
 */
export function isRightClickPointer(pointer?: Phaser.Input.Pointer): boolean {
  if (!pointer) return false;
  if (typeof pointer.rightButtonDown === 'function' && pointer.rightButtonDown()) return true;
  const mouseEvent = pointer.event as { button?: number; buttons?: number } | undefined;
  return mouseEvent?.button === 2 || ((mouseEvent?.buttons ?? 0) & 2) !== 0;
}

/**
 * Guards Phaser canvas pointer handlers so both React HUD overlay clicks and
 * right-click movement clicks are ignored by primary left-click interactions.
 */
export function isPrimaryCanvasPointerEvent(scene: Phaser.Scene, pointer?: Phaser.Input.Pointer): boolean {
  return isCanvasPointerEvent(scene, pointer) && !isRightClickPointer(pointer);
}

/**
 * Attaches a `pointerdown` handler that suppresses right-click mouse events while
 * preserving primary clicks and programmatic `emit('pointerdown')` calls (e.g. `E` key).
 */
export function onPrimaryPointerDown(
  obj: Phaser.GameObjects.GameObject,
  handler: (pointer?: Phaser.Input.Pointer) => void,
): void {
  obj.on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
    if (isRightClickPointer(pointer)) return;
    // Block real mouse/touch pointer events whenever a modal .backdrop or 3D pointer lock is active,
    // or when the click originated on a floating React overlay / 3D canvas above Phaser.
    // Programmatic `hit.emit('pointerdown')` calls pass `pointer === undefined` and stay allowed.
    if (pointer && !isCanvasPointerEvent(obj.scene, pointer)) return;
    handler(pointer);
  });
}
