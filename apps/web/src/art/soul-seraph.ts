/** The seraph: whoever has six wings does not walk. */
import { SOUL_BLOWS } from '@cozy/game-data';
import {
  along,
  change,
  limbs,
  mirrored,
  rises,
  type Arm,
  type Key,
  type Side,
  type SoulPose,
} from './soul-kit';

const side: Side = {
  arm: [
    [0.46, -0.86, 0.12],
    [0.5, -0.62, 0.6],
  ],
  leg: [0.05, 0.42, 0.55, 0.03],
  top: [0, 0.1, 0],
  low: [0, 0.1, 0],
  ear: 0,
};
/** Adrift, one knee a little higher than the other. */
const HOVER: SoulPose = {
  up: 0.17,
  ahead: 0,
  aside: 0,
  foot: 0,
  lean: 0,
  turn: 0,
  tilt: 0,
  chest: [0, 0],
  head: [0.06, 0],
  left: { ...side, leg: [-0.42, 0.95, 0.5, 0.02] },
  right: side,
};
/** Leaning into the way, legs trailing. */
const GLIDE = change(HOVER, {
  up: 0.2,
  lean: 0.3,
  chest: [0.04, 0],
  head: [-0.22, 0],
  both: {
    arm: [
      [0.5, -0.8, -0.2],
      [0.46, -0.78, 0.2],
    ],
  },
  left: { leg: [0.02, 0.62, 0.65, 0.02] },
  right: { leg: [0.2, 0.38, 0.65, 0.03] },
});
/** Flat out, arms along the body. */
const RUSH = change(GLIDE, {
  up: 0.12,
  lean: 0.68,
  chest: [0.08, 0],
  head: [-0.62, 0],
  both: {
    arm: [
      [0.42, -0.72, -0.5],
      [0.36, -0.72, -0.58],
    ],
    top: [-0.05, 0.55, 0],
    low: [0, 0.45, 0],
  },
  left: { leg: [0.1, 0.3, 0.8, 0.02] },
  right: { leg: [0.22, 0.12, 0.8, 0.03] },
});

/** One beat of the wings in the course of `u`: the outer half follows late, the lower pair answers the upper one. */
function beat(pose: SoulPose, u: number, wide: number, rise: number): SoulPose {
  const at = (late: number) => Math.sin(2 * Math.PI * u - late);
  const wings = (s: Side): Partial<Side> => ({
    top: [s.top[0] + wide * at(0), s.top[1] - 0.18 * wide * at(1.2), s.top[2] + wide * 0.8 * at(1)],
    low: [s.low[0] + wide * 0.85 * at(0.7), s.low[1], s.low[2] + wide * 0.8 * at(1.7)],
    ear: s.ear + 0.16 * at(0.5),
  });
  return {
    ...pose,
    // The body goes up while the wings go down.
    up: pose.up - rise * at(0.5),
    left: { ...pose.left, ...wings(pose.left) },
    right: { ...pose.right, ...wings(pose.right) },
  };
}

// Feathers thrown from the right: hand and wings of that side are drawn back, and flung across.
const DRAWN = change(HOVER, {
  up: 0.24,
  turn: -0.55,
  chest: [-0.05, -0.35],
  head: [0, 0.7],
  right: {
    arm: [
      [0.82, 0.12, -0.56],
      [0.5, 0.72, -0.4],
    ],
    top: [0.35, 0.75, 0.3],
    low: [0.25, 0.7, 0.2],
  },
  left: {
    arm: [
      [0.3, -0.35, 0.88],
      [0.05, 0.1, 0.99],
    ],
    top: [-0.05, 0, 0],
  },
});
const FLUNG = change(HOVER, {
  up: 0.13,
  ahead: 0.1,
  lean: 0.2,
  turn: 0.5,
  chest: [0.12, 0.4],
  head: [-0.1, -0.7],
  right: {
    arm: [
      [0.12, 0.02, 0.99],
      [-0.35, -0.1, 0.93],
    ],
    leg: [0.45, 0.5, 0.7, 0.03],
    top: [-0.3, -0.85, -0.35],
    low: [-0.1, -0.7, -0.25],
  },
  left: {
    arm: [
      [0.75, -0.45, -0.48],
      [0.7, -0.5, -0.5],
    ],
    top: [0.15, 0.4, 0],
  },
});
const across: readonly Key[] = [
  [0, HOVER],
  [0.12, DRAWN, 'out'],
  [0.22, FLUNG, 'snap'],
  [0.38, change(FLUNG, { turn: 0.56, ahead: 0.06 })],
  [0.62, HOVER],
];

