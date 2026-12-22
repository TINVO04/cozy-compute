import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HERO_CLIPS, HERO_URL } from './hero3d';

const file = readFileSync(fileURLToPath(new URL(`../../public${HERO_URL}`, import.meta.url)));
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as {
  animations: { name: string; channels: { target: { node: number } }[] }[];
  nodes: { name: string; mesh?: number; skin?: number; extras?: { slot: string } }[];
  accessors: { count: number }[];
  meshes: { primitives: { indices: number }[] }[];
};

describe('3D hero model', () => {
  it('ships every motion the game can ask for', () => {
    expect(gltf.animations.map((a) => a.name).sort()).toEqual([...HERO_CLIPS].sort());
  });

  it('hangs every garment on the shared skeleton and names its slot', () => {
    const garments = gltf.nodes.filter((n) => n.mesh !== undefined);
    expect(garments.length).toBeGreaterThan(30);
    for (const g of garments) {
      expect(g.skin, g.name).toBe(0);
      expect(g.extras?.slot, g.name).toBeTruthy();
    }
  });

  it('stays light enough to load in the browser', () => {
    const triangles = gltf.meshes
      .flatMap((m) => m.primitives)
      .reduce((n, p) => n + gltf.accessors[p.indices]!.count / 3, 0);
    expect(triangles).toBeLessThan(70_000);
    expect(file.length).toBeLessThan(5_000_000);
  });
});
