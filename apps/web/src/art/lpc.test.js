import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  frameRect,
  drawLpc,
  heightBands,
  widthColumns,
  LAYERS,
  DIRECTIONS,
} from '../../public/lpc/renderer.mjs';

const root = new URL('../../public/lpc/', import.meta.url);

describe('LPC preview assets and compositing', () => {
  it('pins the ten compatible sheets with attribution, license and byte hashes', () => {
    const { assets } = JSON.parse(readFileSync(new URL('credits.json', root), 'utf8'));
    expect(assets).toHaveLength(10);
    for (const asset of assets) {
      const png = readFileSync(new URL(asset.file, root));
      expect(png.readUInt32BE(16)).toBe(asset.action === 'walk' ? 576 : 192);
      expect(png.readUInt32BE(20)).toBe(256);
      expect(createHash('sha256').update(png).digest('hex')).toBe(asset.sha256);
      expect(asset.selectedLicense).toBe('OGA-BY 3.0');
      expect(asset.authors.length).toBeGreaterThan(0);
      expect(asset.source).toContain('58ce1aa479e4df32845a73a5d0afc221c3a893c2');
    }
  });
  it('uses columns 1..8 for walk, column 0 for idle and static seated poses', () => {
    for (const [row, direction] of DIRECTIONS.entries()) {
      expect(frameRect('idle', direction).x).toBe(0);
      expect(frameRect('sit', direction, 7)).toEqual({
        sheet: 'sit',
        x: 0,
        y: row * 64,
        width: 64,
        height: 64,
      });
      for (let step = 0; step < 16; step++) {
        const rect = frameRect('walk', direction, step);
        expect(rect.x).toBe(((step % 8) + 1) * 64);
        expect(rect.y).toBe(row * 64);
      }
    }
    expect(() => frameRect('wave', 'down')).toThrow();
  });
  it('adds height below the head, keeps the foot baseline and synchronizes clothing', () => {
    for (const action of ['idle', 'walk', 'sit']) {
      const bands = heightBands(action, 'tall');
      const extra = action === 'sit' ? 2 : 8;
      expect(bands[0].targetY).toBe(-extra);
      expect(bands[0].height).toBeGreaterThan(32);
      let end = -extra;
      const sourceRows = [];
      for (const band of bands) {
        expect(band.targetY).toBe(end);
        end += band.height;
        for (let y = band.sourceY; y < band.sourceY + band.height; y++) sourceRows.push(y);
      }
      expect(end).toBe(64);
      expect(new Set(sourceRows).size).toBe(64);
      expect(sourceRows.slice(-8)).toEqual([56, 57, 58, 59, 60, 61, 62, 63]);
      for (const direction of DIRECTIONS)
        for (let frame = 0; frame < 8; frame++) {
          const calls = [];
          const ctx = { drawImage: (...args) => calls.push(args) };
          const sheet = action === 'sit' ? 'sit' : 'walk';
          const images = Object.fromEntries(LAYERS.map((layer) => [`${layer}-${sheet}`, layer]));
          drawLpc(ctx, images, { action, direction, frame, build: 'tall', scale: 3 });
          expect(calls.length).toBe(LAYERS.length * bands.length);
          const reference = calls.slice(0, bands.length).map((call) => call.slice(1));
          for (let i = 1; i < LAYERS.length; i++)
            expect(
              calls.slice(i * bands.length, (i + 1) * bands.length).map((call) => call.slice(1)),
            ).toEqual(reference);
        }
    }
    expect(() => heightBands('idle', 'unknown')).toThrow();
  });
  it('narrows the body and outfit together without shrinking the head or changing height', () => {
    const columns = widthColumns('body', 'slim');
    expect(columns).toHaveLength(54);
    expect(columns[0].targetX).toBe(5);
    expect(columns.at(-1).targetX).toBe(58);
    expect(new Set(columns.map((column) => column.sourceX)).size).toBe(54);
    for (const column of columns) {
      expect(Number.isInteger(column.sourceX)).toBe(true);
      expect(column.width).toBe(1);
    }
    for (const layer of ['pants', 'shirt', 'sleeves']) expect(widthColumns(layer, 'slim')).toEqual(columns);
    expect(widthColumns('head', 'slim')).toEqual([{ sourceX: 0, targetX: 0, width: 64 }]);
    for (const action of ['idle', 'walk', 'sit'])
      expect(heightBands(action, 'slim')).toEqual(heightBands(action, 'tall'));
  });
  it('draws every layer at the same frame, anchor and exact integer scale', () => {
    const images = Object.fromEntries(LAYERS.map((layer) => [`${layer}-walk`, layer]));
    for (const scale of [1, 2, 3]) {
      const calls = [];
      const ctx = { drawImage: (...args) => calls.push(args), imageSmoothingEnabled: true };
      drawLpc(ctx, images, { action: 'walk', direction: 'down', frame: 4, scale, x: 12, y: 20 });
      expect(calls.map((args) => args[0])).toEqual(LAYERS);
      for (const args of calls)
        expect(args.slice(1)).toEqual([320, 128, 64, 64, 12, 20, 64 * scale, 64 * scale]);
      expect(ctx.imageSmoothingEnabled).toBe(false);
      calls.length = 0;
      drawLpc(ctx, images, { outfit: false, scale });
      expect(calls.map((args) => args[0])).toEqual(['body', 'head']);
      expect(() => drawLpc(ctx, images, { scale: 1.5 })).toThrow();
    }
  });
});
