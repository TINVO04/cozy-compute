import { CLOTHING_LPC_MAP, SKIN_TONES, type ClothingEntry } from '@cozy/game-data';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ISOLATED_ITEM_KINDS,
  chibiFaceIcon,
  hasChibiFaceArt,
  hasIsolatedItemArt,
  isolatedItemGrid,
  isolatedItemIcon,
  type IsolatedItemSlot,
} from './isolated-item';

type CustomEntry = Extract<ClothingEntry, { kind: 'custom-draw-needed' }>;
type CustomSlot = Extract<CustomEntry['slot'], IsolatedItemSlot>;

/** Every custom-draw apparel entry in the map: `[spriteKey, slot]`. */
const CUSTOM: [string, CustomSlot][] = (Object.entries(CLOTHING_LPC_MAP) as [string, ClothingEntry][])
  .filter(([, e]) => e.kind === 'custom-draw-needed')
  .map(([key, e]) => [key, (e as CustomEntry).slot as CustomSlot]);

const CUSTOM_SPRITES = CUSTOM.map(([key, slot]) => [`${key}:#ffffff`, slot] as const);

/** A few LPC-backed apparel entries that must NOT be isolated (they have real pack sprites). */
const LPC_SAMPLES: [string, IsolatedItemSlot][] = [
  ['cap:#333333', 'hat'],
  ['cone:#ea580c', 'hat'],
  ['crown:#f5c542', 'hat'],
  ['straw_summer:#f59e0b', 'hat'],
  // Hats are never procedurally isolated any more — every one maps to a real LPC pack sprite.
  ['beanie:#7a4b8c', 'hat'],
  ['chef:#f7f4ee', 'hat'],
  ['beret_artist:#e11d48', 'hat'],
  ['halo_angel:#facc15', 'hat'],
  ['glasses:#334155', 'face'],
  ['shades:#1c1c28', 'face'],
  ['eyepatch:#0f172a', 'face'],
];

describe('hasIsolatedItemArt', () => {
  it('covers every custom-draw-needed apparel entry in CLOTHING_LPC_MAP', () => {
    expect(CUSTOM.length).toBeGreaterThan(0);
    for (const [sprite, slot] of CUSTOM_SPRITES) {
      expect(hasIsolatedItemArt(sprite, slot), sprite).toBe(true);
    }
  });

  it('lists a bespoke kind for every custom-draw-needed apparel entry', () => {
    for (const [key, slot] of CUSTOM) {
      expect(ISOLATED_ITEM_KINDS[slot], key).toContain(key);
    }
  });

  it('never isolates apparel that has a real LPC sprite', () => {
    for (const [sprite, slot] of LPC_SAMPLES) {
      expect(hasIsolatedItemArt(sprite, slot), sprite).toBe(false);
    }
  });

  it('treats every hand-drawn back item as bespoke isolated art (never an LPC sheet)', () => {
    // The wings/auras keep their own painted art; the pack's real wings land as separate items.
    for (const kind of [
      'wings_angel',
      'wings_fairy',
      'wings_cyber',
      'wings_demon',
      'sparkle_aura',
      'magic_orb',
    ]) {
      const sprite = `${kind}:#ffffff`;
      expect(hasIsolatedItemArt(sprite, 'back'), sprite).toBe(true);
      expect(isolatedItemGrid(sprite, 'back'), sprite).not.toBeNull();
    }
  });

  it('rejects a slot mismatch and apparel without bespoke art', () => {
    expect(hasIsolatedItemArt('chef:#ffffff', 'face')).toBe(false);
    expect(hasIsolatedItemArt('beanie:#ffffff', 'hat')).toBe(false);
    expect(hasIsolatedItemArt('hoodie:#ffffff', 'hat')).toBe(false);
  });
});

