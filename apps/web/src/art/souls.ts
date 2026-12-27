/** Whoever somebody has turned into: one figure all of a piece, moved by `soul-poses.ts` instead of by clips. */
import { isSoulAct, type SoulGuard, type SoulId } from '@cozy/game-data';
import type { VRMHumanBoneName } from '@pixiv/three-vrm';
import * as THREE from 'three';
import { flipForOldVrm, inkFigure, readFigure, type Anime3D, type AnimeClip } from './anime3d';
import type { Side, SoulPose } from './soul-kit';
import { SOUL_CLIP_SECONDS, soulPose, type SoulClip } from './soul-poses';

/** How tall each stands in the game, in metres, by where its head sits on the neck. */
const NECK: Record<SoulId, number> = { seraph: 1.52, bao: 1.16, dream: 1.66 };
const GUARD: Record<SoulId, SoulGuard> = { seraph: 'gser', bao: 'gbao', dream: 'gdre' };

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** Turned about x first, then z, then y. */
const turned = (x: number, y = 0, z = 0) =>
  new THREE.Quaternion()
    .setFromAxisAngle(Y, y)
    .multiply(new THREE.Quaternion().setFromAxisAngle(Z, z))
    .multiply(new THREE.Quaternion().setFromAxisAngle(X, x));

/** What a person does is told in a soul's own way. */
const soulClip = (guard: SoulGuard, clip: AnimeClip | SoulClip): SoulClip =>
  clip in SOUL_CLIP_SECONDS
    ? (clip as SoulClip)
    : clip.endsWith('run')
      ? `${guard}_run`
      : clip.endsWith('walk')
        ? `${guard}_walk`
        : guard;

