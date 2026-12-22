import { describe, expect, it } from 'vitest';
import { DEFAULT_LPC, HERO_HAIR_IDS, HERO_HEAD_ID, LPC_BODIES, sanitizeLpc } from './appearance.js';
import { isBasicLpc } from './lpc-shop.js';

describe('3D hero character', () => {
  it('is free, survives server validation and keeps every piece of clothing', () => {
    for (const body of LPC_BODIES) {
      const look = { ...DEFAULT_LPC, body, head: HERO_HEAD_ID, hair: HERO_HAIR_IDS[body] };
      expect(isBasicLpc('head', look.head)).toBe(true);
      expect(isBasicLpc('hair', look.hair)).toBe(true);
      expect(sanitizeLpc(look)).toMatchObject({
        body,
        head: HERO_HEAD_ID,
        hair: HERO_HAIR_IDS[body],
        top: DEFAULT_LPC.top,
        pants: DEFAULT_LPC.pants,
        shoes: DEFAULT_LPC.shoes,
      });
    }
  });
});
