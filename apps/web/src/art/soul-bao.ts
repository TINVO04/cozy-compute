/** The bun: short legs, a belly for a head, and hands that reach the ground. It waddles, slaps, rolls and sits on people. */
import { SOUL_BLOWS } from '@cozy/game-data';
import {
  along,
  change,
  mirrored,
  NO_WINGS,
  strides,
  wave,
  type Key,
  type Side,
  type SoulPose,
} from './soul-kit';

const side: Side = {
  ...NO_WINGS,
  arm: [
    [0.72, -0.68, 0.14],
    [0.34, -0.9, 0.3],
  ],
  leg: [-0.16, 0.34, -0.14, 0.12],
};
/** Planted, hands ready. */
const STAND: SoulPose = {
  up: 0,
  ahead: 0,
  aside: 0,
  foot: 1,
  lean: 0.06,
  turn: 0,
  tilt: 0,
  chest: [0, 0],
  head: [0, 0],
  left: side,
  right: side,
};
function waddle(u: number, long: number, lean: number, roll: number, bounce: number): SoulPose {
  const [left, right] = strides(u, long, long * 1.1, 0.24, 0.1);
  const swing = (s: number) =>
    [
      [0.74, -0.62, 0.1 + 0.55 * s],
      [0.36, -0.8, 0.34 + 0.6 * s],
    ] as const;
  return change(STAND, {
    lean: lean + 0.04 * wave(2 * u),
    tilt: roll * wave(u, 0.12),
    turn: 0.18 * wave(u),
    up: bounce * Math.abs(wave(u, 0.12)),
    left: { leg: left, arm: swing(-wave(u)) },
    right: { leg: right, arm: swing(wave(u)) },
  });
}

const BACK = change(STAND, {
  lean: -0.06,
  turn: -0.62,
  tilt: -0.1,
  chest: [0, -0.3],
  right: {
    arm: [
      [0.82, 0.22, -0.52],
      [0.66, 0.42, -0.62],
    ],
    leg: [0.14, 0.42, -0.3, 0.18],
  },
  left: {
    arm: [
      [0.62, -0.42, 0.66],
      [0.1, -0.2, 0.97],
    ],
    leg: [-0.34, 0.42, -0.06, 0.16],
  },
});
const SLAPPED = change(STAND, {
  lean: 0.2,
  turn: 0.55,
  tilt: 0.12,
  ahead: 0.2,
  chest: [0.06, 0.42],
  right: {
    arm: [
      [0.74, -0.04, 0.67],
      [0.62, -0.1, 0.78],
    ],
    leg: [-0.5, 0.62, -0.1, 0.16],
  },
  left: {
    arm: [
      [0.82, -0.44, -0.36],
      [0.6, -0.6, -0.52],
    ],
    leg: [0.3, 0.3, -0.42, 0.16],
  },
});
const slap: readonly Key[] = [
  [0, STAND],
  [0.18, BACK, 'out'],
  [0.3, SLAPPED, 'snap'],
  [0.46, change(SLAPPED, { turn: 0.62 })],
  [0.74, STAND],
];

const OVERHEAD = change(STAND, {
  lean: -0.2,
  up: 0.02,
  chest: [-0.1, 0],
  both: {
    arm: [
      [0.46, 0.88, 0.02],
      [0.12, 0.98, 0.12],
    ],
    leg: [-0.06, 0.12, -0.06, 0.16],
  },
});
const ON_THE_GROUND = change(STAND, {
  lean: 0.52,
  ahead: 0.06,
  chest: [0.12, 0],
  both: {
    arm: [
      [0.42, -0.62, 0.66],
      [0.22, -0.9, 0.38],
    ],
    leg: [-0.95, 1.1, -0.3, 0.24],
  },
});
/** Everything drawn in, as if to hold a breath that wants out. */
const HOLDING = change(STAND, {
  lean: 0.24,
  chest: [0.14, 0],
  both: {
    arm: [
      [0.72, -0.5, 0.48],
      [-0.4, -0.18, 0.9],
    ],
    leg: [-0.85, 1.25, -0.42, 0.24],
  },
});
const LETTING_GO = change(STAND, {
  lean: -0.2,
  up: 0.1,
  chest: [-0.14, 0],
  both: {
    arm: [
      [0.94, 0.3, 0.12],
      [0.9, 0.42, 0.1],
    ],
    leg: [0.02, 0.1, 0.1, 0.42],
  },
});