export async function loadSoul(id: SoulId, texture?: number): Promise<Anime3D> {
  const answer = await fetch(`/souls/${id}.vrm`);
  if (!answer.ok) throw new Error(`soul ${id}: ${answer.status}`);
  const vrm = await readFigure(await answer.arrayBuffer(), texture);
  const old = vrm.meta.metaVersion === '0';
  // The inside of a skirt or a sleeve is cloth as well; without it the ink behind would show.
  vrm.scene.traverse((o) => {
    if (o instanceof THREE.Mesh)
      for (const m of [o.material].flat() as (THREE.Material & { isOutline?: boolean })[])
        if (!m.isOutline) m.side = THREE.DoubleSide;
  });
  const root = new THREE.Group();
  const stage = new THREE.Group();
  root.add(stage.add(vrm.scene));
  vrm.scene.updateMatrixWorld(true);
  const neck = vrm.humanoid.getRawBoneNode('head')!.getWorldPosition(new THREE.Vector3()).y;
  const size = NECK[id] / neck;
  stage.scale.setScalar(size);

  const set = (node: THREE.Object3D | null | undefined, q: THREE.Quaternion) =>
    void node?.quaternion.fromArray(old ? flipForOldVrm(q.toArray(), 4) : q.toArray());
  const bone = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name);
  const wing = (name: string) => vrm.scene.getObjectByName(name);
  const sides = (['left', 'right'] as const).map((name) => {
    const letter = name === 'left' ? 'L' : 'R';
    return {
      name,
      /** Away from the body on this side. */
      out: name === 'left' ? 1 : -1,
      upper: bone(`${name}UpperArm`),
      lower: bone(`${name}LowerArm`),
      thigh: bone(`${name}UpperLeg`),
      knee: bone(`${name}LowerLeg`),
      foot: bone(`${name}Foot`),
      top: [wing(`bn_top_wings_${letter}_01`), wing(`bn_top_wings_${letter}_02`)] as const,
      low: [wing(`bn_bot_wings_${letter}_01`), wing(`bn_bot_wings_${letter}_02`)] as const,
      ear: wing(`bn_wings_head_${letter}_01`),
    };
  });
  const [hips, spine, chest, neckBone, head] = (['hips', 'spine', 'chest', 'neck', 'head'] as const).map(
    bone,
  );
  const aim = new THREE.Vector3();
  const rest = new THREE.Vector3();
  const soles = (['leftFoot', 'rightFoot', 'leftToes', 'rightToes'] as const).flatMap(
    (name) => vrm.humanoid.getRawBoneNode(name) ?? [],
  );
  root.updateMatrixWorld(true);
  /** How high the lowest of them is when it stands as it was made. */
  const ground = Math.min(...soles.map((sole) => sole.getWorldPosition(aim).y));
  const towards = (out: number, [x, y, z]: readonly [number, number, number]) =>
    new THREE.Quaternion().setFromUnitVectors(rest.set(out, 0, 0), aim.set(x * out, y, z).normalize());

  const take = (pose: SoulPose) => {
    stage.position.set(pose.aside, 0, pose.ahead);
    set(hips, turned(pose.lean, pose.turn, pose.tilt));
    set(spine, turned(pose.chest[0] / 2, pose.chest[1] / 2));
    set(chest, turned(pose.chest[0] / 2, pose.chest[1] / 2));
    set(neckBone, turned(pose.head[0] / 2, pose.head[1] / 2));
    set(head, turned(pose.head[0] / 2, pose.head[1] / 2));
    for (const s of sides) {
      const p: Side = pose[s.name];
      const upper = towards(s.out, p.arm[0]);
      set(s.upper, upper);
      set(s.lower, upper.clone().invert().multiply(towards(s.out, p.arm[1])));
      const [thigh, knee, foot, spread] = p.leg;
      set(s.thigh, turned(thigh, 0, spread * s.out));
      set(s.knee, turned(knee));
      set(s.foot, turned(foot));
    }
    // The bones people have as well are copied over; the wings are this figure's own.
    vrm.update(0);
    for (const s of sides) {
      const p: Side = pose[s.name];
      for (const [bones, [lift, back, tip]] of [
        [s.top, p.top],
        [s.low, p.low],
      ] as const) {
        set(bones[0], turned(0, back * 0.65 * s.out, lift * s.out));
        set(bones[1], turned(0, back * 0.35 * s.out, tip * s.out));
      }
      set(s.ear, turned(0, 0, p.ear * s.out));
    }
    // The lower foot comes down to the ground, however the legs are bent.
    let low = 0;
    if (pose.foot) {
      vrm.scene.updateMatrixWorld(true);
      low =
        Math.min(...soles.map((sole) => sole.getWorldPosition(aim).y)) -
        root.getWorldPosition(rest).y -
        ground;
    }
    stage.position.y = pose.up - pose.foot * low;
  };

  const guard = GUARD[id];
  let playing: SoulClip = guard;
  let time = 0;
  const step = (seconds: number) => {
    time += seconds;
    take(soulPose(playing, time));
  };
  // Whoever boxes makes a fist, and keeps it: the fingers rolled up, the thumb laid across them.
  if (id === 'dream')
    for (const { name, out } of sides) {
      const finger = (part: string, down: number, along = 0) =>
        set(bone(`${name}${part}` as VRMHumanBoneName), turned(0, along * out, -down * out));
      for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
        finger(`${f}Proximal`, 1.35);
        finger(`${f}Intermediate`, 1.6);
        finger(`${f}Distal`, 1.1);
      }
      finger('ThumbMetacarpal', 0.1, 0.35);
      finger('ThumbProximal', 0.35, 0.7);
      finger('ThumbDistal', 0.2, 0.9);
    }
  step(0);
  const hands = (['rightHand', 'leftHand'] as const).map((name) => vrm.humanoid.getRawBoneNode(name)!);
  return {
    root,
    hands,
    eyeLevel: NECK[id] + 0.1,
    play(clip) {
      const next = soulClip(guard, clip);
      if (next === playing && !isSoulAct(next)) return;
      playing = next;
      time = 0;
    },
    length: (clip) => SOUL_CLIP_SECONDS[soulClip(guard, clip)],
    step,
    update: step,
    faces: (dir) => take(soulPose(playing, time, dir)),
    // It is what it is: nothing to hold, to paint or to shape.
    carry: () => undefined,
    tint: () => undefined,
    shapeFace: () => undefined,
    outline: (share, cut) => inkFigure([vrm], share, cut),
    dispose: () => {
      vrm.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.Material[]) {
          // Shades and glows have pictures of their own.
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
          m.dispose();
        }
      });
    },
  };
}
