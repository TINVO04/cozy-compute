import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isCanvasPointerEvent,
  isPrimaryCanvasPointerEvent,
  isRightClickPointer,
  onPrimaryPointerDown,
} from './farm-pointer';

describe('isCanvasPointerEvent (DEF-1 HUD click hijack guard)', () => {
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it('allows direct canvas pointer events when no modal backdrop is open', () => {
    const canvas = { tagName: 'CANVAS' };
    (globalThis as { document?: unknown }).document = { querySelector: () => null };
    const scene = { game: { canvas } } as unknown as Phaser.Scene;
    const pointer = { event: { target: canvas } } as unknown as Phaser.Input.Pointer;
    expect(isCanvasPointerEvent(scene, pointer)).toBe(true);
  });

  it('blocks pointer events originating on floating React HUD overlays above the canvas', () => {
    const canvas = { tagName: 'CANVAS' };
    const hudButton = { tagName: 'BUTTON', className: 'farm-submap-btn' };
    (globalThis as { document?: unknown }).document = { querySelector: () => null };
    const scene = { game: { canvas } } as unknown as Phaser.Scene;
    const pointer = { event: { target: hudButton } } as unknown as Phaser.Input.Pointer;
    expect(isCanvasPointerEvent(scene, pointer)).toBe(false);
  });

  it('blocks canvas pointer events when a modal .backdrop is open', () => {
    const canvas = { tagName: 'CANVAS' };
    (globalThis as { document?: unknown }).document = {
      querySelector: (sel: string) => (sel === '.backdrop' ? {} : null),
    };
    const scene = { game: { canvas } } as unknown as Phaser.Scene;
    const pointer = { event: { target: canvas } } as unknown as Phaser.Input.Pointer;
    expect(isCanvasPointerEvent(scene, pointer)).toBe(false);
  });
});

describe('right-click guards (isRightClickPointer / isPrimaryCanvasPointerEvent / onPrimaryPointerDown)', () => {
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it('detects right-click via rightButtonDown() or MouseEvent button=2/buttons=2', () => {
    expect(isRightClickPointer(undefined)).toBe(false);
    expect(isRightClickPointer({ rightButtonDown: () => false } as unknown as Phaser.Input.Pointer)).toBe(
      false,
    );
    expect(isRightClickPointer({ rightButtonDown: () => true } as unknown as Phaser.Input.Pointer)).toBe(
      true,
    );
    expect(isRightClickPointer({ event: { button: 2 } } as unknown as Phaser.Input.Pointer)).toBe(true);
    expect(isRightClickPointer({ event: { buttons: 2 } } as unknown as Phaser.Input.Pointer)).toBe(true);
  });

  it('allows primary left-clicks on canvas and rejects right-clicks', () => {
    const canvas = { tagName: 'CANVAS' };
    (globalThis as { document?: unknown }).document = { querySelector: () => null };
    const scene = { game: { canvas } } as unknown as Phaser.Scene;

    const leftPointer = {
      rightButtonDown: () => false,
      event: { target: canvas, button: 0 },
    } as unknown as Phaser.Input.Pointer;
    const rightPointer = {
      rightButtonDown: () => true,
      event: { target: canvas, button: 2 },
    } as unknown as Phaser.Input.Pointer;

    expect(isPrimaryCanvasPointerEvent(scene, leftPointer)).toBe(true);
    expect(isPrimaryCanvasPointerEvent(scene, rightPointer)).toBe(false);
  });

  it('onPrimaryPointerDown suppresses right-click but preserves left-click and programmatic emit', () => {
    const listeners = new Map<string, (pointer?: Phaser.Input.Pointer) => void>();
    const fakeObj = {
      on: (event: string, cb: (pointer?: Phaser.Input.Pointer) => void) => {
        listeners.set(event, cb);
        return fakeObj;
      },
    } as unknown as Phaser.GameObjects.GameObject;

    const handler = vi.fn();
    onPrimaryPointerDown(fakeObj, handler);
    const cb = listeners.get('pointerdown')!;

    cb({ rightButtonDown: () => true } as unknown as Phaser.Input.Pointer);
    expect(handler).not.toHaveBeenCalled();

    const left = { rightButtonDown: () => false } as unknown as Phaser.Input.Pointer;
    cb(left);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(left);

    // Programmatic hit.emit('pointerdown') passes undefined pointer (used by E-key interactions)
    cb(undefined);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('onPrimaryPointerDown blocks real clicks when a modal .backdrop or 3D pointerLockElement is active', () => {
    const canvas = { tagName: 'CANVAS' };
    const listeners = new Map<string, (pointer?: Phaser.Input.Pointer) => void>();
    const fakeObj = {
      scene: { game: { canvas } },
      on: (event: string, cb: (pointer?: Phaser.Input.Pointer) => void) => {
        listeners.set(event, cb);
        return fakeObj;
      },
    } as unknown as Phaser.GameObjects.GameObject;

    const handler = vi.fn();
    onPrimaryPointerDown(fakeObj, handler);
    const cb = listeners.get('pointerdown')!;

    // 1. CyberNet / Modal .backdrop active -> MUST NOT fire underlying Phaser station!
    (globalThis as { document?: unknown }).document = {
      querySelector: (sel: string) => (sel === '.backdrop' ? {} : null),
      pointerLockElement: null,
    };
    cb({ rightButtonDown: () => false, event: { target: canvas } } as unknown as Phaser.Input.Pointer);
    expect(handler).not.toHaveBeenCalled();

    // 2. 3D Pointer Lock active (VALORANT FPS) -> MUST NOT fire underlying Phaser station!
    (globalThis as { document?: unknown }).document = {
      querySelector: () => null,
      pointerLockElement: { tagName: 'CANVAS' },
    };
    cb({ rightButtonDown: () => false, event: { target: canvas } } as unknown as Phaser.Input.Pointer);
    expect(handler).not.toHaveBeenCalled();

    // 3. Click on floating React overlay / 3D canvas above Phaser -> blocked!
    (globalThis as { document?: unknown }).document = {
      querySelector: () => null,
      pointerLockElement: null,
    };
    cb({
      rightButtonDown: () => false,
      event: { target: { tagName: 'CANVAS' } },
    } as unknown as Phaser.Input.Pointer);
    expect(handler).not.toHaveBeenCalled();

    // 4. Genuine direct click on Phaser canvas with no modal -> allowed!
    cb({ rightButtonDown: () => false, event: { target: canvas } } as unknown as Phaser.Input.Pointer);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
