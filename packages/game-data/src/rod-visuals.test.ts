import { describe, expect, it } from 'vitest';
import { FISHING_RODS, normalizeRodId } from './items.js';
import { ROD_VISUAL_COLORS, getRodVisualColors, hexToRgbNumber, hexToRgba } from './rod-visuals.js';

const HEX_RE = /^#[0-9a-f]{6}$/;
const PLAIN_RODS = new Set(['rod_twig', 'rod_wooden']);

describe('rod-visuals palette', () => {
  it('covers exactly the eight shop rods', () => {
    expect(ROD_VISUAL_COLORS.map((rod) => rod.id)).toEqual([
      'rod_twig',
      'rod_wooden',
      'rod_fiberglass',
      'rod_pro_carbon',
      'rod_golden_legend',
      'rod_abyssal',
      'rod_divine_radiance',
      'rod_eternal_cosmos',
    ]);
    expect(ROD_VISUAL_COLORS).toHaveLength(Object.keys(FISHING_RODS).length);
    expect(new Set(ROD_VISUAL_COLORS.map((rod) => rod.id)).size).toBe(ROD_VISUAL_COLORS.length);
    for (const rod of ROD_VISUAL_COLORS) expect(FISHING_RODS[rod.id]).toBeDefined();
  });

  it('stores lowercase 6-digit hex strings in every color slot', () => {
    for (const rod of ROD_VISUAL_COLORS) {
      expect(rod.body).toMatch(HEX_RE);
      expect(rod.accent).toMatch(HEX_RE);
      expect(rod.reel).toMatch(HEX_RE);
      if (rod.glow !== null) expect(rod.glow).toMatch(HEX_RE);
    }
  });

  it('gives plain rods no glow and enchanted rods a glow', () => {
    for (const rod of ROD_VISUAL_COLORS) {
      if (!PLAIN_RODS.has(rod.id)) {
        expect(rod.glow, rod.id).not.toBeNull();
      } else {
        expect(rod.glow, rod.id).toBeNull();
      }
    }
  });

  it('pins the canonical twig accent that previously drifted between renderers', () => {
    const twig = getRodVisualColors('rod_twig');
    expect(twig.body).toBe('#854d0e');
    expect(twig.accent).toBe('#65a30d');
    expect(twig.glow).toBeNull();
  });

  it('falls back to rod_twig for unknown or raw sprite ids', () => {
    expect(getRodVisualColors('rod_does_not_exist')).toBe(getRodVisualColors('rod_twig'));
    expect(getRodVisualColors(normalizeRodId('rod:golden'))).toEqual(getRodVisualColors('rod_golden_legend'));
  });
});

describe('hex conversion helpers', () => {
  it('converts hex to 0xRRGGBB numbers for Phaser', () => {
    expect(hexToRgbNumber('#854d0e')).toBe(0x854d0e);
    expect(hexToRgbNumber('#06b6d4')).toBe(0x06b6d4);
    expect(hexToRgbNumber('#ffffff')).toBe(0xffffff);
  });

  it('converts hex to rgba strings for canvas', () => {
    expect(hexToRgba('#38bdf8', 0.6)).toBe('rgba(56, 189, 248, 0.6)');
    expect(hexToRgba('#fef08a', 0.65)).toBe('rgba(254, 240, 138, 0.65)');
  });
});
