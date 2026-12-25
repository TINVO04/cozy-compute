import { SWORD_ACTS, SWORD_GUARDS } from '@cozy/game-data';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { MotionClip } from './anime3d';

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/anime3d/${name}`, import.meta.url)));
const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;

/** Every bone with the one it hangs from, and its name in the file. */
const BONES: readonly [bone: string, parent: string | null, node: string][] = [
  ['hips', null, 'C_Hips'],
  ['spine', 'hips', 'C_Spine'],
  ['chest', 'spine', 'C_Chest'],
  ['upperChest', 'chest', 'C_UpperChest'],
  ['neck', 'upperChest', 'C_Neck'],
  ['head', 'neck', 'C_Head'],
  ...(['left', 'right'] as const).flatMap((side): [string, string, string][] => {
    const s = side === 'left' ? 'L' : 'R';
    return [
      [`${side}Shoulder`, 'upperChest', `${s}_Shoulder`],
      [`${side}UpperArm`, `${side}Shoulder`, `${s}_UpperArm`],
      [`${side}LowerArm`, `${side}UpperArm`, `${s}_LowerArm`],
      [`${side}Hand`, `${side}LowerArm`, `${s}_Hand`],
      [`${side}UpperLeg`, 'hips', `${s}_UpperLeg`],
      [`${side}LowerLeg`, `${side}UpperLeg`, `${s}_LowerLeg`],
      [`${side}Foot`, `${side}LowerLeg`, `${s}_Foot`],
    ];
  }),
];
/** Where the joints are before anything moves, looking along +z with the left hand at +x, as in `tools/anime3d`. */
const rest = (() => {
  const file = read('than-nam.vrm');
  const { nodes } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as {
    nodes: { name: string; translation?: number[]; children?: number[] }[];
  };
  const places = new Map<string, THREE.Vector3>();
  const visit = (i: number, from: THREE.Vector3) => {
    const at = from.clone().add(new THREE.Vector3(...(nodes[i]!.translation ?? [0, 0, 0])));
    places.set(nodes[i]!.name.replace('J_Bip_', ''), at);
    for (const child of nodes[i]!.children ?? []) visit(child, at);
  };
  const inside = new Set(nodes.flatMap((n) => n.children ?? []));
  nodes.forEach((_, i) => !inside.has(i) && visit(i, new THREE.Vector3()));
  const at = (node: string) =>
    places
      .get(node)!
      .clone()
      .multiply(new THREE.Vector3(-1, 1, -1));
  return { at, knuckle: at('R_Index1').x - at('R_Hand').x };
})();

/** One moment of a clip: how every bone is turned, and where it is. */
function posed(clip: MotionClip, i: number) {
  const turned: Record<string, THREE.Quaternion> = {};
  const at: Record<string, THREE.Vector3> = {};
  for (const [bone, parent, node] of BONES) {
    const turns = clip.bones[bone]!;
    const own = new THREE.Quaternion().fromArray(turns, turns.length > 4 ? i * 4 : 0).normalize();
    if (!parent) {
      const high = rest.at(node).y / 1e4;
      turned[bone] = own;
      at[bone] = rest.at(node).add(new THREE.Vector3().fromArray(clip.hips, i * 3).multiplyScalar(high));
      continue;
    }
    const from = BONES.find(([b]) => b === parent)![2];
    turned[bone] = turned[parent]!.clone().multiply(own);
    at[bone] = rest.at(node).sub(rest.at(from)).applyQuaternion(turned[parent]!).add(at[parent]!);
  }
  return { turned, at };
}

/** How far each weapon goes below and above the right hand, in metres. */
const LONG: Record<string, readonly [number, number]> = {
  iro: [-0.12, 0.95],
  cry: [-0.12, 0.95],
  anc: [-0.12, 0.95],
  fla: [-0.12, 0.95],
  fro: [-0.12, 0.95],
  thu: [-0.55, 1.45],
  riu: [-0.44, 0.72],
  dao: [-0.12, 0.78],
  khi: [-0.11, 0.73],
  tru: [-0.84, 0.85],
};
const school = (clip: string) => clip.replace(/^g/, '').slice(0, 3);

describe('fighting with a weapon', () => {
  const clips = [
    ...SWORD_ACTS,
    ...SWORD_GUARDS.flatMap((g) => [g, `${g}_walk@nu`, `${g}_walk@nam`, `${g}_run@nu`, `${g}_run@nam`]),
  ].filter((clip) => LONG[school(clip)]);

  it.each(clips)('%s never puts the weapon through the body', (name) => {
    const clip = motions[name]!;
    const [low, high] = LONG[school(name)]!;
    for (let i = 0; i < clip.frames; i++) {
      const { turned, at } = posed(clip, i);
      const hand = turned.rightHand!;
      const palm = new THREE.Vector3(0.9 * rest.knuckle, -0.4 * Math.abs(rest.knuckle), 0);
      const grip = palm.applyQuaternion(hand).add(at.rightHand!);
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(hand);
      const ends = [low, high].map((far) => grip.clone().addScaledVector(along, far)) as [
        THREE.Vector3,
        THREE.Vector3,
      ];
      const skull = new THREE.Vector3(0, 0.09, 0.01).applyQuaternion(turned.head!).add(at.head!);
      const line = new THREE.Line3(...ends);
      for (const [from, to, thick] of [
        [at.hips!, at.chest!, 0.1],
        [at.chest!, at.neck!, 0.09],
        [skull, skull, 0.13],
      ] as const)
        // A few places along each part are enough: nothing is thinner than the steps between them.
        for (const u of [0, 0.25, 0.5, 0.75, 1]) {
          const spot = from.clone().lerp(to, u);
          const gap = line.closestPointToPoint(spot, true, new THREE.Vector3()).distanceTo(spot);
          expect(gap, `${i} of ${clip.frames}`).toBeGreaterThan(thick - 0.045);
        }
    }
  });

  it.each(SWORD_ACTS.filter((act) => LONG[school(act)] && act !== 'khi5'))('%s stretches an arm', (name) => {
    const clip = motions[name]!;
    let straightest = 0;
    for (let i = 0; i < clip.frames; i++) {
      const { at } = posed(clip, i);
      for (const side of ['left', 'right']) {
        const [a, b] = ['UpperArm', 'Hand'].map((b) => at[side + b]!.clone().sub(at[`${side}LowerArm`]!));
        straightest = Math.max(straightest, a!.angleTo(b!));
      }
    }
    expect(THREE.MathUtils.radToDeg(straightest)).toBeGreaterThan(125);
  });
});