describe('isolatedItemGrid', () => {
  it('returns null when the sprite has no isolated pixel art', () => {
    for (const [sprite, slot] of LPC_SAMPLES) {
      expect(isolatedItemGrid(sprite, slot), sprite).toBeNull();
    }
  });

  it('draws only the accessory — no mannequin skin, head or torso rows', () => {
    const skin = SKIN_TONES[0];
    for (const [sprite, slot] of CUSTOM_SPRITES) {
      const grid = isolatedItemGrid(sprite, slot)!;
      expect(grid, sprite).not.toBeNull();
      let painted = 0;
      let maxY = -1;
      for (let y = 0; y < grid.h; y++) {
        for (let x = 0; x < grid.w; x++) {
          const c = grid.get(x, y);
          if (!c) continue;
          painted++;
          if (y > maxY) maxY = y;
          expect(c, `${sprite} @${x},${y}`).not.toBe(skin);
        }
      }
      expect(painted, sprite).toBeGreaterThan(4);
      // Hats/face accessories stay on the head; auras legitimately span the body.
      if (slot !== 'back') expect(maxY, sprite).toBeLessThan(21);
    }
  });

  it('captures the item colours instead of a solid outline blob', () => {
    const wings = isolatedItemGrid('wings_cyber:#06b6d4', 'back')!;
    const colors = new Set<string>();
    for (let y = 0; y < wings.h; y++)
      for (let x = 0; x < wings.w; x++) {
        const c = wings.get(x, y);
        if (c) colors.add(c);
      }
    expect(colors.size).toBeGreaterThan(2);
  });

  it('frames the wings around the shoulders', () => {
    const wings = isolatedItemGrid('wings_cyber:#06b6d4', 'back')!;
    let minX = wings.w;
    let maxX = -1;
    for (let y = 0; y < wings.h; y++)
      for (let x = 0; x < wings.w; x++)
        if (wings.get(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
    expect(minX).toBeLessThanOrEqual(1); // reaches the left edge
    expect(maxX).toBeGreaterThanOrEqual(14); // reaches the right edge
  });
});

describe('chibiFaceIcon', () => {
  /** Every face sprite key avatar.ts draws — all of them must render head-less card art. */
  const FACE_SPRITES = [
    'glasses:#2b2320',
    'shades:#1c1c28',
    'mustache:#5a3a22',
    'blush_anime:#f472b6',
    'bandage:#fbbf24',
    'eyepatch:#0f172a',
    'mask_kawaii:#38bdf8',
    'starlight_pin:#facc15',
  ];

  it('accepts every bespoke face accessory and rejects everything else', () => {
    for (const sprite of FACE_SPRITES) expect(hasChibiFaceArt(sprite), sprite).toBe(true);
    expect(hasChibiFaceArt('hoodie:#ffffff')).toBe(false);
    expect(hasChibiFaceArt('cap:#333333')).toBe(false);
  });

  it('renders face art without a mannequin head, skin or torso behind it', () => {
    const skin = SKIN_TONES[0];
    for (const sprite of FACE_SPRITES) {
      const grid = isolatedItemGrid(sprite, 'face');
      // Only the custom-draw-needed face items go through isolatedItemGrid; the rest use chibiFaceIcon.
      if (!grid) {
        expect(chibiFaceIcon(sprite)).toBe(''); // no DOM in node → still validates the guard path
        continue;
      }
      let painted = 0;
      for (let y = 0; y < grid.h; y++)
        for (let x = 0; x < grid.w; x++) {
          const c = grid.get(x, y);
          if (!c) continue;
          painted++;
          expect(c, `${sprite} @${x},${y}`).not.toBe(skin);
          // The jaw/chin row of a full chibi head sits below y=20 — face-only art must not.
          expect(y, `${sprite} @${x},${y}`).toBeLessThan(21);
        }
      expect(painted, sprite).toBeGreaterThan(4);
    }
  });

  it('scales a head-less face sprite into a square canvas', () => {
    const ctx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return vi.fn(() => ({ addColorStop: vi.fn() }));
        }
        return vi.fn();
      },
      set: () => true,
    });
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,face',
    };
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
    try {
      expect(chibiFaceIcon('eyepatch:#0f172a', 72)).toBe('data:image/png;base64,face');
      expect(canvas.width).toBe(72);
      expect(canvas.height).toBe(72);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('isolatedItemIcon', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns an empty string without a DOM or for LPC-backed apparel', () => {
    vi.stubGlobal('document', undefined);
    expect(isolatedItemIcon('wings_cyber:#06b6d4', 'back', 64)).toBe('');
    expect(isolatedItemIcon('cap:#333333', 'hat', 72)).toBe('');
  });

  it('renders a square nearest-neighbour data URL when a canvas is available', () => {
    const ctx = new Proxy({} as unknown as CanvasRenderingContext2D, {
      get: (_target, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return vi.fn(() => ({ addColorStop: vi.fn() }));
        }
        return vi.fn();
      },
      set: () => true,
    });
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,iso',
    };
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
    const url = isolatedItemIcon('wings_cyber:#06b6d4', 'back', 72);
    expect(url).toBe('data:image/png;base64,iso');
    expect(canvas.width).toBe(72);
    expect(canvas.height).toBe(72);
  });
});
