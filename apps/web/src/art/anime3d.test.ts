import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  FACE_SLIDERS,
  PERSON_HAIR,
  PERSON_WEAR,
  PLAIN_FACE,
  SWORD_ACTS,
  SWORD_GUARDS,
  SWORD_STYLES,
} from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ANIME_CLIPS,
  bothHands,
  clipFor,
  flipForOldVrm,
  paintHair,
  paintIris,
  paintSkin,
  shapeFace,
  uncovered,
  type FaceSpots,
  type MotionClip,
} from './anime3d';
import blows from './blows.json';
import { CLIP_SHEETS } from './person-sheet';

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
    asset: { extras?: { hides?: [number, number][]; skull?: number[][]; spots?: FaceSpots } };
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
/** Every garment, cut for each body. */
const wears = PERSON_WEAR.flatMap((w) => builds.map((b) => [w.id, b] as const));
const all = [
  ...builds.map((b) => `than-${b}`),
  ...builds.map((b) => `mat-${b}`),
  ...PERSON_HAIR.map((h) => `toc-${h.id}`),
  ...wears.map(([id, b]) => `do-${id}@${b}`),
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
    for (const [id, b] of wears)
      for (const name of vrm(`do-${id}@${b}`).names) expect(name, id).toMatch(/CLOTH/);
    for (const b of builds)
      for (const name of vrm(`mat-${b}`).names) expect(name).not.toMatch(/CLOTH|HAIR|Body/);
    for (const h of PERSON_HAIR) {
      expect(new Set(vrm(`toc-${h.id}`).names.map((n) => /HAIR/.test(n))), h.id).toEqual(new Set([true]));
      expect(vrm(`toc-${h.id}`).json.asset.extras!.skull, h.id).toHaveLength(2);
    }
  });

  it.each(wears)('%s is cut to the body that wears it (%s)', (id, build) => {
    const body = vrm(`than-${build}`);
    const wear = vrm(`do-${id}@${build}`);
    const place = new Map(body.json.nodes.map((n) => [n.name, n.translation]));
    for (const n of wear.json.nodes)
      if (n.name.startsWith('J_Bip')) expect(n.translation).toEqual(place.get(n.name));
    const triangles = body.json.accessors[body.pieces[0]!.indices]!.count / 3;
    for (const [start, count] of wear.json.asset.extras!.hides!)
      expect(start + count).toBeLessThanOrEqual(triangles);
  });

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

  it('gives every sword its own way of walking and running, for each build', () => {
    const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
    const legs = new Set<string>();
    for (const guard of SWORD_GUARDS)
      for (const pace of ['walk', 'run'] as const)
        for (const build of builds) {
          const m = motions[`${guard}_${pace}@${build}`]!;
          expect(m.seconds).toBeCloseTo(CLIP_SHEETS[`${guard}_${pace}`].seconds, 3);
          // It has to close on itself, or every other step would stumble.
          const thigh = m.bones.leftUpperLeg!;
          const [first, last] = [thigh.slice(0, 4), thigh.slice(-4)];
          expect(Math.abs(first.reduce((sum, v, i) => sum + v * last[i]!, 0)) / 1e8).toBeGreaterThan(0.995);
          legs.add(JSON.stringify([m.bones.chest, m.bones.rightUpperArm]));
        }
    expect(legs.size).toBe(SWORD_GUARDS.length * 4);
  });

  it('never winds a body up at the waist: the hips come along', () => {
    const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
    const turn = new THREE.Quaternion();
    for (const act of SWORD_ACTS) {
      const { bones, frames } = motions[act]!;
      for (let i = 0; i < frames; i++) {
        const waist = new THREE.Quaternion();
        for (const bone of ['spine', 'chest', 'upperChest']) {
          const turns = bones[bone];
          if (turns) waist.multiply(turn.fromArray(turns, turns.length > 4 ? i * 4 : 0).normalize());
        }
        const { y, w } = waist;
        expect(Math.abs(2 * Math.atan2(y * Math.sign(w || 1), Math.abs(w))), `${act} ${i}`).toBeLessThan(0.9);
      }
    }
  });

  it('picks every blow of a chain up where the one before it is let go', () => {
    const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
    /** How a bone is turned `t` seconds in. */
    const turnAt = (m: MotionClip, bone: string, t: number) => {
      const turns = m.bones[bone]!;
      const i = turns.length > 4 ? 4 * Math.round((t / m.seconds) * (m.frames - 1)) : 0;
      return turns.slice(i, i + 4).map((v) => v / 1e4);
    };
    for (const act of SWORD_ACTS) expect(motions[act]!.seconds, act).toBe(blows[act].seconds);
    for (const { chain, guard } of Object.values(SWORD_STYLES)) {
      if (guard === 'gtre') continue;
      for (const [i, act] of chain.slice(1).entries())
        for (const bone of ['hips', 'chest', 'rightUpperArm', 'leftUpperArm', 'rightHand', 'leftUpperLeg']) {
          const before = turnAt(motions[chain[i]!]!, bone, blows[chain[i]!].link);
          const after = turnAt(motions[act]!, bone, 0);
          const same = Math.abs(before.reduce((sum, v, k) => sum + v * after[k]!, 0));
          expect(same, `${chain[i]} > ${act}: ${bone}`).toBeGreaterThan(0.985);
        }
    }
  });
});

