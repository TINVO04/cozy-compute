import * as THREE from 'three';
import { pole, solid } from './blades';

/**
 * The eight rods, each with its own grip, shaft, rings and reel. Points up along +y with the grip at the origin; the
 * reel and the line rings are on the -z side, which is the underside when the rod is held out.
 */
export interface RodLook {
  /** Colours of the shaft from the grip to the point. */
  shaft: readonly string[];
  glow: number;
  /** Radius at the thick and the thin end. */
  thick: readonly [number, number];
  /** Bindings on the shaft, and the rings the line runs through. */
  bands: string;
  rings: string | null;
  grip: () => THREE.Object3D[];
  /** Turns about x; the middle is the axle. */
  reel: () => THREE.Object3D[];
  /** Grows on one of the shaft's pieces, `step` metres long. */
  trim?: (piece: number, step: number) => THREE.Object3D[];
  end?: () => THREE.Object3D[];
}

const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0): T => {
  o.position.set(x, y, z);
  return o;
};
const turned = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.rotation.set(x, y, z);
  return o;
};
const sized = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.scale.set(x, y, z);
  return o;
};
const ball = (r: number, m: THREE.Material, detail = 1) =>
  new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), m);
const cone = (r: number, long: number, m: THREE.Material, sides = 5) => {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, long, sides), m);
  mesh.geometry.translate(0, long / 2, 0);
  return mesh;
};
const hoop = (r: number, thick: number, m: THREE.Material) =>
  new THREE.Mesh(new THREE.TorusGeometry(r, thick, 6, 14), m);
/** A wheel on the reel's axle. */
const wheel = (r: number, wide: number, m: THREE.Material, x = 0) =>
  at(turned(new THREE.Mesh(new THREE.CylinderGeometry(r, r, wide, 16), m), 0, 0, Math.PI / 2), x, 0);
const handle = (metal: THREE.Material, knob: THREE.Material, x: number, long = 0.075, two = false) => [
  at(pole(0.01, 0.01, long * (two ? 2 : 1), two ? -long : 0, metal, 6), x, 0),
  at(ball(0.021, knob), x + 0.012, long),
  ...(two ? [at(ball(0.021, knob), x + 0.012, -long)] : []),
];
/** Two handles of `skin` with the bare rod showing between them. */
const splitGrip = (skin: string, cap: THREE.Material, butt = cap) => [
  pole(0.03, 0.025, 0.15, -0.25, solid(skin)),
  pole(0.014, 0.014, 0.12, -0.11, solid('#20242e')),
  pole(0.025, 0.03, 0.17, 0, solid(skin)),
  pole(0.032, 0.02, 0.03, 0.165, cap),
  pole(0.034, 0.034, 0.035, -0.28, butt),
];

