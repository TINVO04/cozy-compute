/**
 * What the poses of the souls are made of. Nothing about them is acted: nobody has ever moved like that, so every pose is
 * drawn from numbers.
 *
 * All of it is told as seen by the figure itself: x to its left, y up, z ahead, in metres and radians. A turn about x
 * leans a body ahead and swings a leg back.
 */
export type Three = readonly [number, number, number];
/** An arm by where its two halves point; x is away from the body on either side. */
export type Arm = readonly [upper: Three, lower: Three];
/** Thigh, knee and foot, bent back when above nothing, and how far the leg is spread. */
export type Leg = readonly [thigh: number, knee: number, foot: number, spread: number];
/** How far up a pair of wings is lifted, how far it is swept back, and how much further its outer half is lifted. */
export type Wing = readonly [lift: number, back: number, tip: number];
export interface Side {
  arm: Arm;
  leg: Leg;
  top: Wing;
  low: Wing;
  /** The small ones beside the face. */
  ear: number;
}
export interface SoulPose {
  /** Off the ground, ahead of where it stands, and to its left. */
  up: number;
  ahead: number;
  aside: number;
  /** 1 has the lower foot on the ground whatever the legs do, and `up` counts from there; 0 leaves it all to `up`. */
  foot: number;
  lean: number;
  turn: number;
  tilt: number;
  /** The chest beyond the hips. */
  chest: readonly [lean: number, turn: number];
  head: readonly [lean: number, turn: number];
  left: Side;
  right: Side;
}
type Part<T> = { [K in keyof T]?: T[K] extends Side ? Partial<Side> : T[K] };
/** `both` counts for either side, before what is said of one alone. */
type Change = Part<SoulPose> & { both?: Partial<Side> };

export const change = (pose: SoulPose, { both, left, right, ...rest }: Change): SoulPose => ({
  ...pose,
  ...rest,
  left: { ...pose.left, ...both, ...left },
  right: { ...pose.right, ...both, ...right },
});
/** The same pose in a mirror. */
export const mirrored = (p: SoulPose): SoulPose => ({
  ...p,
  aside: -p.aside,
  turn: -p.turn,
  tilt: -p.tilt,
  chest: [p.chest[0], -p.chest[1]],
  head: [p.head[0], -p.head[1]],
  left: p.right,
  right: p.left,
});
type Tree = number | readonly Tree[] | { readonly [key: string]: Tree };
const mix = (a: Tree, b: Tree, u: number): Tree =>
  typeof a === 'number'
    ? a + ((b as number) - a) * u
    : Array.isArray(a)
      ? a.map((x: Tree, i) => mix(x, (b as readonly Tree[])[i]!, u))
      : Object.fromEntries(
          Object.entries(a).map(([k, x]) => [k, mix(x, (b as Record<string, Tree>)[k]!, u)]),
        );
export const between = (a: SoulPose, b: SoulPose, u: number): SoulPose =>
  mix(a as unknown as Tree, b as unknown as Tree, u) as unknown as SoulPose;

/** Arms and wings of somebody who has none to speak of. */
export const NO_WINGS = { top: [0, 0, 0], low: [0, 0, 0], ear: 0 } as const satisfies Partial<Side>;
export type Key = readonly [second: number, pose: SoulPose, how?: 'soft' | 'snap' | 'out'];
const EASE = {
  soft: (u: number) => u * u * (3 - 2 * u),
  /** Gathers speed, and strikes. */
  snap: (u: number) => u ** 3,
  /** Fast at first. */
  out: (u: number) => 1 - (1 - u) ** 3,
};
/** The pose `t` seconds into a row of them. */
export function along(keys: readonly Key[], t: number): SoulPose {
  const i = Math.max(
    1,
    keys.findIndex(([s]) => s >= t),
  );
  const [a, b] = [keys[i - 1]!, keys[i] ?? keys.at(-1)!];
  const u = b[0] > a[0] ? Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))) : 1;
  return between(a[1], b[1], EASE[b[2] ?? 'soft'](u));
}

/**
 * Two legs that take turns: `long` is how far they swing, `lift` how much the knee bends on the way ahead. `u` runs from 0
 * to 1 over two steps.
 */
export function strides(u: number, long: number, lift: number, bent: number, spread: number): [Leg, Leg] {
  const leg = (at: number): Leg => {
    const a = 2 * Math.PI * at;
    const thigh = -long * Math.sin(a) - bent * 0.5;
    const knee = bent + lift * Math.max(0, Math.cos(a));
    // The sole stays level while it carries, and points down as it leaves the ground.
    return [thigh, knee, -(thigh + knee) * 0.75 + 0.25 * Math.max(0, Math.cos(a)), spread];
  };
  return [leg(u), leg(u + 0.5)];
}
/** Goes round once in a clip, `late` of a turn behind. */
export const wave = (u: number, late = 0): number => Math.sin(2 * Math.PI * (u - late));

// ---- told as somebody beside the figure would see it

const about = {
  x: ([x, y, z]: Three, a: number): Three => [
    x,
    y * Math.cos(a) - z * Math.sin(a),
    y * Math.sin(a) + z * Math.cos(a),
  ],
  y: ([x, y, z]: Three, a: number): Three => [
    x * Math.cos(a) + z * Math.sin(a),
    y,
    z * Math.cos(a) - x * Math.sin(a),
  ],
  z: ([x, y, z]: Three, a: number): Three => [
    x * Math.cos(a) - y * Math.sin(a),
    x * Math.sin(a) + y * Math.cos(a),
    z,
  ],
};
/** A direction in the room, as the chest of somebody in this pose has it. */
function seenByChest(p: SoulPose, to: Three): Three {
  let v = about.x(about.z(about.y(to, -p.turn), -p.tilt), -p.lean);
  for (let i = 0; i < 2; i++) v = about.x(about.y(v, -p.chest[1] / 2), -p.chest[0] / 2);
  return v;
}
export interface Limbs {
  /** Where the halves of an arm point in the room: x to the figure's left, y up, z the way it faces, however it is bent. */
  left?: Arm;
  right?: Arm;
  /** The same for a leg: its thigh counts from straight down, not from the leaning hips. */
  leftLeg?: Leg;
  rightLeg?: Leg;
}
/** A pose with its limbs put where they are wanted, whatever the body does. */
export function limbs(pose: SoulPose, { left, right, leftLeg, rightLeg }: Limbs): SoulPose {
  const arm = (to: Arm, out: number): Arm =>
    to.map((v) => {
      const [x, y, z] = seenByChest(pose, v);
      return [x * out, y, z] as const;
    }) as unknown as Arm;
  const leg = ([thigh, ...rest]: Leg): Leg => [thigh - pose.lean, ...rest];
  return change(pose, {
    left: { ...(left ? { arm: arm(left, 1) } : {}), ...(leftLeg ? { leg: leg(leftLeg) } : {}) },
    right: { ...(right ? { arm: arm(right, -1) } : {}), ...(rightLeg ? { leg: leg(rightLeg) } : {}) },
  });
}
/** Whoever faces the viewer strikes down the picture, and whoever faces away strikes up it: -1, 0 or 1. */
export const rises = (dir: number): number => (dir === 0 ? -1 : dir === 3 ? 1 : 0);
