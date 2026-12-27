/** Fast asleep, and the best boxer there is: it lolls, staggers and floats, but every blow is struck with the whole body. */
import { SOUL_BLOWS } from '@cozy/game-data';
import {
  along,
  between,
  change,
  limbs,
  mirrored,
  NO_WINGS,
  rises,
  strides,
  wave,
  type Arm,
  type Key,
  type Leg,
  type Side,
  type SoulPose,
} from './soul-kit';

const side: Side = {
  ...NO_WINGS,
  arm: [
    [0.5, -0.7, 0.4],
    [0.1, 0.1, 0.9],
  ],
  leg: [0, 0.2, 0, 0.1],
};
const UPRIGHT: SoulPose = {
  up: 0,
  ahead: 0,
  aside: 0,
  foot: 1,
  lean: 0.04,
  turn: 0,
  tilt: 0,
  chest: [0, 0],
  // Chin up, or nobody sees the face for the hat.
  head: [-0.14, 0],
  left: side,
  right: side,
};
/** The left side ahead: one fist before the chin, the other by the ribs, and the weight on the back leg. */
const GUARD = limbs(change(UPRIGHT, { turn: -0.5, chest: [0.04, 0.1], head: [-0.12, 0.34] }), {
  left: [
    [0.3, -0.5, 0.8],
    [-0.12, 0.66, 0.74],
  ],
  right: [
    [-0.62, -0.76, -0.1],
    [0.12, 0.42, 0.9],
  ],
  leftLeg: [-0.42, 0.4, 0.02, 0.1],
  rightLeg: [0.3, 0.42, -0.5, 0.16],
});
/** Round and round, like a reed, the head always a little late. */
const sway = (pose: SoulPose, u: number, wide: number): SoulPose => ({
  ...pose,
  aside: pose.aside + 0.07 * wide * wave(u),
  tilt: pose.tilt - 0.12 * wide * wave(u, 0.06),
  lean: pose.lean + 0.08 * wide * wave(u, 0.27),
  chest: [pose.chest[0] + 0.06 * wide * wave(u, 0.35), pose.chest[1] + 0.12 * wide * wave(u, 0.15)],
  head: [pose.head[0] + 0.13 * wide * wave(u, 0.4), pose.head[1] - 0.16 * wide * wave(u, 0.2)],
});

/** Straight out from the shoulder: ahead, and down or up the picture for whoever faces the viewer or away. */
const straight = (x: number, rise: number): Arm => [
  [x, rise * 0.62, 1 - 0.3 * Math.abs(rise)],
  [x * 0.3, rise * 0.7, 1 - 0.3 * Math.abs(rise)],
];
/** Drawn back to the hip, elbow behind. */
const chambered = (out: number): Arm => [
  [0.5 * out, -0.62, -0.62],
  [0.1 * out, 0.12, 0.98],
];

const wound = limbs(
  change(UPRIGHT, { turn: -0.85, lean: -0.06, ahead: -0.06, chest: [0, -0.2], head: [-0.08, 0.85] }),
  {
    left: straight(0.12, 0),
    right: chambered(-1),
    leftLeg: [-0.28, 0.3, 0, 0.1],
    rightLeg: [0.3, 0.62, -0.5, 0.16],
  },
);
/** The right fist, with a long step of the left leg behind it. */
const punched = (rise: number, far = 0.3): SoulPose =>
  limbs(
    change(UPRIGHT, {
      turn: 0.62,
      lean: 0.16 - 0.22 * rise,
      ahead: far,
      chest: [0.05, 0.3],
      head: [-0.16, -0.75],
    }),
    {
      right: straight(-0.06, rise),
      left: chambered(1),
      leftLeg: [-0.85, 0.92, -0.08, 0.1],
      rightLeg: [0.66, 0.12, -0.55, 0.14],
    },
  );
const punch = (rise: number): readonly Key[] => [
  [0, GUARD],
  [0.09, wound, 'out'],
  [0.16, punched(rise), 'snap'],
  [0.27, punched(rise, 0.33)],
  [0.42, GUARD],
];

/** The knee drawn up to the chest, side on. */
const cocked = limbs(change(UPRIGHT, { turn: 0.9, tilt: -0.18, chest: [0.1, -0.1], head: [-0.05, -0.8] }), {
  right: [
    [-0.5, -0.4, 0.75],
    [0.3, 0.7, 0.6],
  ],
  left: chambered(1),
  rightLeg: [-1.35, 2.1, 0.3, 0.3],
  leftLeg: [0, 0.35, -0.3, 0.2],
});
/** The heel as high as somebody's head, and the body leaning far away from it. */
const kicked = (turn: number, high: number): SoulPose =>
  limbs(change(UPRIGHT, { turn, tilt: -0.62, ahead: 0.16, chest: [0, -0.15], head: [-0.1, -0.7] }), {
    right: [
      [-0.35, 0.15, 0.9],
      [-0.2, -0.2, 0.95],
    ],
    left: [
      [0.5, 0.25, -0.8],
      [0.2, 0.75, -0.6],
    ],
    rightLeg: [0, 0.04, -0.3, 0.98 + 0.3 * high],
    leftLeg: [0, 0.22, -0.2, 0.62],
  });

