import * as THREE from 'three';
import { pole, solid } from './blades';

/**
 * What is worn round the neck, on the back and at the hips. All in metres, +y up, +z the way the person looks and +x their
 * left hand. A neck piece starts from the foot of the neck, a back piece from between the shoulder blades on the skin of
 * the back, and a waist piece from the middle of the hips.
 */
export interface Wearable {
  parts: THREE.Object3D[];
  /** Moves what hangs loose: `u` is how far the clip has got, 0 to 1. */
  work?: (clip: string, u: number) => void;
  /** How far it stands out from the back, so that a weapon is slung over it and not through it. */
  deep?: number;
}
type Make = (color: string) => Wearable;

const put = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.position.set(x, y, z);
  return o;
};
const spin = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};
const ball = (r: number, m: THREE.Material, [x, y, z] = [1, 1, 1]) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
  mesh.scale.set(x, y, z);
  return mesh;
};
const box = (w: number, h: number, d: number, m: THREE.Material) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
/** A ring lying round the neck, a little lower in front. */
const collar = (r: number, thick: number, m: THREE.Material, tip = 0.16) =>
  spin(new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 28), m), Math.PI / 2 + tip);
const tint = (color: string, by: number) =>
  `#${new THREE.Color(color).lerp(new THREE.Color(by > 0 ? '#ffffff' : '#000000'), Math.abs(by)).getHexString()}`;
const GOLD = '#f2c14e';

/** Seated clips, in which whatever hangs down has to go somewhere. */
const SITS = /^(sit|ground|squat|ride|row|steer)$/;
const RUNS = /(_run|^run)$/;
const WALKS = /(_walk|_draw|^walk)$/;
/** How strongly the wind of one's own steps lifts what hangs loose. */
const lift = (clip: string) => (RUNS.test(clip) ? 1 : WALKS.test(clip) ? 0.4 : 0.06);
const beat = (u: number, late = 0) => Math.sin(u * Math.PI * 2 - late);

/** A cloth of `across` by `down` squares that `shape` puts in place, again for every picture. */
function cloth(
  across: number,
  down: number,
  m: THREE.Material,
  shape: (s: number, t: number, clip: string, u: number) => readonly [number, number, number],
): { mesh: THREE.Mesh; work: (clip: string, u: number) => void } {
  const g = new THREE.PlaneGeometry(1, 1, across, down);
  const at = g.attributes.position as THREE.BufferAttribute;
  const work = (clip: string, u: number) => {
    let i = 0;
    for (let row = 0; row <= down; row++)
      for (let col = 0; col <= across; col++)
        at.setXYZ(i++, ...shape(col / across - 0.5, row / down, clip, u));
    at.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  };
  work('idle', 0);
  return { mesh: new THREE.Mesh(g, m), work };
}

/** The same strip hanging from a point: a scarf's end, a tail. */
function limb(
  n: number,
  long: number,
  thick: (k: number) => number,
  paint: (k: number) => THREE.Material,
): { root: THREE.Group; joints: THREE.Group[] } {
  const root = new THREE.Group();
  const joints: THREE.Group[] = [];
  let on = root;
  const step = long / n;
  for (let k = 0; k < n; k++) {
    const joint = new THREE.Group();
    if (k) joint.position.y = step;
    joint.add(pole(thick(k / n), thick((k + 1) / n), step * 1.06, 0, paint(k / n), 10));
    joint.add(ball(thick(k / n), paint(k / n)));
    on.add(joint);
    joints.push(joint);
    on = joint;
  }
  return { root, joints };
}

