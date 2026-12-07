import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import { isCanvasPointerEvent } from './farm-pointer';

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