// Seen from the front or from behind a throw straight ahead cannot be told from standing still. So whoever faces the viewer
// throws down the picture, from high over the head, and whoever faces away throws up it, from beside the knee.
const HIGH_BACK = limbs(
  change(HOVER, {
    up: 0.34,
    lean: -0.12,
    turn: -0.3,
    chest: [-0.1, -0.2],
    head: [0, 0.45],
    both: { top: [0.75, 0.35, 0.35], low: [0.55, 0.3, 0.2] },
  }),
  {
    right: [
      [-0.5, 0.82, -0.25],
      [0.1, 0.95, -0.3],
    ],
    left: [
      [0.4, -0.3, 0.85],
      [0.1, -0.5, 0.85],
    ],
  },
);
const DOWN_AT = limbs(
  change(HOVER, {
    up: 0.12,
    lean: 0.62,
    turn: 0.25,
    chest: [0.18, 0.2],
    head: [-0.5, -0.4],
    both: { top: [-0.75, -0.55, -0.5], low: [0.35, 0.35, 0.1] },
    left: { leg: [0.35, 0.75, 0.7, 0.05] },
    right: { leg: [0.6, 0.4, 0.8, 0.04] },
  }),
  {
    right: [
      [-0.12, -0.72, 0.68],
      [0.06, -0.92, 0.4],
    ],
    left: [
      [0.75, 0.2, -0.6],
      [0.6, 0.45, -0.6],
    ],
  },
);
const LOW_BACK = limbs(
  change(HOVER, {
    up: 0.08,
    lean: 0.34,
    turn: -0.3,
    chest: [0.1, -0.2],
    head: [-0.3, 0.4],
    both: { top: [-0.7, 0.3, -0.35], low: [-0.4, 0.3, -0.3] },
    left: { leg: [-0.7, 1.35, 0.5, 0.05] },
  }),
  {
    right: [
      [-0.6, -0.72, -0.3],
      [-0.5, -0.8, 0.1],
    ],
    left: [
      [0.4, 0.2, 0.85],
      [0.1, 0.5, 0.8],
    ],
  },
);
const UP_AT = limbs(
  change(HOVER, {
    up: 0.56,
    lean: -0.2,
    turn: 0.3,
    chest: [-0.18, 0.2],
    head: [-0.35, -0.3],
    both: { top: [0.34, 0.1, 0.12], low: [0.62, 0.1, 0.25] },
    left: { leg: [0.05, 0.3, 0.8, 0.03] },
    right: { leg: [0.3, 0.6, 0.8, 0.03] },
  }),
  {
    right: [
      [-0.42, 0.9, 0.1],
      [-0.12, 1, 0.1],
    ],
    left: [
      [0.7, -0.65, -0.2],
      [0.6, -0.75, -0.25],
    ],
  },
);
const thrown = (dir: number): readonly Key[] => {
  const rise = rises(dir);
  if (!rise) return across;
  const [back, out] = rise < 0 ? [HIGH_BACK, DOWN_AT] : [LOW_BACK, UP_AT];
  return [
    [0, HOVER],
    [0.12, back, 'out'],
    [0.22, out, 'snap'],
    [0.38, out],
    [0.62, HOVER],
  ];
};
/** Both sides do what the right one does. */
const alike = (p: SoulPose): SoulPose => ({
  ...p,
  turn: 0,
  chest: [p.chest[0], 0],
  head: [p.head[0], 0],
  left: { ...p.right, leg: p.left.leg },
});