/** Flat on its face, a moment before it bounces. */
const FLAT = change(STAND, {
  foot: 0,
  up: -0.36,
  lean: 1.42,
  both: {
    arm: [
      [0.94, 0.2, 0.26],
      [0.9, 0.36, 0.24],
    ],
    leg: [0.12, 0.16, 0.7, 0.4],
  },
});
const ALOFT = change(STAND, {
  foot: 0,
  up: 1.4,
  lean: 0.1,
  both: {
    arm: [
      [0.8, 0.58, 0.1],
      [0.62, 0.78, 0.1],
    ],
    leg: [-0.7, 1.1, 0.3, 0.3],
  },
});
const bounce = (up: number) => change(FLAT, { up: -0.36 + up, lean: 1.36 });

/** A ball: knees and hands in. */
const TUCKED = change(STAND, {
  foot: 0,
  up: 0.14,
  both: {
    arm: [
      [0.42, -0.6, 0.68],
      [-0.3, -0.5, 0.8],
    ],
    leg: [-1.5, 1.9, 0.2, 0.06],
  },
});

const BEGGING = change(OVERHEAD, {
  lean: -0.3,
  head: [-0.1, 0],
  both: {
    arm: [
      [0.62, 0.78, 0.1],
      [0.5, 0.86, 0.1],
    ],
    leg: [-0.3, 0.55, -0.2, 0.26],
  },
});
const [flat1, flat2, flat3] = SOUL_BLOWS.bao5.hits as readonly [number, number, number];

export const BAO = {
  stand: {
    seconds: 1.7,
    pose: (u: number) => {
      const s = wave(u);
      const leg = [-0.16 - 0.05 * s, 0.34 + 0.1 * s, -0.14 - 0.05 * s, 0.12] as const;
      return change(STAND, {
        lean: 0.06 + 0.02 * s,
        tilt: 0.02 * wave(u, 0.25),
        both: {
          leg,
          arm: [
            [0.74 + 0.05 * s, -0.68, 0.14],
            [0.36 + 0.05 * s, -0.9, 0.3],
          ],
        },
      });
    },
  },
  walk: { seconds: 0.96, pose: (u: number) => waddle(u, 0.42, 0.1, 0.13, 0.03) },
  run: { seconds: 0.64, pose: (u: number) => waddle(u, 0.72, 0.3, 0.17, 0.09) },
  blows: {
    bao1: (t: number) => along(slap, t),
    bao2: (t: number) => mirrored(along(slap, t)),
    bao3: (t: number) =>
      along(
        [
          [0, STAND],
          [0.3, OVERHEAD, 'out'],
          [0.46, ON_THE_GROUND, 'snap'],
          [0.68, change(ON_THE_GROUND, { lean: 0.46 })],
          [1, STAND],
        ],
        t,
      ),
    bao4: (t: number) => {
      const pose = along(
        [
          [0, STAND],
          [0.2, HOLDING, 'out'],
          [0.42, change(HOLDING, { lean: 0.3 })],
          [0.52, LETTING_GO, 'snap'],
          [0.85, change(LETTING_GO, { up: 0.04 })],
          [1.3, STAND],
        ],
        t,
      );
      // It cannot hold it much longer.
      return t > 0.2 && t < 0.46 ? change(pose, { tilt: 0.06 * Math.sin(t * 95) }) : pose;
    },
    bao5: (t: number) =>
      along(
        [
          [0, STAND],
          [0.26, HOLDING, 'out'],
          [0.36, change(LETTING_GO, { foot: 0, up: 0.12 }), 'snap'],
          [0.74, ALOFT, 'out'],
          [0.9, change(ALOFT, { up: 1.36, lean: 1.3 })],
          [flat1, FLAT, 'snap'],
          [(flat1 + flat2) / 2, bounce(0.62), 'out'],
          [flat2, FLAT, 'snap'],
          [(flat2 + flat3) / 2, bounce(0.36), 'out'],
          [flat3, FLAT, 'snap'],
          [flat3 + 0.22, FLAT],
          [2.45, HOLDING],
          [SOUL_BLOWS.bao5.seconds, STAND],
        ],
        t,
      ),
    bao6: (t: number) => {
      const { hits, seconds } = SOUL_BLOWS.bao6;
      const pose = along(
        [
          [0, STAND],
          [0.28, HOLDING, 'out'],
          [0.6, BEGGING, 'out'],
          [hits[0]! - 0.16, change(BEGGING, { lean: -0.36 })],
          [hits[0]!, ON_THE_GROUND, 'snap'],
          [hits[0]! + 0.4, ON_THE_GROUND],
          [seconds, STAND],
        ],
        t,
      );
      return t > 0.6 && t < hits[0]! - 0.16 ? change(pose, { tilt: 0.07 * Math.sin(t * 13) }) : pose;
    },
    // Once round, as a ball does.
    bao7: (t: number) => change(TUCKED, { lean: (2 * Math.PI * t) / SOUL_BLOWS.bao7.seconds }),
  },
};
