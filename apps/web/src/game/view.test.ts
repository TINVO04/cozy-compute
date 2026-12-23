import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
import { onPage, viewOf } from './view';

const scene = (density: number, zoom: number) =>
  ({
    scale: { zoom: 1 / density, width: 1000 * density, height: 600 * density },
    cameras: { main: { zoom, width: 1000 * density, height: 600 * density } },
  }) as unknown as Phaser.Scene;

describe('view', () => {
  it('reports the same page size however dense the display is', () => {
    for (const density of [1, 1.5, 2.5]) {
      const view = viewOf(scene(density, 2));
      expect(view.width).toBeCloseTo(1000);
      expect(view.height).toBeCloseTo(600);
      expect(view.density).toBeCloseTo(density);
    }
  });

  it('keeps things pinned to the page where they were asked for', () => {
    for (const density of [1, 2.5])
      for (const zoom of [1, 3.2]) {
        const at = onPage(scene(density, zoom), 40, 90);
        // What the camera does with something that does not scroll.
        const shown = (v: number, size: number) => ((v - size / 2) * zoom + size / 2) / density;
        expect(shown(at.x, 1000 * density)).toBeCloseTo(40);
        expect(shown(at.y, 600 * density)).toBeCloseTo(90);
        expect(at.scale * zoom).toBeCloseTo(density);
      }
  });
});