const LOOKS: Record<string, () => RodLook> = {
  // Broken off a tree this morning: string round the handle, a wooden spool, leaves left on.
  rod_twig: () => ({
    shaft: ['#6f431c', '#7c4d22', '#8b5a2b', '#9c6b38'],
    glow: 0,
    thick: [0.024, 0.009],
    bands: '#5a3515',
    rings: null,
    grip: () => [
      pole(0.027, 0.024, 0.5, -0.25, solid('#6f431c'), 7),
      ...[-0.13, -0.09, -0.05, 0.01, 0.05].map((y) => pole(0.031, 0.031, 0.022, y, solid('#d9c39a'), 7)),
    ],
    reel: () => [
      wheel(0.034, 0.05, solid('#efe6cf')),
      wheel(0.046, 0.014, solid('#8a5a2b'), 0.03),
      wheel(0.046, 0.014, solid('#8a5a2b'), -0.03),
    ],
    trim: (k, step) => {
      if (k !== 2 && k !== 4 && k !== 6) return [];
      const side = k === 4 ? -1 : 1;
      const twig = turned(cone(0.01, 0.09, solid('#7c4d22'), 5), 0, 0, -side * 0.9);
      const leaf = (x: number, y: number, turn: number, color: string) =>
        turned(sized(at(ball(0.05, solid(color, 0.15)), x, y), 0.5, 1.05, 0.3), 0, 0, turn);
      return [
        at(twig, 0, step * 0.4),
        leaf(side * 0.085, step * 0.4 + 0.06, -side * 0.9, '#5dbb45'),
        leaf(side * 0.05, step * 0.4 + 0.09, -side * 0.15, '#8ad95f'),
      ];
    },
  }),
  // Jointed bamboo with red silk and a big brass centre-pin.
  rod_wooden: () => ({
    shaft: ['#c98a3c', '#d79b4b', '#e2ac5d', '#ecc07a'],
    glow: 0.05,
    thick: [0.022, 0.009],
    bands: '#b3271e',
    rings: '#c99a3a',
    grip: () => splitGrip('#a5672f', solid('#c99a3a', 0.15)),
    reel: () => {
      const brass = solid('#d9a53f', 0.2);
      return [
        wheel(0.07, 0.03, solid('#7a4a22')),
        wheel(0.074, 0.01, brass, 0.02),
        wheel(0.02, 0.05, brass),
        ...[0, 1, 2].map((i) =>
          at(ball(0.013, solid('#4a2a12')), 0.027, Math.cos(i * 2.09) * 0.044, Math.sin(i * 2.09) * 0.044),
        ),
        ...handle(brass, solid('#5a2f12'), 0.034, 0.05),
      ];
    },
  }),
  // Bright blue glass, white rings and a neat spinning reel.
  rod_fiberglass: () => ({
    shaft: ['#0b6fb4', '#1290d8', '#38b6f5', '#bfeaff'],
    glow: 0.22,
    thick: [0.02, 0.008],
    bands: '#ffffff',
    rings: '#e8f4fb',
    grip: () => splitGrip('#d8ab74', solid('#0b6fb4', 0.2)),
    reel: () => spinning('#f1f6fb', '#1290d8', '#0b3f68'),
  }),
  // Matt black with red thread, foam grips and an orange spool.
  rod_pro_carbon: () => ({
    shaft: ['#1b2130', '#1b2130', '#2a3246', '#ef4444'],
    glow: 0.12,
    thick: [0.021, 0.007],
    bands: '#ef4444',
    rings: '#ff9d2e',
    grip: () => splitGrip('#10131b', solid('#ef4444', 0.35)),
    reel: () => spinning('#262d3d', '#ff9d2e', '#ef4444'),
  }),
  // Gold with rubies; the reel is a sun, and a small crown closes the butt.
  rod_golden_legend: () => {
    const gold = solid('#f7b42c', 0.35);
    return {
      shaft: ['#d98a12', '#f0a51e', '#fbc23c', '#ffe68a'],
      glow: 0.35,
      thick: [0.023, 0.009],
      bands: '#c81e3a',
      rings: '#fff0ae',
      grip: () => [
        ...splitGrip('#7a1026', gold),
        ...[0, 1, 2, 3, 4].map((i) =>
          at(
            turned(cone(0.012, 0.05, gold), Math.PI, 0, 0),
            Math.cos(i * 1.257) * 0.026,
            -0.27,
            Math.sin(i * 1.257) * 0.026,
          ),
        ),
      ],
      reel: () => [
        wheel(0.052, 0.05, gold),
        ...Array.from({ length: 8 }, (_, i) =>
          turned(
            at(cone(0.016, 0.034, gold, 4), 0, Math.cos(i * 0.785) * 0.05, Math.sin(i * 0.785) * 0.05),
            i * 0.785,
            0,
            0,
          ),
        ),
        at(ball(0.028, solid('#e11d48', 0.7)), 0.03, 0),
        ...handle(solid('#fff0ae', 0.4), solid('#e11d48', 0.5), 0.045, 0.085, true),
      ],
      end: () => [at(ball(0.02, solid('#e11d48', 0.7)), 0, 0.01)],
    };
  },
  // From the deep: ridged like a spine, a shell for a reel, and a lure that glows like an anglerfish's.
  rod_abyssal: () => ({
    shaft: ['#2a1050', '#43188a', '#5b2bb8', '#22d3ee'],
    glow: 0.35,
    thick: [0.024, 0.009],
    bands: '#22d3ee',
    rings: null,
    grip: () => [
      pole(0.03, 0.024, 0.46, -0.27, solid('#160a30')),
      ...[-0.2, -0.13, -0.06, 0.01, 0.08, 0.15].map((y) =>
        pole(0.034, 0.028, 0.022, y, solid('#0e7490', 0.4)),
      ),
      at(turned(cone(0.026, 0.09, solid('#22d3ee', 0.6)), Math.PI, 0, 0), 0, -0.26),
    ],
    reel: () => {
      const shell = solid('#8b5cf6', 0.4);
      return [
        ...[0.066, 0.052, 0.038, 0.024].map((r, i) =>
          wheel(r, 0.022, i % 2 ? solid('#22d3ee', 0.55) : shell, i * 0.018),
        ),
        at(turned(cone(0.02, 0.04, shell), 0, 0, -Math.PI / 2), 0.062, 0),
        ...handle(solid('#a5f3fc', 0.4), solid('#22d3ee', 0.7), -0.022, 0.08),
      ];
    },
    trim: (k, step) =>
      k < 6
        ? [0.25, 0.75].map((u) =>
            at(
              turned(cone(0.012, 0.055 - k * 0.005, solid('#7c3aed', 0.4), 4), 0.9, 0, 0),
              0,
              step * u,
              0.014,
            ),
          )
        : [],
    end: () => {
      const stalk = turned(pole(0.007, 0.005, 0.07, 0, solid('#5b2bb8', 0.4), 5), -1.1, 0, 0);
      return [stalk, at(ball(0.036, solid('#67f5ff', 1)), 0, 0.03, -0.075)];
    },
  }),
  // White and gold with small wings at the grip and a halo round the point.
  rod_divine_radiance: () => {
    const gold = solid('#ffd766', 0.55);
    const white = solid('#ffffff', 0.45);
    return {
      shaft: ['#eef3fa', '#ffffff', '#fff7d6', '#ffe58a'],
      glow: 0.45,
      thick: [0.022, 0.009],
      bands: '#ffcf4d',
      rings: '#ffcf4d',
      grip: () => [
        ...splitGrip('#dfe8f5', gold),
        ...[1, -1].flatMap((s) =>
          [0, 1, 2].map((i) =>
            at(
              turned(
                sized(ball(0.055 - i * 0.008, white), 0.4, 1.3 + i * 0.1, 0.28),
                0,
                0,
                -s * (0.55 + i * 0.45),
              ),
              s * (0.05 + i * 0.014),
              0.24 - i * 0.03,
            ),
          ),
        ),
      ],
      reel: () => [
        wheel(0.056, 0.04, white),
        at(turned(hoop(0.066, 0.012, gold), 0, Math.PI / 2, 0), 0, 0),
        at(ball(0.026, solid('#5cc8ff', 0.8)), 0.026, 0),
        ...handle(gold, solid('#5cc8ff', 0.7), 0.04, 0.082, true),
      ],
      end: () => [
        at(turned(hoop(0.052, 0.011, gold), Math.PI / 2 - 0.35, 0, 0), 0, 0.045),
        ball(0.02, white),
      ],
    };
  },
  // Night sky from violet to pink with stars on it; the reel is a ringed planet and a star sits at the end.
  rod_eternal_cosmos: () => {
    const star = solid('#fff3b0', 1);
    return {
      shaft: ['#23105e', '#4c1d95', '#8b2fd6', '#e879f9', '#ffc6f4'],
      glow: 0.45,
      thick: [0.024, 0.01],
      bands: '#e879f9',
      rings: '#ffd766',
      grip: () => [
        ...splitGrip('#1a0b45', solid('#e879f9', 0.6), solid('#ffd766', 0.5)),
        at(turned(hoop(0.05, 0.01, solid('#ffd766', 0.6)), 1.2, 0.35, 0), 0, 0.2),
      ],
      reel: () => [
        ball(0.055, solid('#ff9d5c', 0.45), 2),
        at(turned(hoop(0.082, 0.012, solid('#ffe08a', 0.7)), 0.3, Math.PI / 2 - 0.35, 0), 0, 0),
        ...handle(solid('#f5d0fe', 0.5), star, 0.056, 0.08),
      ],
      trim: (k, step) => [at(ball(0.013, star, 0), (k % 2 ? 1 : -1) * 0.018, step * 0.55, 0.012)],
      end: () => [0, 1, 2, 3, 4].map((i) => at(turned(cone(0.02, 0.06, star, 4), 0, 0, i * 1.257), 0, 0.045)),
    };
  },
};

