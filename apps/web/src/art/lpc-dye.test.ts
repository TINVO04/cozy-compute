import { DEFAULT_LPC, HAIR_COLORS, HERO_HEAD_ID, SKIN_TONES } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { dyeModeFor } from './lpc-avatar';
import { dyePixels, heroRamp, hexToRgb, type DyeMode } from './lpc-dye';

const dye = (rgb: number[], hex: string, mode?: DyeMode) => {
  const px = new Uint8ClampedArray([...rgb, 255]);
  dyePixels(px, hex, mode);
  return [...px.slice(0, 3)];
};
const light = (c: readonly number[]) => c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;

describe('pack dye', () => {
  it('leaves neutral ink alone but recolours the dark red step of the hair ramp', () => {
    expect(dye([39, 25, 32], '#4f6fd1', 'hair')).toEqual([39, 25, 32]);
    const [r, , b] = dye([106, 17, 8], '#4f6fd1', 'hair');
    expect(b!).toBeGreaterThan(r!);
  });

  it('reaches the chosen hair colour at the brightest pack tone', () => {
    for (const hex of HAIR_COLORS) {
      const got = dye([255, 138, 0], hex, 'hair');
      hexToRgb(hex).forEach((v, i) => expect(Math.abs(got[i]! - v), hex).toBeLessThan(24));
    }
  });
});

describe('hero ramps', () => {
  it('gets steadily lighter for every skin and hair colour', () => {
    for (const [kind, colours] of [
      ['skin', SKIN_TONES],
      ['hair', HAIR_COLORS],
    ] as const)
      for (const hex of colours)
        for (let t = 0.05; t <= 1.0001; t += 0.05)
          expect(
            light(heroRamp(Math.min(1, t), hex, kind)) + 0.51,
            `${kind} ${hex} ${t}`,
          ).toBeGreaterThanOrEqual(light(heroRamp(t - 0.05, hex, kind)));
  });

  it('never dyes painted features such as the eyes', () => {
    expect(dye([47, 134, 200], '#553220', 'hero-grey-skin')).toEqual([47, 134, 200]);
    expect(dye([172, 172, 172], '#553220', 'hero-grey-skin')).not.toEqual([172, 172, 172]);
  });
});

describe('dyeModeFor', () => {
  const body = { id: 'body/body', group: 'body', type: 'body', material: 'body', matchBodyColor: false };
  const hair = {
    id: 'hair/short/hair_plain',
    group: 'hair',
    type: 'hair',
    material: 'hair',
    matchBodyColor: false,
  };
  const shirt = { id: 'torso/x', group: 'torso', type: 'clothes', material: 'cloth', matchBodyColor: false };
  const heroHair = { ...hair, id: 'hero/hair/hair_long' };

  it('matches the hands to the hero face, and leaves clothes as they are on everyone', () => {
    expect(dyeModeFor(body, HERO_HEAD_ID)).toBe('hero-body');
    expect(dyeModeFor(body, DEFAULT_LPC.head)).toBe('cloth');
    expect(dyeModeFor(hair, HERO_HEAD_ID)).toBe('hero-pack-hair');
    for (const head of [HERO_HEAD_ID, DEFAULT_LPC.head]) {
      expect(dyeModeFor(shirt, head)).toBe('cloth');
      expect(dyeModeFor(heroHair, head)).toBe('hero-grey-hair');
    }
  });
});