function cape(color: string, royal: boolean): Wearable {
  const LONG = royal ? 1 : 0.88;
  const lining = solid(tint(color, -0.25));
  const main = cloth(12, 12, solid(color, 0.04), (s, t, clip, u) => {
    const sits = SITS.test(clip);
    const wind = lift(clip);
    // Round the shoulders at the top, wide at the hem.
    const half = 0.165 + 0.13 * t;
    const a = s * 2.1;
    const long = sits ? LONG * 0.55 : LONG;
    const out = wind * (0.42 * t ** 1.5 + 0.035 * t * beat(u * 2, t * 4 + s * 2));
    const fold = 0.014 * t * Math.cos(s * 26);
    return [
      Math.sin(a) * half * (1 + 0.1 * t),
      0.115 -
        0.045 * Math.abs(s * 2) ** 2 -
        long * t * (1 - 0.32 * wind * t) -
        (sits ? 0 : 0.012 * Math.cos(s * 13) * t),
      -0.062 - (Math.cos(a) - 0.5) * 0.12 - 0.05 * Math.sin(Math.min(1, t * 2.2) * 1.57) - out - fold,
    ];
  });
  const parts: THREE.Object3D[] = [main.mesh];
  if (royal) {
    const fur = solid('#fdf8f0', 0.12);
    // White fur round the shoulders.
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12 - 0.5) * 3.5;
      parts.push(
        put(
          ball(0.043, fur),
          Math.sin(a) * 0.158,
          0.115 - 0.02 * Math.abs(Math.sin(a)),
          -0.02 - Math.cos(a) * 0.085,
        ),
      );
    }
    parts.push(put(ball(0.026, solid(GOLD, 0.25)), 0, 0.075, 0.115));
  } else {
    // A collar that stands and a clasp in front.
    const neck = spin(
      new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.13, 0.055, 24, 1, true), lining),
      0.14,
    );
    parts.push(put(neck, 0, 0.12, 0.004), put(ball(0.02, solid(GOLD, 0.25)), 0, 0.092, 0.13));
  }
  return { parts, work: main.work, deep: 0.03 };
}

function scarf(color: string, stripe: string | null): Wearable {
  const wool = solid(color, 0.04);
  const other = solid(stripe ?? tint(color, 0.22), 0.04);
  const paint = (k: number) => (Math.round(k * 6) % 2 ? other : wool);
  const tail = limb(6, 0.32, () => 0.03, paint);
  const short = limb(4, 0.19, () => 0.03, paint);
  for (const { joints } of [tail, short])
    for (const j of joints) j.children.forEach((c) => (c.scale.z = 0.42));
  put(tail.root, 0.055, 0.0, 0.112);
  put(short.root, -0.012, 0.0, 0.122);
  return {
    parts: [
      put(collar(0.1, 0.04, wool), 0, 0.04, 0.012),
      put(spin(collar(0.102, 0.028, other, 0.05)), 0, 0.072, 0.008),
      put(ball(0.038, wool, [1.15, 1, 0.8]), 0.02, 0.018, 0.115),
      tail.root,
      short.root,
    ],
    work: (clip, u) => {
      const wind = lift(clip);
      tail.root.rotation.set(Math.PI - 0.1, 0, -0.1 + 0.6 * wind);
      short.root.rotation.set(Math.PI - 0.12, 0, 0.12 - 0.1 * wind);
      tail.joints.forEach((j, k) => k && (j.rotation.z = 0.12 * wind * beat(u * 2, k * 0.8)));
    },
  };
}

function tail(color: string, fox: boolean): Wearable {
  const fur = solid(color, 0.05);
  const tip = solid(fox ? '#fff6ea' : tint(color, 0.12), 0.1);
  const n = fox ? 9 : 10;
  const { root, joints } = limb(
    n,
    fox ? 0.62 : 0.6,
    fox ? (k) => 0.026 + 0.078 * Math.sin(Math.min(1, k * 1.12) * Math.PI) ** 0.8 : (k) => 0.022 - 0.006 * k,
    (k) => ((fox ? k > 0.68 : k > 0.82) ? tip : fur),
  );
  joints.at(-1)!.add(put(ball(fox ? 0.03 : 0.0165, tip), 0, (fox ? 0.62 : 0.6) / n));
  if (fox) joints.at(-1)!.add(put(spin(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 10), tip)), 0, 0.1));
  put(root, 0, 0.015, -0.095);
  return {
    parts: [root],
    work: (clip, u) => {
      const sits = SITS.test(clip);
      const wind = lift(clip);
      // Out behind, then up; at a run it streams, seated it curls round beside the hip.
      root.rotation.set(sits ? -1.5 : -2.05 + 0.35 * wind, 0, 0.16 * beat(u) + (sits ? 1.05 : 0));
      joints.forEach((j, k) => {
        if (!k) return;
        j.rotation.x = sits ? 0.05 : (0.26 - 0.17 * wind) * (fox ? 0.9 : 1);
        j.rotation.z = 0.11 * beat(u, k * 0.55) + (sits ? 0.2 : 0);
      });
    },
  };
}