/** One of many: low and wide, a fist out at this height and the other one back already. */
const pummel = (rise: number, far: number): SoulPose =>
  limbs(change(punched(rise, far), { turn: 0.72, lean: 0.24, up: 0 }), {
    right: straight(-0.04, rise),
    left: chambered(1),
    leftLeg: [-0.95, 1.2, -0.25, 0.22],
    rightLeg: [0.55, 0.55, -0.7, 0.22],
  });
const GATHERED = limbs(
  change(UPRIGHT, { lean: 0.42, ahead: 0.16, chest: [0.18, 0], head: [-0.45, 0], tilt: 0.02 }),
  {
    left: chambered(1),
    right: chambered(-1),
    leftLeg: [-1.05, 1.55, -0.4, 0.24],
    rightLeg: [-0.3, 1.35, -0.85, 0.24],
  },
);
/** Both fists at once, and the whole body flies after them. */
const rammed = (rise: number): SoulPose =>
  limbs(change(UPRIGHT, { lean: 0.5 - 0.3 * rise, ahead: 0.52, chest: [0.06, 0], head: [-0.5, 0] }), {
    left: straight(0.12, rise * 0.8),
    right: straight(-0.12, rise * 0.8),
    leftLeg: [-1.0, 1.05, -0.05, 0.1],
    rightLeg: [0.95, 0.06, -0.4, 0.1],
  });

/** Arms wide, one leg out, and round it goes. */
const WHIRL = limbs(change(UPRIGHT, { tilt: -0.3, lean: 0.12, up: 0.05, head: [-0.1, 0] }), {
  left: [
    [1, 0.3, 0],
    [1, 0.36, 0.1],
  ],
  right: [
    [-1, 0.05, 0],
    [-1, 0, 0.1],
  ],
  rightLeg: [0, 0.1, 0.3, 1.02],
  leftLeg: [0, 0.4, -0.35, 0.34],
});
/** Straight up, one fist first, the knee after it. */
const SKYWARDS = limbs(
  change(UPRIGHT, {
    foot: 0,
    up: 1.02,
    turn: 0.45,
    lean: -0.14,
    chest: [-0.16, 0.25],
    head: [-0.45, -0.2],
  }),
  {
    right: [
      [0.1, 1, 0.12],
      [0.06, 1, 0.04],
    ],
    left: chambered(1),
    rightLeg: [-1.5, 1.9, 0.5, 0.06],
    leftLeg: [0.3, 0.16, 0.8, 0.04],
  },
);

/** In the air, cross-legged, and gone. */
const ADRIFT = change(UPRIGHT, {
  foot: 0,
  up: 0.3,
  lean: 0.02,
  head: [0.24, 0],
  chest: [0.1, 0],
  both: {
    arm: [
      [0.6, -0.78, 0.2],
      [-0.42, -0.2, 0.88],
    ],
    leg: [-1.42, 2.15, 0.1, 0.62],
  },
});
const STRETCHED = change(UPRIGHT, {
  lean: -0.14,
  chest: [-0.14, 0],
  head: [-0.4, 0],
  both: {
    arm: [
      [0.58, 0.8, 0.05],
      [0.2, 0.95, -0.2],
    ],
    leg: [0, 0.06, 0, 0.1],
  },
});
const turnedBy = (p: SoulPose, by: number): SoulPose => ({ ...p, turn: p.turn + by });
const ROUND = 2 * Math.PI;
/** When it goes round in its ultimate, and how far it has turned: slowly at first, then like a top. */
const WHIRLS = { from: 0.16, to: 1.56 };
const whirled = (t: number): number =>
  2 * ROUND * Math.max(0, Math.min(1, (t - WHIRLS.from) / (WHIRLS.to - WHIRLS.from))) ** 1.15;
/** Where the foot that sweeps round is just then: how far aside in the picture, and how far towards the viewer. */
export function sweeps(t: number, dir: number): { x: number; near: number } {
  const [x, z] = [-Math.cos(whirled(t)), Math.sin(whirled(t))];
  return [
    { x, near: z },
    { x: -z, near: x },
    { x: z, near: -x },
    { x: -x, near: -z },
  ][dir]!;
}

/** An arm that swings by the shoulder, `s` from -1 behind to 1 ahead; `bent` closes the elbow. */
const swinging = (out: number, s: number, bent: number): Arm => [
  [0.24 * out, -0.85, 0.8 * s],
  [0.1 * out, -0.85 + bent * (0.85 + 0.62 * s), 0.8 * s * (1 - bent) + 0.75 * bent],
];
const gait = (u: number, body: Partial<SoulPose>, legs: readonly [Leg, Leg], swing: number, bent: number) =>
  limbs(change(UPRIGHT, body), {
    left: swinging(1, -swing * wave(u), bent),
    right: swinging(-1, swing * wave(u), bent),
    leftLeg: legs[0],
    rightLeg: legs[1],
  });