// Arms crossed over the chest and all wings back, then everything opens at once.
const FURLED = change(HOVER, {
  up: 0.36,
  lean: -0.14,
  chest: [0.1, 0],
  head: [0.2, 0],
  both: {
    arm: [
      [0.3, -0.42, 0.86],
      [-0.72, 0.52, 0.46],
    ],
    leg: [-0.5, 1.15, 0.6, 0.02],
    top: [0.5, 0.95, 0.35],
    low: [0.4, 0.85, 0.3],
  },
});
const UNFURLED = change(HOVER, {
  up: 0.2,
  ahead: 0.12,
  lean: 0.22,
  chest: [-0.12, 0],
  head: [-0.16, 0],
  both: {
    arm: [
      [0.8, -0.02, 0.6],
      [0.72, 0.1, 0.68],
    ],
    leg: [0.4, 0.4, 0.75, 0.05],
    top: [-0.2, -0.7, -0.3],
    low: [-0.05, -0.65, -0.25],
  },
});

// Up with all six wings overhead, and down.
const RAISED = change(HOVER, {
  up: 0.78,
  lean: -0.1,
  chest: [-0.12, 0],
  head: [0.22, 0],
  both: {
    arm: [
      [0.5, 0.84, 0.1],
      [0.16, 0.98, 0.1],
    ],
    leg: [-0.75, 1.35, 0.6, 0.04],
    top: [0.45, 0.3, 0.4],
    low: [1.15, 0.3, 0.45],
    ear: 0.25,
  },
});
const SLAMMED = change(HOVER, {
  up: 0.03,
  lean: 0.34,
  chest: [0.2, 0],
  head: [-0.2, 0],
  both: {
    arm: [
      [0.62, -0.7, 0.35],
      [0.5, -0.8, 0.3],
    ],
    leg: [-0.75, 1.3, 0.35, 0.14],
    top: [-1.35, 0.05, -0.45],
    low: [-0.55, 0.1, -0.4],
    ear: -0.3,
  },
});

// Folded up in its own wings, then wide open under the sky.
const FOLDED = change(HOVER, {
  up: 0.3,
  chest: [0.22, 0],
  head: [0.42, 0],
  both: {
    arm: [
      [0.28, -0.6, 0.75],
      [-0.55, 0.6, 0.58],
    ],
    leg: [-0.3, 0.75, 0.6, 0.01],
    top: [-0.7, -0.95, -0.35],
    low: [-0.35, -1.05, -0.4],
  },
});
const GLORY = change(HOVER, {
  up: 0.82,
  lean: -0.08,
  chest: [-0.2, 0],
  head: [-0.38, 0],
  both: {
    arm: [
      [0.8, 0.44, 0.24],
      [0.66, 0.7, 0.28],
    ],
    leg: [0.14, 0.28, 0.8, 0.02],
    top: [0.22, 0.05, 0.12],
    low: [0.42, 0.05, 0.2],
    ear: 0.3,
  },
});
const ROUND = 2 * Math.PI;
/** Everything stretched out level, a wheel with six spokes. */
const WHEEL = limbs(
  change(HOVER, {
    up: 0.1,
    lean: 0.1,
    tilt: 0.16,
    head: [-0.05, 0.3],
    both: { top: [-0.28, 0, -0.12], low: [0.3, 0.1, 0.05], leg: [-0.1, 0.9, 0.7, 0.04], ear: 0.2 },
  }),
  {
    left: [
      [1, 0.12, 0],
      [1, 0.16, 0.05],
    ],
    right: [
      [-1, 0, 0],
      [-1, -0.05, 0.05],
    ],
  },
);
/** High up, a lance of light held back over the shoulder. */
const LIFTED = limbs(
  change(HOVER, {
    up: 0.86,
    lean: -0.24,
    turn: -0.4,
    chest: [-0.15, -0.3],
    head: [0.05, 0.6],
    both: { top: [0.5, 0.35, 0.25], low: [0.7, 0.3, 0.3], leg: [0.3, 0.7, 0.8, 0.03] },
  }),
  {
    right: [
      [-0.55, 0.7, -0.5],
      [0, 0.9, 0.1],
    ],
    left: [
      [0.2, 0.15, 0.95],
      [0, 0, 1],
    ],
  },
);
const hurled = (rise: number): SoulPose =>
  limbs(
    change(HOVER, {
      up: 0.7,
      ahead: 0.14,
      lean: 0.46 - 0.3 * rise,
      turn: 0.4,
      chest: [0.12, 0.3],
      head: [-0.35, -0.55],
      both: { top: [0.1, 0.75, 0.1], low: [0.1, 0.7, 0.1], leg: [0.35, 0.5, 0.8, 0.04] },
    }),
    {
      right: [
        [0, -0.25 + 0.8 * rise, 1],
        [0.05, -0.4 + 0.8 * rise, 0.9],
      ],
      left: [
        [0.7, -0.4, -0.5],
        [0.6, -0.4, -0.6],
      ],
    },
  );