function spinning(body: string, spool: string, knob: string): THREE.Object3D[] {
  const metal = solid('#dbe4ee', 0.2);
  return [
    ball(0.036, solid(body, 0.15)),
    at(pole(0.044, 0.044, 0.022, 0, solid(body, 0.2)), 0, 0.02),
    at(pole(0.034, 0.034, 0.04, 0, solid(spool, 0.35)), 0, 0.04),
    at(pole(0.044, 0.044, 0.014, 0, metal), 0, 0.078),
    at(turned(hoop(0.046, 0.008, metal), 0.5, 0, 0), 0, 0.055, -0.01),
    at(turned(pole(0.009, 0.009, 0.08, 0, metal, 6), 0, 0, -1.25), 0.02, 0),
    at(ball(0.022, solid(knob, 0.3)), 0.1, 0.03),
  ];
}

export const rodLook = (id: string): RodLook => (LOOKS[id] ?? LOOKS.rod_twig!)();
/** A line ring standing off the underside of a shaft of radius `r`. */
export const lineRing = (color: string, r: number, size: number): THREE.Object3D => {
  const m = solid(color, 0.25);
  const g = new THREE.Group();
  g.add(
    at(turned(hoop(size, 0.007, m), Math.PI / 2, 0, 0), 0, 0, -r - size),
    pole(r + 0.005, r + 0.005, 0.024, -0.012, m),
  );
  return g;
};
