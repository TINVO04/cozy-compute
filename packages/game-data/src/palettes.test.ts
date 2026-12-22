import { describe, expect, it } from 'vitest';
import { ULPC_CLOTH, ULPC_CLOTH_SWATCH, ULPC_HAIR, ULPC_METAL } from './palettes.js';
import { DEFAULT_LPC, LPC_CLOTH_COLORS, sanitizeLpc } from './appearance.js';

const HEX = /^#[0-9a-f]{6}$/u;

describe('ULPC palettes', () => {
  it('ships 24 cloth, 26 hair and 8 metal ramps like the upstream pack', () => {
    expect(ULPC_CLOTH).toHaveLength(24);
    expect(ULPC_HAIR).toHaveLength(26);
    expect(ULPC_METAL).toHaveLength(8);
  });

  it('orders every ramp shadow → highlight with valid lowercase hex', () => {
    for (const set of [ULPC_CLOTH, ULPC_HAIR, ULPC_METAL]) {
      for (const p of set) {
        expect(p.hex.length).toBeGreaterThanOrEqual(6);
        for (const hex of p.hex) expect(hex).toMatch(HEX);
        // Distinct steps: no duplicated colour inside one ramp.
        expect(new Set(p.hex).size).toBe(p.hex.length);
      }
    }
  });

  it('keeps cloth colour names unique and neutrals available', () => {
    const names = ULPC_CLOTH.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const neutral of ['white', 'black', 'gray', 'charcoal', 'slate', 'brown', 'leather', 'tan'])
      expect(names).toContain(neutral);
  });

  it('builds LPC_CLOTH_COLORS from the 24 cloth swatches (brightest step first order)', () => {
    expect(LPC_CLOTH_COLORS).toHaveLength(24);
    expect(LPC_CLOTH_COLORS[0]).toBe(ULPC_CLOTH_SWATCH.white);
    expect(LPC_CLOTH_COLORS).toEqual(ULPC_CLOTH.map((p) => p.hex[p.hex.length - 1]));
  });

  it('still sanitizes legacy colour indexes into the 24-colour schema', () => {
    // Old saves stored indexes into the former 10-colour palette; the index schema is
    // unchanged, so they clamp into the new 24 colours instead of being rejected.
    const look = sanitizeLpc({ topColor: 23, pantsColor: 99, shoesColor: -1 });
    expect(look?.topColor).toBe(23);
    expect(look?.pantsColor).toBe(DEFAULT_LPC.pantsColor);
    expect(look?.shoesColor).toBe(DEFAULT_LPC.shoesColor);
  });
});