const WEARABLES: Record<string, Make> = {
  // ---- neck ----
  pendant: (c) => ({
    parts: [
      put(collar(0.1, 0.004, solid(GOLD), 0.42), 0, 0.007, 0.015),
      put(ball(0.022, solid(GOLD), [0.91, 1.24, 0.53]), 0, -0.056, 0.117),
      put(ball(0.018, solid(c, 0.2), [0.91, 1.24, 0.52]), 0, -0.056, 0.122),
    ],
  }),
  tie: (c) => {
    const silk = solid(c);
    const blade = put(box(0.049, 0.192, 0.012, silk), 0, -0.11, 0.129);
    blade.rotation.x = -0.14;
    return {
      parts: [
        put(collar(0.079, 0.008, silk), 0, 0.015, 0.012),
        put(ball(0.026, silk), 0, 0, 0.109),
        blade,
        put(
          spin(new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.038, 4), silk), Math.PI, Math.PI / 4),
          0,
          -0.221,
          0.142,
        ),
        put(box(0.061, 0.009, 0.02, solid(GOLD)), 0, -0.143, 0.142),
        ...[0.052, 0.087, 0.178].map((y) =>
          put(spin(box(0.052, 0.009, 0.004, solid('#f0c28f')), 0, 0, 0.37), 0, -y, 0.121 + y * 0.14),
        ),
      ],
    };
  },
  scarf: (c) => scarf(c, null),
  noel_scarf: (c) => scarf(c, '#fff7ee'),
  bow_tie: (c) => {
    const silk = solid(c, 0.08);
    const wing = (k: 1 | -1) => {
      const w = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.062, 4), silk);
      w.scale.z = 0.5;
      return put(spin(w, 0, 0, k * (Math.PI / 2)), k * 0.034, 0.004, 0.106);
    };
    return {
      parts: [
        put(collar(0.082, 0.009, silk), 0, 0.018, 0.008),
        wing(1),
        wing(-1),
        put(ball(0.016, solid(tint(c, 0.2))), 0, 0.004, 0.115),
      ],
    };
  },
  bell: (c) => ({
    parts: [
      put(collar(0.084, 0.014, solid('#b91c3c', 0.05)), 0, 0.018, 0.008),
      put(ball(0.03, solid(c, 0.2)), 0, -0.022, 0.112),
      put(box(0.034, 0.006, 0.012, solid('#5b3a12')), 0, -0.03, 0.136),
      put(ball(0.008, solid('#5b3a12')), 0, -0.04, 0.133),
    ],
  }),
  headphones: (c) => {
    const shell = solid(c, 0.08);
    const cup = (k: 1 | -1) => [
      put(
        spin(
          new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.034, 18), shell),
          0.35,
          0,
          Math.PI / 2,
        ),
        k * 0.098,
        -0.012,
        0.078,
      ),
      put(
        spin(
          new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.038, 18), solid('#38bdf8', 0.35)),
          0.35,
          0,
          Math.PI / 2,
        ),
        k * 0.099,
        -0.012,
        0.078,
      ),
    ];
    // Open in front: the band lies round the back of the neck.
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.015, 8, 24, Math.PI * 1.15), shell);
    hoop.rotation.set(Math.PI / 2 + 0.1, 0, 0);
    hoop.rotation.order = 'YXZ';
    hoop.rotation.z = Math.PI - Math.PI * 0.075;
    return { parts: [put(hoop, 0, 0.02, 0.02), ...cup(1), ...cup(-1)] };
  },
  pearls: (c) => ({
    parts: Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const front = Math.max(0, Math.cos(a));
      return put(
        ball(0.0145, solid(c, 0.3)),
        Math.sin(a) * 0.1,
        0.028 - 0.052 * front,
        0.012 + Math.cos(a) * 0.105,
      );
    }),
  }),
  fairy_lights: () => {
    const HUES = ['#f43f5e', '#fde047', '#4ade80', '#60a5fa', '#f472b6'];
    const wire = solid('#1f3b2d');
    const parts: THREE.Object3D[] = [];
    const N = 34;
    // Twice round the body, from one shoulder down to the other hip.
    const on = (k: number) => {
      const a = (k / N) * Math.PI * 4 + 0.4;
      const wide = 0.182 - 0.014 * Math.sin((k / N) * Math.PI);
      return new THREE.Vector3(
        Math.sin(a) * wide,
        0.005 - 0.3 * (k / N) + 0.035 * Math.sin(a),
        Math.cos(a) * (wide * 0.92),
      );
    };
    const up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < N; k++) {
      const [p, q] = [on(k), on(k + 1)];
      const way = q.clone().sub(p);
      const cord = pole(0.0055, 0.0055, 1, -0.5, wire, 5);
      cord.scale.y = way.length();
      cord.quaternion.setFromUnitVectors(up, way.clone().normalize());
      cord.position.copy(p).addScaledVector(way, 0.5);
      parts.push(cord);
      if (k % 2 === 0)
        parts.push(
          put(ball(0.0165, solid(HUES[(k / 2) % HUES.length]!, 0.9)), p.x * 1.07, p.y - 0.012, p.z * 1.07),
        );
    }
    return { parts };
  },
  // ---- back ----
  cape: (c) => cape(c, false),
  royal_cape: (c) => cape(c, true),
  backpack: (c) => {
    const body = solid(c);
    const dark = solid(tint(c, -0.35));
    const strap = solid('#5b3a21');
    const bag = ball(0.155, body, [0.95, 1.12, 0.66]);
    const roll = spin(pole(0.043, 0.043, 0.27, -0.135, solid('#e0a35b'), 14), 0, 0, Math.PI / 2);
    return {
      parts: [
        put(bag, 0, -0.1, -0.15),
        put(ball(0.075, dark, [1.25, 0.95, 0.6]), 0, -0.17, -0.23),
        put(box(0.09, 0.016, 0.02, solid(GOLD, 0.15)), 0, -0.125, -0.268),
        put(roll, 0, 0.085, -0.15),
        ...[1, -1].flatMap((k) => [
          put(spin(ringOf(0.046, 0.007, strap), 0, Math.PI / 2, 0), k * 0.08, 0.085, -0.15),
          // Straps over the shoulders.
          put(spin(box(0.026, 0.24, 0.014, strap), 0.06, 0, k * 0.1), k * 0.088, -0.02, 0.118),
          put(spin(box(0.026, 0.018, 0.25, strap), 0.1, 0, 0), k * 0.082, 0.098, 0.0),
        ]),
        put(spin(pole(0.024, 0.024, 0.1, -0.05, solid('#7dd3fc', 0.15), 12)), 0.155, -0.15, -0.15),
      ],
      deep: 0.12,
    };
  },
  basket: (c) => {
    const cane = solid(c);
    const dark = solid(tint(c, -0.3));
    const parts: THREE.Object3D[] = [put(spin(pole(0.085, 0.125, 0.32, -0.16, cane, 14)), 0, -0.1, -0.165)];
    for (const [y, r] of [
      [-0.25, 0.09],
      [-0.17, 0.1],
      [-0.09, 0.11],
      [-0.01, 0.12],
      [0.058, 0.128],
    ] as const)
      parts.push(put(spin(ringOf(r, 0.008, dark), Math.PI / 2), 0, y, -0.165));
    // Greens from the garden look over the rim.
    for (const [x, z, turn, hue] of [
      [-0.05, -0.14, 0.3, '#4ade80'],
      [0.03, -0.1, -0.2, '#22c55e'],
      [0.06, -0.16, -0.5, '#86efac'],
    ] as const)
      parts.push(put(spin(ball(0.045, solid(hue, 0.05), [0.7, 1.5, 0.7]), 0, 0, turn), x, 0.1, z - 0.035));
    parts.push(put(ball(0.035, solid('#f97316', 0.05)), -0.02, 0.085, -0.225));
    for (const k of [1, -1]) {
      parts.push(put(spin(box(0.022, 0.24, 0.012, dark), 0.06, 0, k * 0.1), k * 0.088, -0.02, 0.118));
      parts.push(put(spin(box(0.022, 0.016, 0.2, dark), 0.1, 0, 0), k * 0.082, 0.098, 0.03));
    }
    return { parts, deep: 0.13 };
  },
  gift_sack: (c) => {
    const red = solid(c, 0.05);
    const cord = solid(GOLD, 0.2);
    return {
      parts: [
        put(ball(0.2, red, [0.98, 1.05, 0.78]), 0, -0.16, -0.17),
        put(spin(pole(0.055, 0.1, 0.1, 0, red, 14), 0, 0, 0.18), 0.05, 0.05, -0.15),
        put(spin(ringOf(0.058, 0.013, cord), Math.PI / 2, 0.18), 0.045, 0.062, -0.15),
        // Two parcels that would not go in.
        put(spin(box(0.1, 0.09, 0.09, solid('#2f8f4e', 0.05)), 0.2, 0.5, 0.35), -0.03, 0.12, -0.15),
        put(spin(box(0.104, 0.018, 0.094, solid('#fff7ee', 0.1)), 0.2, 0.5, 0.35), -0.03, 0.12, -0.15),
        put(ball(0.022, solid('#fff7ee', 0.1)), -0.045, 0.17, -0.14),
        put(spin(pole(0.014, 0.014, 0.17, 0, solid('#fff7ee', 0.1), 8), 0, 0, -0.3), 0.08, 0.08, -0.13),
        put(spin(ringOf(0.034, 0.014, red, Math.PI), 0, 0, -0.3), 0.164, 0.232, -0.13),
        put(ball(0.045, solid('#fff7ee', 0.1), [1, 0.9, 0.2]), 0.07, -0.12, -0.32),
      ],
      deep: 0.2,
    };
  },
  // ---- waist ----
  pouch: (c) => {
    const skin = solid(c);
    return {
      parts: [
        put(spin(ringOf(0.125, 0.013, solid(tint(c, -0.35))), Math.PI / 2 + 0.08, 0.12), 0, 0.045, 0),
        put(ball(0.055, skin, [0.6, 1, 1]), 0.142, 0.0, 0.03),
        put(ball(0.052, solid(tint(c, 0.16)), [0.66, 0.55, 1]), 0.146, 0.026, 0.03),
        put(ball(0.01, solid(GOLD, 0.25)), 0.178, 0.008, 0.03),
      ],
    };
  },
  cat_tail: (c) => tail(c, false),
  fox_tail: (c) => tail(c, true),
};
const NECK = new Set([
  'scarf',
  'noel_scarf',
  'bow_tie',
  'bell',
  'headphones',
  'pearls',
  'fairy_lights',
  'pendant',
  'tie',
]);
const WAIST = new Set(['pouch', 'cat_tail', 'fox_tail']);

/** Which part of the body a piece hangs on, or null when it is not one of these. */
export const wearablePlace = (kind: string): 'neck' | 'behind' | 'waist' | null =>
  !Object.hasOwn(WEARABLES, kind) ? null : NECK.has(kind) ? 'neck' : WAIST.has(kind) ? 'waist' : 'behind';
export const buildWearable = (kind: string, color: string): Wearable | null =>
  Object.hasOwn(WEARABLES, kind) ? WEARABLES[kind]!(color) : null;

function ringOf(r: number, thick: number, m: THREE.Material, arc = Math.PI * 2): THREE.Mesh {
  return new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 24, arc), m);
}