const CALLING: Arm = [
  [0.55, 0.82, 0.15],
  [0.34, 0.93, 0.1],
];
const [firstLight, lastLight] = [SOUL_BLOWS.ser5.hits[0]!, SOUL_BLOWS.ser5.hits.at(-1)!];

const BLOWS = {
  ser1: (t: number, dir: number) => along(thrown(dir), t),
  ser2: (t: number, dir: number) =>
    mirrored(
      along(
        thrown(dir).map(([s, p, how]) => [s, handed(p), how] as const),
        t,
      ),
    ),
  ser3: (t: number, dir: number) => {
    const rise = rises(dir);
    const [back, out] = !rise
      ? [FURLED, UNFURLED]
      : rise < 0
        ? [alike(HIGH_BACK), alike(DOWN_AT)]
        : [alike(LOW_BACK), alike(UP_AT)];
    return along(
      [
        [0, HOVER],
        [0.2, back, 'out'],
        [0.34, out, 'snap'],
        [0.52, change(out, { ahead: 0.06, up: out.up - 0.04 })],
        [0.84, HOVER],
      ],
      t,
    );
  },
  ser4: (t: number) =>
    along(
      [
        [0, HOVER],
        [0.36, RAISED, 'out'],
        [0.44, change(RAISED, { up: 0.82 })],
        [0.56, SLAMMED, 'snap'],
        [0.8, change(SLAMMED, { up: 0.07 })],
        [1.2, HOVER],
      ],
      t,
    ),
  // A wheel of six wings close to the ground, twice round; then up, and the lance leaves its hand.
  ser5: (t: number, dir: number) => {
    const { seconds } = SOUL_BLOWS.ser5;
    const [from, to] = [firstLight - 0.2, SOUL_BLOWS.ser5.hits.at(-2)! + 0.1];
    const spin = (p: SoulPose, u: number): SoulPose => ({ ...p, turn: p.turn - 2 * ROUND * u });
    if (t > from && t < to) return spin(WHEEL, (t - from) / (to - from));
    const wind = change(FURLED, { up: 0.12, turn: 0.9, head: [0.1, -0.6] });
    const rise = rises(dir);
    return t <= from
      ? along(
          [
            [0, HOVER],
            [0.4, wind, 'out'],
            [from - 0.22, wind],
            [from, WHEEL, 'snap'],
          ],
          t,
        )
      : along(
          [
            [to, spin(WHEEL, 1)],
            [lastLight - 0.1, spin(LIFTED, 1), 'out'],
            [lastLight, spin(hurled(rise), 1), 'snap'],
            [lastLight + 0.22, spin(hurled(rise), 1)],
            [seconds, spin(HOVER, 1)],
          ],
          t,
        );
  },
  // Calls with both hands, and holds the gate open.
  ser6: (t: number) => {
    const { hits, seconds } = SOUL_BLOWS.ser6;
    const pose = along(
      [
        [0, HOVER],
        [0.4, FOLDED],
        [0.62, FOLDED],
        [1.05, change(GLORY, { up: 0.98, head: [-0.55, 0], both: { arm: CALLING } }), 'out'],
        [hits.at(-1)! + 0.25, change(GLORY, { up: 1.05, head: [-0.55, 0], both: { arm: CALLING } })],
        [seconds, HOVER],
      ],
      t,
    );
    return t > 1 && t < 2.5 ? beat(pose, (t - 1) / 0.5, 0.2, 0.02) : pose;
  },
};
/** Hovering looks the same whichever hand strikes: in the mirror its higher knee would jump to the other side. */
const handed = (p: SoulPose): SoulPose => (p === HOVER ? mirrored(HOVER) : p);

export const SERAPH = {
  stand: { seconds: 1.8, pose: (u: number) => beat(HOVER, u, 0.24, 0.035) },
  walk: { seconds: 0.9, pose: (u: number) => beat(GLIDE, u, 0.36, 0.03) },
  run: { seconds: 0.6, pose: (u: number) => beat(RUSH, u, 0.46, 0.035) },
  blows: BLOWS,
};