export const DREAM_MOVES = {
  stand: { seconds: 2.2, pose: (u: number) => sway(GUARD, u, 1) },
  // Long loose steps, first to one side and then to the other.
  walk: {
    seconds: 0.86,
    pose: (u: number) =>
      sway(
        gait(
          u,
          { lean: 0.08, turn: -0.2 * wave(u), chest: [0.03, 0.34 * wave(u)] },
          strides(u, 0.66, 0.85, 0.16, 0.06),
          0.75,
          0.25,
        ),
        u,
        0.85,
      ),
  },
  // Flat out, fists pumping.
  run: {
    seconds: 0.54,
    pose: (u: number) =>
      gait(
        u,
        {
          lean: 0.36,
          up: 0.09 * Math.abs(wave(u)),
          tilt: 0.05 * wave(u),
          turn: -0.22 * wave(u),
          chest: [0.04, 0.44 * wave(u)],
          head: [-0.36, -0.2 * wave(u)],
        },
        strides(u, 1.05, 1.45, 0.24, 0.03),
        1,
        0.92,
      ),
  },
  blows: {
    dre1: (t: number, dir: number) => along(punch(rises(dir)), t),
    dre2: (t: number, dir: number) =>
      along(
        [
          [0, GUARD],
          ...punch(rises(dir))
            .slice(1, -1)
            .map(([s, p, how]) => [s, mirrored(p), how] as const),
          [0.42, GUARD],
        ],
        t,
      ),
    // Side on the leg is as long as it gets; from the front it has to come round a little to be seen at all.
    dre3: (t: number, dir: number) => {
      const at = rises(dir) ? 0.72 : 1.45;
      return along(
        [
          [0, GUARD],
          [0.15, cocked, 'out'],
          [0.28, kicked(at, rises(dir)), 'snap'],
          [0.4, kicked(at + 0.25, rises(dir))],
          [0.52, turnedBy(cocked, 2.6)],
          [0.66, turnedBy(GUARD, ROUND)],
        ],
        t,
      );
    },
    dre4: (t: number, dir: number) => {
      const { hits, seconds } = SOUL_BLOWS.dre4;
      const rise = rises(dir);
      const heights = [-0.3, 0.12, 0.4, -0.1, 0.55];
      const last = hits.at(-1)!;
      return along(
        [
          [0, GUARD],
          [0.1, change(wound, { ahead: 0.04 }), 'out'],
          ...hits.slice(0, -1).map((hit, i): Key => {
            const p = pummel(rise ? rise * (0.7 + heights[i]! * 0.5) : heights[i]!, 0.14 + 0.05 * i);
            return [hit, i % 2 ? mirrored(p) : p, 'out'];
          }),
          [last - 0.09, GATHERED, 'out'],
          [last, rammed(rise), 'snap'],
          [last + 0.17, change(rammed(rise), { ahead: 0.56 })],
          [seconds, GUARD],
        ],
        t,
      );
    },
    dre5: (t: number) => {
      const { hits, seconds } = SOUL_BLOWS.dre5;
      const last = hits.at(-1)!;
      const { from, to } = WHIRLS;
      if (t < to) {
        const u = Math.max(0, (t - from) / (to - from));
        const spun = turnedBy(WHIRL, whirled(t));
        const high = { ...spun, foot: 1 - Math.min(1, u * 3), up: 0.05 + 0.3 * Math.sin(Math.PI * u) };
        return t < from + 0.14 ? between(GUARD, high, Math.min(1, t / (from + 0.14))) : high;
      }
      return along(
        [
          [to, turnedBy(WHIRL, 2 * ROUND)],
          [last - 0.17, turnedBy(GATHERED, 2 * ROUND), 'out'],
          [last - 0.09, turnedBy(GATHERED, 2 * ROUND)],
          [last, turnedBy(SKYWARDS, 2 * ROUND), 'snap'],
          [last + 0.26, change(turnedBy(SKYWARDS, 3 * ROUND), { up: 1.12 })],
          [last + 0.44, change(turnedBy(SKYWARDS, 3 * ROUND), { up: 0.5 })],
          [seconds, turnedBy(GUARD, 3 * ROUND)],
        ],
        t,
      );
    },
    dre6: (t: number) =>
      along(
        [
          [0, GUARD],
          [0.3, STRETCHED, 'out'],
          [0.55, STRETCHED],
          [0.85, change(ADRIFT, { up: 0.42 })],
          [1.3, change(ADRIFT, { up: 0.5 })],
          [SOUL_BLOWS.dre6.seconds, GUARD],
        ],
        t,
      ),
    // Folds up like a dream does.
    dre7: (t: number) =>
      along(
        [
          [0, GUARD],
          [0.1, change(GATHERED, { ahead: 0.2 }), 'out'],
          [0.3, GUARD],
        ],
        t,
      ),
  },
};
