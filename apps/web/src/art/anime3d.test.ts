import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ANIME_CLIPS,
  ANIME_HEADS,
  ANIME_WEAR,
  changeWear,
  clipFor,
  flipForOldVrm,
  paintHair,
  paintSkin,
  uncovered,
  type MotionClip,
} from './anime3d';

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/anime3d/${name}`, import.meta.url)));
interface Node {
  name: string;
  mesh?: number;
  translation?: number[];
}
const vrm = (id: string) => {
  const file = read(`${id}.vrm`);
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as {
    asset: { extras?: { hides: [number, number][] } };
    accessors: { count: number }[];
    materials: { name: string }[];
    nodes: Node[];
    meshes: { primitives: { material: number; indices: number }[] }[];
    extensions: { VRM: { meta: { licenseName: string; commercialUssageName: string } } };
  };
  const pieces = json.nodes.flatMap((n) => (n.mesh === undefined ? [] : json.meshes[n.mesh]!.primitives));
  return { size: file.length, json, pieces, names: pieces.map((p) => json.materials[p.material]!.name) };
};
const builds = ['nu', 'nam'] as const;
const all = [
  ...builds.map((b) => `than-${b}`),
  ...ANIME_HEADS.map((h) => `dau-${h.id}`),
  ...ANIME_WEAR.map((w) => `do-${w.id}`),
];

describe('anime layers', () => {
  it.each(all)('%s is free to use, light and quick to draw', (id) => {
    const { size, json, pieces } = vrm(id);
    expect(json.extensions.VRM.meta).toMatchObject({ licenseName: 'CC0', commercialUssageName: 'Allow' });
    expect(size).toBeLessThan(5_000_000);
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.length).toBeLessThan(16);
  });

  it('keeps clothes off the bodies and bodies out of the clothes', () => {
    for (const b of builds) for (const name of vrm(`than-${b}`).names) expect(name).toMatch(/Body.*SKIN/);
    for (const w of ANIME_WEAR)
      for (const name of vrm(`do-${w.id}`).names) expect(name, w.id).toMatch(/CLOTH/);
    for (const h of ANIME_HEADS)
      for (const name of vrm(`dau-${h.id}`).names) expect(name, h.id).not.toMatch(/CLOTH/);
  });

  it.each(ANIME_WEAR.map((w) => [w.id, w.build] as const))(
    '%s is cut to the body that wears it',
    (id, build) => {
      const body = vrm(`than-${build}`);
      const wear = vrm(`do-${id}`);
      const place = new Map(body.json.nodes.map((n) => [n.name, n.translation]));
      for (const n of wear.json.nodes)
        if (n.name.startsWith('J_Bip')) expect(n.translation).toEqual(place.get(n.name));
      const triangles = body.json.accessors[body.pieces[0]!.indices]!.count / 3;
      for (const [start, count] of wear.json.asset.extras!.hides)
        expect(start + count).toBeLessThanOrEqual(triangles);
    },
  );

  it('ships every motion for both builds', () => {
    const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
    for (const name of ANIME_CLIPS)
      for (const build of builds) {
        const m = clipFor(motions, name, build);
        expect(m.hips, name).toHaveLength(m.frames * 3);
        for (const [bone, turns] of Object.entries(m.bones))
          expect([4, m.frames * 4], bone).toContain(turns.length);
      }
    expect(clipFor(motions, 'walk', 'nu')).not.toBe(clipFor(motions, 'walk', 'nam'));
  });
});

describe('dressing', () => {
  it('swaps what sits in the same place and takes off what is chosen twice', () => {
    expect(changeWear(['ao-len-nu', 'chan-vay', 'giay-hong'], 'ao-trang')).toEqual([
      'chan-vay',
      'giay-hong',
      'ao-trang',
    ]);
    expect(changeWear(['ao-len-nu', 'chan-vay', 'giay-hong'], 'vay-hong')).toEqual(['giay-hong', 'vay-hong']);
    expect(changeWear(['vay-hong'], 'chan-vay')).toEqual(['chan-vay']);
    expect(changeWear(['chan-vay'], 'chan-vay')).toEqual([]);
  });

  it('leaves out only the skin that clothes cover', () => {
    expect(uncovered([0, 1, 2, 3, 4, 5, 6, 7, 8], [[1, 1]])).toEqual([0, 1, 2, 6, 7, 8]);
  });
});

describe('fitting motion to a character', () => {
  it('mirrors front to back for old files only on the right axes', () => {
    expect(flipForOldVrm([1, 2, 3, 4], 4)).toEqual([-1, 2, -3, 4]);
    expect(flipForOldVrm([1, 2, 3, 4, 5, 6], 3)).toEqual([-1, 2, -3, -4, 5, -6]);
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