describe('holding with both hands', () => {
  /** Arms only, for shoulders this far apart. */
  const arms = (wide: number, long: number) => {
    const bones: Record<string, THREE.Object3D> = {};
    const chest = new THREE.Object3D();
    const add = (name: string, to: THREE.Object3D, x: number, y = 0) => {
      const o = (bones[name] = new THREE.Object3D());
      o.position.set(x, y, 0);
      to.add(o);
      return o;
    };
    for (const [side, s] of [
      ['left', -1],
      ['right', 1],
    ] as const) {
      const lower = add(`${side}LowerArm`, add(`${side}UpperArm`, chest, (s * wide) / 2), s * long);
      add(`${side}IndexProximal`, add(`${side}Hand`, lower, s * long), s * 0.065, 0.005);
    }
    const humanoid = { getNormalizedBoneNode: (name: string) => bones[name] ?? null };
    return { chest, bones, hold: bothHands({ humanoid } as never) };
  };
  it.each([
    ['narrow', 0.2, 0.21],
    ['broad', 0.3, 0.235],
  ])('puts the left palm on the grip for %s shoulders and leaves the blade as it was', (_, wide, long) => {
    const { chest, bones, hold } = arms(wide, long);
    chest.rotation.set(0.2, 0.7, -0.1);
    const palm = (side: 'left' | 'right') => {
      const x = bones[`${side}IndexProximal`]!.position.x;
      return new THREE.Vector3(x * 0.9, -0.4 * Math.abs(x), 0);
    };
    for (let i = 0; i < 60; i++) {
      // Any pose of the two arms before the body, hands reaching forward.
      const turn = (k: number, size: number) => (((i * 37 + k * 53) % 100) / 100 - 0.5) * size;
      bones.rightUpperArm!.rotation.set(turn(1, 1), 1.1 + turn(2, 0.8), turn(3, 1.2));
      bones.rightLowerArm!.rotation.set(0, 0.6 + turn(4, 0.8), 0);
      bones.rightHand!.rotation.set(turn(5, 1), turn(6, 0.6), turn(7, 0.6));
      bones.leftUpperArm!.rotation.set(turn(8, 1), -1.1 + turn(9, 0.8), turn(10, 1.2));
      bones.leftLowerArm!.rotation.set(0, -0.6 + turn(11, 0.8), 0);
      bones.leftHand!.rotation.set(turn(12, 1), turn(13, 0.6), turn(14, 0.6));
      chest.updateMatrixWorld(true);
      const blade = new THREE.Vector3(0, 0, -1).transformDirection(bones.rightHand!.matrixWorld);
      hold(0.088);
      chest.updateMatrixWorld(true);
      const after = new THREE.Vector3(0, 0, -1).transformDirection(bones.rightHand!.matrixWorld);
      expect(after.distanceTo(blade)).toBeLessThan(1e-4);
      const grip = bones.rightHand!.localToWorld(palm('right').setZ(0.088));
      expect(bones.leftHand!.localToWorld(palm('left')).distanceTo(grip), `pose ${i}`).toBeLessThan(0.01);
    }
  });
});

