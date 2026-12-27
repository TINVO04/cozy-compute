import { SWORD_ACTS, SWORD_GUARDS } from '@cozy/game-data';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clipFor, HEAD_SIZE, LEG_LENGTH, type MotionClip } from './anime3d';
import SHAPES from './body-shape.json';
import type { PersonBuild } from '@cozy/game-data';

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/anime3d/${name}`, import.meta.url)));
const motions = JSON.parse(read('motion.json').toString()) as Record<string, MotionClip>;
const TRUNK = ['hips', 'spine', 'chest', 'upperChest'] as const;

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
const restOf = (build: PersonBuild) => {
  const file = read(`than-${build}.vrm`);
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
  return { at, knuckle: Math.abs(at('R_Index1').x - at('R_Hand').x), shape: SHAPES[build] };
};
const RESTS = { nu: restOf('nu'), nam: restOf('nam') };
type Rest = (typeof RESTS)['nu'];

/** One moment of a clip: how every bone is turned, and where it is. */
function posed(rest: Rest, clip: MotionClip, i: number) {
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
type Pose = ReturnType<typeof posed>;

/** How far a place is from the body as the game shows it: dressed, with a big head and short legs. Less than nothing is inside. */
function gapTo(rest: Rest, { turned, at }: Pose, spot: THREE.Vector3): number {
  const { low, step, axis, top, wide } = rest.shape;
  const skull = new THREE.Vector3(0, 0.105, -0.005).multiplyScalar(HEAD_SIZE).applyQuaternion(turned.head!);
  let gap = spot.distanceTo(skull.add(at.head!)) - 0.175;
  const ends = [low, ...TRUNK.slice(1).map((b) => rest.at(BONES.find(([n]) => n === b)![2]).y), top];
  TRUNK.forEach((bone, k) => {
    const own = spot
      .clone()
      .sub(at[bone]!)
      .applyQuaternion(turned[bone]!.clone().invert())
      .add(rest.at(BONES.find(([n]) => n === bone)![2]));
    if (own.y < ends[k]! || own.y > ends[k + 1]!) return;
    const ring = wide[Math.min(wide.length - 1, Math.round((own.y - low) / step))]!;
    const way = Math.round((Math.atan2(own.x, own.z - axis) / (2 * Math.PI)) * ring.length);
    gap = Math.min(gap, Math.hypot(own.x, own.z - axis) - ring[(way + ring.length) % ring.length]!);
  });
  for (const side of ['left', 'right']) {
    const hip = at[`${side}UpperLeg`]!;
    const short = (b: string) => at[side + b]!.clone().sub(hip).multiplyScalar(LEG_LENGTH).add(hip);
    const thigh = new THREE.Line3(hip, short('LowerLeg'));
    gap = Math.min(gap, thigh.closestPointToPoint(spot, true, new THREE.Vector3()).distanceTo(spot) - 0.07);
  }
  return gap;
}

/** How far each weapon goes below and above the hand, in metres. */
const LONG: Record<string, readonly [number, number]> = {
  tre: [-0.14, 0.91],
  iro: [-0.34, 1],
  cry: [-0.17, 1.02],
  anc: [-0.36, 1.14],
  fla: [-0.21, 1.12],
  fro: [-0.41, 1.16],
  thu: [-0.67, 1.48],
  riu: [-0.47, 0.84],
  dao: [-0.27, 0.79],
  khi: [-0.14, 0.74],
  tru: [-0.84, 0.98],
  cun: [-0.6, 0.6],
  gam: [-0.12, 0.36],
  boo: [-0.1, 0.4],
  xic: [-0.22, 0.34],
  chu: [-0.26, 0.62],
  roi: [-0.12, 0.22],
  dua: [-0.08, 0.38],
};
const school = (clip: string) => clip.replace(/^g/, '').slice(0, 3);
const line = (from: THREE.Vector3, to: THREE.Vector3, n: number, first = 0) =>
  Array.from({ length: n }, (_, i) => from.clone().lerp(to, first + ((1 - first) * i) / (n - 1)));
/** Cloth gives way this much, and nobody sees it at the size people are drawn. */
const GIVES = 0.035;

describe.each(['nu', 'nam'] as const)('fighting with a weapon, %s', (build) => {
  const rest = RESTS[build];
  const clips = [
    ...SWORD_ACTS,
    ...SWORD_GUARDS.flatMap((g) => [g, `${g}_walk`, `${g}_run`] as const),
    'gcun_draw' as const,
  ].filter((clip) => LONG[school(clip)]);
  const palm = (pose: Pose, side: 'left' | 'right') =>
    new THREE.Vector3((side === 'left' ? 0.9 : -0.9) * rest.knuckle, -0.4 * rest.knuckle, 0)
      .applyQuaternion(pose.turned[`${side}Hand`]!)
      .add(pose.at[`${side}Hand`]!);

  it.each(clips)('%s: neither arms nor weapon go through the body', (name) => {
    const clip = clipFor(motions, name, build);
    // A hand further up the shaft has less of it above and more below.
    const [low, high] = LONG[school(name)]!.map((far) => far - (clip.slide?.[0] ?? 0)) as [number, number];
    const armed = { cun: ['left'], dao: ['left', 'right'] }[school(name)] ?? ['right'];
    for (let i = 0; i < clip.frames; i++) {
      const pose = posed(rest, clip, i);
      const deepest = (what: string, spots: THREE.Vector3[], thick: number) => {
        const gap = Math.min(...spots.map((spot) => gapTo(rest, pose, spot))) - thick;
        expect(gap, `${what}, ${i} of ${clip.frames}`).toBeGreaterThan(-GIVES);
      };
      for (const side of ['left', 'right'] as const) {
        const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map((b) => pose.at[side + b]!);
        deepest(`${side} upper arm`, line(shoulder!, elbow!, 4, 0.65), 0.02);
        deepest(`${side} arm`, [...line(elbow!, wrist!, 6), palm(pose, side)], 0.03);
        if (!armed.includes(side)) continue;
        const along = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.turned[`${side}Hand`]!);
        const grip = palm(pose, side);
        const ends = [low, high].map((far) => grip.clone().addScaledVector(along, far));
        deepest(`${side} weapon`, line(ends[0]!, ends[1]!, 40), 0.01);
      }
    }
  });

  it.each(['gkhi', 'gkhi_walk', 'gkhi_run', 'khi1', 'khi2', 'khi3', 'khi4', 'khi5'] as const)(
    '%s: the sword goes round the shield and the arm stays behind it',
    (name) => {
      const clip = clipFor(motions, name, build);
      for (let i = 0; i < clip.frames; i++) {
        const pose = posed(rest, clip, i);
        const [back, fingers] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)].map((v) =>
          v.applyQuaternion(pose.turned.leftHand!),
        );
        const middle = palm(pose, 'left').addScaledVector(fingers!, -0.09).addScaledVector(back!, 0.07);
        const along = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.turned.rightHand!);
        const grip = palm(pose, 'right');
        const [from, to] = [-0.11, 0.73].map((far) => grip.clone().addScaledVector(along, far));
        const height = (p: THREE.Vector3) => p.clone().sub(middle).dot(back!);
        // The arm that carries the shield stays behind it.
        const [elbow, wrist] = [pose.at.leftLowerArm!, pose.at.leftHand!];
        for (const spot of [...line(elbow, wrist, 6), palm(pose, 'left')]) {
          const beside = spot.clone().sub(middle).addScaledVector(back!, -height(spot)).length();
          if (beside < 0.3) expect(height(spot), `arm, ${i} of ${clip.frames}`).toBeLessThan(0.02);
        }
        const [a, b] = [height(from!), height(to!)];
        if (a * b >= 0) continue;
        // Where the blade crosses the plane of the shield it has to be beside it.
        const through = from!.clone().lerp(to!, a / (a - b));
        expect(through.distanceTo(middle), `${i} of ${clip.frames}`).toBeGreaterThan(0.31);
      }
    },
  );

  it.each(SWORD_ACTS.filter((act) => LONG[school(act)] && act !== 'khi5'))('%s stretches an arm', (name) => {
    const clip = clipFor(motions, name, build);
    let straightest = 0;
    for (let i = 0; i < clip.frames; i++) {
      const { at } = posed(rest, clip, i);
      for (const side of ['left', 'right']) {
        const [a, b] = ['UpperArm', 'Hand'].map((b) => at[side + b]!.clone().sub(at[`${side}LowerArm`]!));
        straightest = Math.max(straightest, a!.angleTo(b!));
      }
    }
    expect(THREE.MathUtils.radToDeg(straightest)).toBeGreaterThan(125);
  });

  it.each(SWORD_GUARDS.filter((g) => g !== 'gtre').flatMap((g) => [g, `${g}_walk`, `${g}_run`] as const))(
    '%s: the knees stay apart',
    (name) => {
      const clip = clipFor(motions, name, build);
      for (let i = 0; i < clip.frames; i++) {
        const { at, turned } = posed(rest, clip, i);
        const sideways = new THREE.Vector3(1, 0, 0).applyQuaternion(turned.hips!);
        const apart = at.leftLowerLeg!.clone().sub(at.rightLowerLeg!).dot(sideways);
        expect(apart, `${i} of ${clip.frames}`).toBeGreaterThanOrEqual(build === 'nu' ? 0.1 : 0.13);
      }
    },
  );

  it.each([...SWORD_GUARDS.flatMap((g) => [`${g}_walk`, `${g}_run`] as const), 'gcun_draw' as const])(
    '%s bends the knees ahead, never out to the side',
    (name) => {
      const clip = clipFor(motions, name, build);
      for (let i = 0; i < clip.frames; i++) {
        const { at } = posed(rest, clip, i);
        for (const side of ['left', 'right'] as const) {
          const [hip, knee, foot] = ['UpperLeg', 'LowerLeg', 'Foot'].map((b) => at[side + b]!);
          const line = new THREE.Line3(hip!, foot!);
          const off = knee!.clone().sub(line.closestPointToPoint(knee!, true, new THREE.Vector3()));
          // Against the way they run, as it is seen from ahead; the hips may well turn a little.
          expect(Math.abs(off.x), `${side}, ${i} of ${clip.frames}`).toBeLessThan(0.05);
        }
      }
    },
  );

  it.each([...SWORD_GUARDS.flatMap((g) => [g, `${g}_walk`, `${g}_run`] as const), 'gcun_draw' as const])(
    '%s holds on with wrists that can bend that far',
    (name) => {
      const { bones, frames } = clipFor(motions, name, build);
      for (const side of ['left', 'right'])
        for (let i = 0; i < frames; i++) {
          const turns = bones[`${side}Hand`]!;
          const [x, y, z, w] = turns.slice(turns.length > 4 ? i * 4 : 0).map((v) => v / 1e4);
          // Turning about the forearm is the forearm's own; what is left is the wrist folded over.
          const bent = 2 * Math.acos(Math.min(1, Math.hypot(x!, w!) / Math.hypot(x!, y!, z!, w!)));
          expect(THREE.MathUtils.radToDeg(bent), `${side}, ${i} of ${frames}`).toBeLessThan(80);
        }
    },
  );

  it.each(['gdao', 'gdao_walk', 'gdao_run'] as const)('%s: both sabres have their edge down', (name) => {
    const clip = clipFor(motions, name, build);
    for (const [side, roll] of [
      ['right', clip.roll],
      ['left', clip.offRoll],
    ] as const) {
      const { turned } = posed(rest, clip, 0);
      const turn = roll?.[0] ?? 0;
      const edge = new THREE.Vector3(-Math.cos(turn), -Math.sin(turn), 0).applyQuaternion(
        turned[`${side}Hand`]!,
      );
      expect(edge.y, side).toBeLessThan(-0.4);
    }
  });

  it.each([...SWORD_GUARDS.flatMap((g) => [`${g}_walk`, `${g}_run`] as const), 'gcun_draw' as const])(
    '%s keeps the feet beside each other',
    (name) => {
      const clip = clipFor(motions, name, build);
      for (let i = 0; i < clip.frames; i++) {
        const { at } = posed(rest, clip, i);
        // Seen from ahead, legs that cross look like somebody about to fall.
        expect(at.leftFoot!.x - at.rightFoot!.x, `${i} of ${clip.frames}`).toBeGreaterThan(0.1);
      }
    },
  );
});

describe.each(['nu', 'nam'] as const)('going with empty hands, %s', (build) => {
  it.each(['walk', 'run'] as const)('%s: hands and feet keep to their own side', (name) => {
    const rest = RESTS[build];
    const clip = clipFor(motions, name, build);
    for (let i = 0; i < clip.frames; i++) {
      const { at } = posed(rest, clip, i);
      const middle = (at.leftUpperArm!.x + at.rightUpperArm!.x) / 2;
      const shoulder = Math.abs(at.leftUpperArm!.x - at.rightUpperArm!.x) / 2;
      for (const [side, s] of [
        ['left', 1],
        ['right', -1],
      ] as const)
        expect(s * (at[`${side}Hand`]!.x - middle), `${side} hand, ${i}`).toBeGreaterThan(shoulder + 0.02);
      expect(at.leftFoot!.x - at.rightFoot!.x, `feet, ${i}`).toBeGreaterThan(0.08);
    }
  });
});
