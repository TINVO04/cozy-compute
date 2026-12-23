import { vi } from 'vitest';

/** For tests only: a name tag that needs no canvas. */
export const createNameTag = (_scene: unknown, _text: string, _kind: string, y: number) => {
  const tag = {
    x: 0,
    y,
    visible: true,
    setY: vi.fn((to: number) => ((tag.y = to), tag)),
    setDepth: vi.fn(() => tag),
    setPosition: vi.fn((x: number, to: number) => ((tag.x = x), (tag.y = to), tag)),
    setVisible: vi.fn((on: boolean) => ((tag.visible = on), tag)),
    destroy: vi.fn(),
  };
  return tag;
};
