import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ANIME_AVATARS,
  ANIME_CLIPS,
  flipForOldVrm,
  paintHair,
  paintSkin,
  soften,
  type MotionClip,
} from './anime3d';

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/anime3d/${name}`, import.meta.url)));
const vrm = (id: string) => {
  const file = read(`${id}.vrm`);
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as {
    materials: { name: string }[];
    meshes: { primitives: unknown[] }[];
    extensions: {
      VRM: { meta: { licenseName: string; commercialUssageName: string }; materialProperties: unknown[] };
    };
  };
  return { size: file.length, json };
};

describe('anime characters', () => {
  it.each(ANIME_AVATARS.map((a) => a.id))('%s is free to use, light and quick to draw', (id) => {
    const { size, json } = vrm(id);
    expect(json.extensions.VRM.meta).toMatchObject({ licenseName: 'CC0', commercialUssageName: 'Allow' });
    expect(json.extensions.VRM.materialProperties).toHaveLength(json.materials.length);
    expect(size).toBeLessThan(6_000_000);
    expect(json.meshes.reduce((n, m) => n + m.primitives.length, 0)).toBeLessThan(30);
  });

  it.each(['victoria', 'shino', 'shibu', 'vivi'])('%s wears shorts under the skirt', (id) => {
    expect(vrm(id).json.materials.map((m) => m.name)).toContain('Shorts_CLOTH');
  });

  it('ships every motion with a full set of turns', () => {
    const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
    expect(Object.keys(motions).sort()).toEqual([...ANIME_CLIPS].sort());
    for (const [name, m] of Object.entries(motions)) {
      expect(m.hips, name).toHaveLength(m.frames * 3);
      expect(Object.keys(m.bones).length, name).toBeGreaterThan(40);
      for (const [bone, turns] of Object.entries(m.bones))
        expect(turns, `${name} ${bone}`).toHaveLength(m.frames * 4);
    }
  });
});

describe('fitting motion to a character', () => {
  it('mirrors front to back for old files only on the right axes', () => {
    expect(flipForOldVrm([1, 2, 3, 4], 4)).toEqual([-1, 2, -3, 4]);
    expect(flipForOldVrm([1, 2, 3, 4, 5, 6], 3)).toEqual([-1, 2, -3, -4, 5, -6]);
  });

  it('brings the feet together at rest but leaves a sword blow alone', () => {
    expect(soften('leftUpperLeg', [0, 0, 0, 1], 'idle')[2]).toBeLessThan(0);
    expect(soften('rightUpperLeg', [0, 0, 0, 1], 'idle')[2]).toBeGreaterThan(0);
    expect(soften('leftUpperLeg', [0, 0, 0, 1], 'slash')).toEqual([0, 0, 0, 1]);
  });
});

describe('colours', () => {
  it('changes skin but not the stockings painted beside it', () => {
    const pixels = new Uint8ClampedArray([250, 215, 195, 255, 40, 60, 150, 255, 250, 250, 250, 255]);
    paintSkin(pixels, [140, 95, 70]);
    expect(pixels[0]).toBeLessThan(170);
    expect([...pixels.slice(4)]).toEqual([40, 60, 150, 255, 250, 250, 250, 255]);
  });

  it('gives dark hair the chosen colour', () => {
    const pixels = new Uint8ClampedArray([30, 30, 60, 255, 30, 30, 60, 255, 10, 10, 20, 255]);
    paintHair(pixels, [240, 200, 115]);
    expect(pixels[0]).toBeGreaterThan(220);
    expect(pixels[8]).toBeLessThan(pixels[0]!);
  });
});
