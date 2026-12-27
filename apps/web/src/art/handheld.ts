import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { PersonBuild } from '@cozy/game-data';
import * as THREE from 'three';
import poses from './handheld.json';

export type HandPose = keyof typeof poses.nu;

/** Only override a free arm. Other clips have their own gestures, tools or two-handed grips. */
const FREE = new Set(['idle', 'walk', 'run', 'sit', 'ground', 'squat', 'talk']);

/** Apply a tools/anime3d/handheld.py pose after the clip, before sleeves and gloves copy the bones. */
export function holdAccessory(
  body: Pick<VRM, 'humanoid'>,
  build: PersonBuild,
  root: THREE.Object3D,
  prop: THREE.Object3D,
  style: HandPose,
) {
  const pose = poses[build][style];
  const bone = (key: VRMHumanBoneName) => body.humanoid.getRawBoneNode(key)!;
  const upper = bone('leftUpperArm');
  const lower = bone('leftLowerArm');
  const hand = bone('leftHand');
  const fingers = Object.entries(pose.fingers).map(([key, turn]) => ({
    node: bone(key as VRMHumanBoneName),
    turn,
  }));
  prop.position.fromArray(pose.centre);
  const frame = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const forward = new THREE.Vector3();
  const shoulder = new THREE.Vector3();
  const swing = new THREE.Vector3(1, 0, 0);
  return (clip: string) => {
    prop.visible = FREE.has(clip);
    if (!prop.visible) return;
    const seated = clip === 'ground' || clip === 'squat' || clip === 'sit';
    const arm = seated && 'raised' in pose ? pose.raised : pose;
    prop.quaternion.fromArray(arm.rotation);
    root.getWorldQuaternion(frame);
    // Keep the rhythm of the original stride, but damp it for an open cup or a balanced ball.
    const stride = hand
      .getWorldPosition(forward)
      .sub(upper.getWorldPosition(shoulder))
      .applyQuaternion(turn.copy(frame).invert()).z;
    const angle = seated
      ? 0
      : THREE.MathUtils.clamp(0.04 - stride, -0.28, 0.28) * (style === 'handle' ? 0.95 : 0.36);
    upper.quaternion
      .fromArray(arm.upper)
      .premultiply(turn.setFromAxisAngle(swing, angle))
      .premultiply(frame)
      .premultiply(upper.parent!.getWorldQuaternion(turn).invert());
    lower.quaternion.fromArray(arm.lower);
    // Counter the arm swing at the wrist: the grip and the object stay level together.
    hand.quaternion
      .fromArray(arm.wrist)
      .premultiply(frame)
      .premultiply(lower.getWorldQuaternion(turn).invert());
    for (const { node, turn } of fingers) node.quaternion.fromArray(turn);
  };
}
