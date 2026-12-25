import { afterEach, expect, it, vi } from 'vitest';
import { createNameTag } from './name-tag';

afterEach(() => vi.unstubAllGlobals());

/** A canvas whose every letter is as wide as half its height. */
function draw(text: string) {
  const written: string[] = [];
  const ctx = {
    font: '',
    measureText: (s: string) => ({ width: [...s].length * parseFloat(ctx.font.slice(4)) * 0.5 }),
    fillText: (s: string) => written.push(s),
    ...Object.fromEntries(['scale', 'beginPath', 'roundRect', 'fill', 'stroke'].map((k) => [k, vi.fn()])),
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  vi.stubGlobal('document', { createElement: () => canvas });
  const gone: (() => void)[] = [];
  const image: Record<string, unknown> = { once: (_e: string, f: () => void) => gone.push(f) };
  for (const k of ['setOrigin', 'setScale']) image[k] = () => image;
  const textures = { addCanvas: vi.fn(() => ({ setFilter: vi.fn() })), exists: () => true, remove: vi.fn() };
  createNameTag({ textures, add: { image: () => image } } as never, text, 'peer', -78);
  return { written, canvas, textures, destroy: () => gone.forEach((f) => f()) };
}

it('hugs a short name and cuts a long one so it never covers the neighbours', () => {
  const short = draw('tung6');
  expect(short.written).toEqual(['tung6']);
  expect(short.canvas.width / 6).toBeLessThan(32);
  const long = draw('Nguyễn Hoàng Phương Uyên Biên Hòa');
  expect(long.written[0]).toMatch(/^Nguyễn.*…$/);
  expect(long.canvas.width / 6).toBeLessThanOrEqual(114);
});

it('gives its picture back when the player leaves', () => {
  const tag = draw('tung6');
  tag.destroy();
  expect(tag.textures.remove).toHaveBeenCalledTimes(1);
});