describe('dressing', () => {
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
  it('changes pale and rosy skin alike but not the underwear painted beside it', () => {
    const pixels = new Uint8ClampedArray([250, 215, 195, 255, 252, 246, 240, 255, 62, 60, 72, 255]);
    paintSkin(pixels, [140, 95, 70]);
    expect(pixels[0]).toBeLessThan(150);
    expect(pixels[4]).toBeLessThan(150);
    expect([...pixels.slice(8)]).toEqual([62, 60, 72, 255]);
  });

  it('keeps the pupil dark when the iris changes colour', () => {
    const pixels = new Uint8ClampedArray([10, 12, 20, 255, 60, 110, 170, 255, 190, 225, 240, 255]);
    paintIris(pixels, [80, 160, 70]);
    expect(Math.max(pixels[0]!, pixels[1]!, pixels[2]!)).toBeLessThan(30);
    expect(pixels[5]).toBeGreaterThan(pixels[4]!);
    expect(pixels[5]).toBeGreaterThan(pixels[6]!);
  });

  it('gives dark hair the chosen colour', () => {
    const pixels = new Uint8ClampedArray([30, 30, 60, 255, 30, 30, 60, 255, 10, 10, 20, 255]);
    paintHair(pixels, [240, 200, 115]);
    expect(pixels[0]).toBeGreaterThan(220);
    expect(pixels[8]).toBeLessThan(pixels[0]!);
  });
});

describe('face sliders', () => {
  const spots = builds.map((b) => vrm(`mat-${b}`).json.asset.extras!.spots!);

  it('leaves the face alone at zero and never touches the back of the head or the ears', () => {
    const all = Object.fromEntries(FACE_SLIDERS.map((f) => [f.id, 1])) as typeof PLAIN_FACE;
    for (const at of spots) {
      expect(shapeFace(at.nose, PLAIN_FACE, at)).toEqual(at.nose);
      expect(shapeFace([0.02, 0.1, -0.05], all, at)).toEqual([0.02, 0.1, -0.05]);
      expect(shapeFace([0.105, at.eye[1], -0.01], all, at)).toEqual([0.105, at.eye[1], -0.01]);
    }
  });

  it('moves each feature the way its name says, the same on both sides', () => {
    for (const at of spots) {
      const move = (p: [number, number, number], id: keyof typeof PLAIN_FACE) => {
        const q = shapeFace(p, { ...PLAIN_FACE, [id]: 1 }, at);
        return q.map((v, i) => v - p[i]!);
      };
      const corner: [number, number, number] = [at.eye[0] + 0.01, at.eye[1], at.eye[2]];
      expect(move(corner, 'eyeSize')[0]).toBeGreaterThan(0);
      expect(move(corner, 'eyeTilt')[1]).toBeGreaterThan(0);
      expect(move([-corner[0], corner[1], corner[2]], 'eyeGap')[0]).toBeCloseTo(-move(corner, 'eyeGap')[0]!);
      expect(move(at.nose, 'nose')[2]).toBeGreaterThan(0);
      expect(move(at.chin, 'chin')[1]).toBeLessThan(0);
      expect(move([0.03, at.chin[1] + 0.012, 0.07], 'jaw')[0]).toBeGreaterThan(0);
      expect(move([0.012, at.mouth[1], at.mouth[2]], 'mouthWidth')[0]).toBeGreaterThan(0);
    }
  });
});
