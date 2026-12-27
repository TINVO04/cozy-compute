import type { SwordConfig } from '@cozy/game-data';
import * as THREE from 'three';
import { at, ball, block, group, outlineOf, pole, slab, solid, spike, tassel, wrap } from './blades';
import { Rope } from './rope';

/**
 * What is not a sword: spears, axes, twin sabres, sword and shield, staffs and bows. As with the swords everything points
 * up along +y with the grip at the origin, in metres. What the left hand holds is a thing of its own, built the same way;
 * the back of the hand is its +z, so that is where a shield looks, and the wrist is its +x, so that is where a bow is drawn.
 */
export interface Arm3D {
  /** In the right hand. */
  main: THREE.Group;
  /** In the left hand. */
  off?: THREE.Group;
  /** From where to where the edge leaves a trail. */
  root: THREE.Object3D;
  tip: THREE.Object3D;
  /** The same for the blade in the left hand. */
  offRoot?: THREE.Object3D;
  offTip?: THREE.Object3D;
  /** Bends the bow: the string goes back to `hand`, a place in the bow's own space, or hangs straight. */
  draw?: (hand: THREE.Vector3 | null) => void;
  /** What hangs from it and swings. */
  rope?: Rope;
  /** Lays the drawn rope along these places, in the weapon's own space. */
  lay?: (places: readonly THREE.Vector3[]) => void;
  /** Whether it is out of the hand at a moment of a clip, 0 to 1. */
  away?: (clip: string, u: number) => boolean;
}
interface Making {
  main: (s: SwordConfig) => THREE.Group;
  off?: (s: SwordConfig) => THREE.Group;
  /** Where the edge begins and ends. */
  edge: readonly [number, number];
  /** On the back of somebody who stands about: +y is up, +x the right shoulder and +z away from the body. */
  back: (s: SwordConfig) => THREE.Group;
}

const turned = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};
const ringOf = (r: number, thick: number, material: THREE.Material, arc = Math.PI * 2) =>
  new THREE.Mesh(new THREE.TorusGeometry(r, thick, 6, 20, arc), material);
/** A flat round plate that looks along +z, a little domed. */
const plate = (r: number, deep: number, material: THREE.Material, sides = 24) => {
  const g = new THREE.SphereGeometry(r, sides, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateX(Math.PI / 2);
  g.scale(1, 1, deep / r);
  return new THREE.Mesh(g, material);
};
/** Both sides of something: once as it is and once mirrored. */
const both = (part: (s: 1 | -1) => THREE.Object3D) => [part(1), part(-1)];

// ---- spears ----
const SPEAR = { below: -0.55, head: 1.03 } as const;
const spearOf = (look: 'iron' | 'dragon') => (s: SwordConfig) => {
  const dragon = look === 'dragon';
  const metal = solid(s.bladeColor!, dragon ? 0.6 : 0.2);
  const trim = solid(s.glowColor!, dragon ? 0.6 : 0.15);
  const gold = solid(dragon ? '#f2b632' : '#c98f2f', 0.2);
  const g = group(
    pole(0.018, 0.018, SPEAR.head - SPEAR.below, SPEAR.below, solid(s.sheathColor!), 8),
    at(turned(spike(0.024, 0.12, gold), Math.PI), 0, SPEAR.below),
  );
  for (const y of [-0.52, -0.16, 0.2, 0.56]) g.add(pole(0.023, 0.023, 0.03, y, gold, 8));
  if (!dragon) {
    // A long leaf of steel with a collar of red horsehair below it.
    const leaf = slab(
      outlineOf(0.3, 12, (u) => {
        const w = u < 0.3 ? 0.016 + 0.034 * (u / 0.3) : 0.05 * (1 - (u - 0.3) / 0.7) ** 0.8;
        return [-w, w];
      }),
      0.03,
      metal,
    );
    g.add(at(leaf, 0, SPEAR.head + 0.03), pole(0.026, 0.02, 0.07, SPEAR.head - 0.02, gold, 8));
    const hair = solid(s.glowColor!, 0.12);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const lock = turned(spike(0.024, 0.17, hair, 5), Math.PI - 0.34 * Math.cos(a), 0, 0.34 * Math.sin(a));
      g.add(at(lock, 0.014 * Math.sin(a), SPEAR.head - 0.02, 0.014 * Math.cos(a)));
    }
    return g;
  }
  // A dragon's head holds the blade between its jaws, and two small bolts stand out beside it.
  const blade = slab(
    [
      [-0.03, 0],
      [0.03, 0],
      [0.062, 0.12],
      [0.034, 0.13],
      [0.05, 0.25],
      [0, 0.42],
      [-0.05, 0.25],
      [-0.034, 0.13],
      [-0.062, 0.12],
    ],
    0.032,
    metal,
  );
  g.add(at(blade, 0, SPEAR.head + 0.02), at(ball(0.052, gold, 1), 0, SPEAR.head));
  for (const p of both((k) =>
    at(turned(spike(0.018, 0.14, gold), -0.5, 0, -k * 2.45), k * 0.035, SPEAR.head + 0.03),
  ))
    g.add(p);
  for (const p of both((k) =>
    at(turned(spike(0.02, 0.15, trim), 0, 0, -k * 0.95), k * 0.03, SPEAR.head + 0.02),
  ))
    g.add(p);
  g.add(at(tassel(s.glowColor!, 0.2), 0.045, SPEAR.head - 0.06));
  return g;
};
const longOnBack = (make: (s: SwordConfig) => THREE.Group, down: number) => (s: SwordConfig) => {
  // Slanted, point over the right shoulder. A little shorter than in the hand, or it would not go through a door.
  const long = make(s);
  long.scale.y = 0.84;
  return group(at(turned(long, 0, 0, -0.42), -0.1 + down * 0.4, -down, 0.02));
};

// ---- axes ----
const axeOf = (look: 'mountain' | 'quake') => (s: SwordConfig) => {
  const quake = look === 'quake';
  const haft = solid(quake ? '#4a3527' : s.sheathColor!);
  const metal = solid(s.bladeColor!, quake ? 0.05 : 0.15);
  const hot = solid(s.glowColor!, quake ? 0.9 : 0.1);
  const g = group(
    pole(0.024, 0.021, 1.14, -0.44, haft, 8),
    pole(0.028, 0.028, 0.05, -0.47, hot, 8),
    at(wrap(quake ? '#1c1917' : '#3b2414', quake ? '#fb923c' : '#d6a56b', 0.2), 0, 0),
    at(wrap(quake ? '#1c1917' : '#3b2414', quake ? '#fb923c' : '#d6a56b', 0.2), 0, -0.27),
  );
  const cheek = (k: 1 | -1, size: number) => {
    // From the haft out to a wide curved edge.
    const face = slab(
      [
        [0.01, -0.07 * size],
        [0.1 * size, -0.08 * size],
        [0.23 * size, -0.2 * size],
        [0.285 * size, -0.06 * size],
        [0.29 * size, 0.08 * size],
        [0.24 * size, 0.22 * size],
        [0.1 * size, 0.09 * size],
        [0.01, 0.08 * size],
      ],
      0.05,
      metal,
    );
    const edge = slab(
      [
        [0.215 * size, -0.215 * size],
        [0.245 * size, -0.225 * size],
        [0.315 * size, -0.07 * size],
        [0.32 * size, 0.09 * size],
        [0.255 * size, 0.245 * size],
        [0.225 * size, 0.235 * size],
        [0.27 * size, 0.08 * size],
        [0.265 * size, -0.06 * size],
      ],
      0.028,
      solid(quake ? '#ffd08a' : '#f1f5f9', quake ? 0.8 : 0.3),
    );
    const side = group(face, edge);
    if (quake)
      // Glowing cracks through the stone.
      side.add(
        at(turned(block(0.16, 0.014, 0.062, hot), 0, 0, 0.35), 0.14, 0.035),
        at(turned(block(0.13, 0.012, 0.062, hot), 0, 0, -0.5), 0.15, -0.055),
      );
    if (k < 0) side.rotation.y = Math.PI;
    return at(side, 0, 0.56);
  };
  g.add(
    cheek(1, quake ? 1.08 : 1.05),
    block(0.075, 0.2, 0.075, quake ? metal : solid('#475569', 0.05)).translateY(0.56),
  );
  if (quake) g.add(cheek(-1, 1.08), at(spike(0.03, 0.16, hot), 0, 0.68));
  else {
    g.add(at(turned(spike(0.034, 0.13, metal), 0, 0, 1.57), -0.03, 0.56), at(ball(0.026, hot, 1), 0, 0.71));
    g.add(at(tassel(s.glowColor!, 0.12), 0.03, 0.4));
  }
  return g;
};
const axeOnBack = (look: 'mountain' | 'quake') => (s: SwordConfig) =>
  group(at(turned(axeOf(look)(s), 0, 0, -0.5), -0.06, 0.02, 0.03));

// ---- twin sabres ----
const sabreOf = (look: 'swallow' | 'moon') => (s: SwordConfig) => {
  const moon = look === 'moon';
  const metal = solid(s.bladeColor!, moon ? 0.55 : 0.25);
  const trim = solid(s.glowColor!, moon ? 0.6 : 0.2);
  const g = group(wrap(s.sheathColor!, s.glowColor!, 0.2), at(ball(0.026, trim, 1), 0, -0.12));
  const long = moon ? 0.62 : 0.66;
  // The blade sweeps back, towards the wrist of neither hand but always away from the edge.
  const bow = (u: number) => (moon ? 0.13 : 0.07) * (u * u - 0.25 * u);
  g.add(
    at(
      slab(
        outlineOf(long, 16, (u) => {
          const w = moon
            ? 0.042 * Math.sin(Math.min(1, u * 3 + 0.45) * 1.57) * (1 - u ** 3.2)
            : u < 0.7
              ? 0.03 + 0.012 * u
              : 0.0384 * (1 - ((u - 0.7) / 0.3) ** 1.6);
          return [-w - bow(u), w * 0.9 - bow(u)];
        }),
        0.026,
        metal,
      ),
      0,
      0.12,
    ),
    at(
      slab(
        outlineOf(long * 0.8, 12, (u) => [0.012 - bow(u * 0.8), 0.024 - bow(u * 0.8)]),
        0.034,
        moon ? trim : solid('#ffffff', 0.5),
      ),
      0,
      0.14,
    ),
  );
  if (moon) {
    // A crescent for a guard.
    g.add(at(turned(ringOf(0.075, 0.014, trim, Math.PI * 1.15), 0, 0, -0.25 - Math.PI), 0, 0.17));
    g.add(at(tassel('#ddd6fe', 0.12), 0, -0.13));
  } else {
    g.add(turned(pole(0.05, 0.05, 0.02, 0.1, trim, 14)), at(tassel('#34d399', 0.11), 0, -0.13));
    // The swallow's tail: a second, shorter point behind the first.
    g.add(at(turned(spike(0.018, 0.2, metal), 0, 0, 0.5), -0.05, 0.6));
  }
  return g;
};
const pairOnBack = (look: 'swallow' | 'moon') => (s: SwordConfig) =>
  // Crossed, both grips over the shoulders; the second is the first seen in a mirror.
  group(
    ...both((k) =>
      at(
        turned(sabreOf(look)(s), 0, k > 0 ? 0 : Math.PI, Math.PI - 0.6),
        k * 0.2,
        0.26,
        k > 0 ? 0.02 : 0.055,
      ),
    ),
  );

// ---- sword and shield ----
const shortSword = (look: 'bronze' | 'turtle') => (s: SwordConfig) => {
  const jade = look === 'turtle';
  const gold = solid(jade ? '#f2b632' : '#b45309', 0.2);
  return group(
    wrap(jade ? '#14532d' : '#3f2a18', jade ? '#fcd34d' : '#d6a56b', 0.18),
    block(0.15, 0.028, 0.045, gold).translateY(0.1),
    at(ball(0.028, gold, 1), 0, -0.11),
    at(
      slab(
        outlineOf(0.62, 14, (u) => {
          const w = u < 0.8 ? 0.032 + 0.008 * Math.sin(u * 3.4) : 0.036 * (1 - (u - 0.8) / 0.2);
          return [-w, w];
        }),
        0.03,
        solid(s.bladeColor!, jade ? 0.5 : 0.18),
      ),
      0,
      0.11,
    ),
    at(block(0.012, 0.42, 0.037, solid(jade ? '#34d399' : '#94a3b8', jade ? 0.5 : 0)), 0, 0.36),
  );
};
const shieldOf = (look: 'bronze' | 'turtle') => (s: SwordConfig) => {
  if (look === 'bronze') {
    // The drum of Đông Sơn: a star in the middle and ring after ring round it.
    const bronze = solid('#b8772c', 0.12);
    const pale = solid('#f0c27a', 0.2);
    const dark = solid('#6b3f14');
    const g = group(plate(0.33, 0.075, bronze), at(ringOf(0.325, 0.022, dark), 0, 0, 0));
    for (const [r, z] of [
      [0.25, 0.05],
      [0.16, 0.066],
    ] as const)
      g.add(at(ringOf(r, 0.009, pale), 0, 0, z));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      g.add(at(turned(spike(0.017, 0.1, pale), 0, 0, -a), Math.sin(a) * 0.02, Math.cos(a) * 0.02, 0.078));
      g.add(at(ball(0.014, dark), Math.sin(a) * 0.285, Math.cos(a) * 0.285, 0.04));
    }
    g.add(at(ball(0.035, pale, 1), 0, 0, 0.076));
    return g;
  }
  // The golden turtle's shell: six plates round one, a rim of gold.
  const shell = solid('#2f8f4e', 0.15);
  const pale = solid('#a7e08a', 0.25);
  const gold = solid(s.glowColor!, 0.35);
  const body = plate(0.33, 0.12, shell, 18);
  body.scale.y = 1.16;
  const rim = ringOf(0.325, 0.028, gold);
  rim.scale.y = 1.16;
  const g = group(body, rim);
  const scale = (x: number, y: number, z: number, r: number, m: THREE.Material) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, 0.03, 6), m);
    p.rotation.x = Math.PI / 2;
    return at(p, x, y, z);
  };
  g.add(scale(0, 0, 0.115, 0.105, gold), scale(0, 0, 0.126, 0.08, pale));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const p = scale(Math.sin(a) * 0.195, Math.cos(a) * 0.225, 0.082, 0.08, pale);
    p.lookAt(Math.sin(a) * 0.6, Math.cos(a) * 0.6, 1.4);
    p.rotateX(Math.PI / 2);
    g.add(p);
  }
  return g;
};
/** On the arm: out over the knuckles, its middle between hand and elbow. */
const shieldOnArm = (look: 'bronze' | 'turtle') => (s: SwordConfig) =>
  group(at(shieldOf(look)(s), 0.09, 0, 0.07));
const shieldOnBack = (look: 'bronze' | 'turtle') => (s: SwordConfig) =>
  group(
    at(turned(shortSword(look)(s), 0, 0, Math.PI - 0.62), 0.2, 0.3, 0),
    at(shieldOf(look)(s), 0, -0.02, 0.05),
  );

// ---- staffs ----
const staffOf = (look: 'spirit' | 'star') => (s: SwordConfig) => {
  const star = look === 'star';
  const gem = solid(s.glowColor!, 0.9);
  const g = new THREE.Group();
  const wood = solid(s.sheathColor!, star ? 0.1 : 0);
  if (!star) {
    // A crooked branch that closes round a green stone.
    g.add(
      pole(0.018, 0.024, 1.5, -0.84, wood, 7),
      at(ball(0.03, wood), 0.012, -0.3),
      at(ball(0.028, wood), -0.012, 0.3),
    );
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const claw = new THREE.Group();
      let y = 0;
      for (const [turn, long] of [
        [0.75, 0.1],
        [0.1, 0.1],
        [-0.75, 0.09],
      ] as const) {
        const part = pole(0.019 - y * 0.03, 0.014 - y * 0.03, long, 0, wood, 6);
        const joint = at(turned(group(part), 0, 0, -turn), Math.max(0, y) * 0.3 + (y ? 0.055 : 0), y);
        claw.add(joint);
        y += long * 0.86;
      }
      g.add(at(turned(claw, 0, a, 0), 0, 0.64));
    }
    g.add(
      at(ball(0.06, gem, 1), 0, 0.8),
      at(turned(spike(0.03, 0.11, solid('#4ade80', 0.3), 4), 0, 0, -0.9), 0.02, 0.5),
    );
    g.add(at(turned(spike(0.024, 0.09, solid('#86efac', 0.3), 4), 0, 0, 1), -0.02, 0.42));
    return g;
  }
  const gold = solid('#f2c14e', 0.3);
  g.add(pole(0.018, 0.018, 1.44, -0.84, wood, 8), at(spike(0.03, 0.09, gold), 0, 0.58));
  for (const y of [-0.8, -0.2, 0.2, 0.56]) g.add(pole(0.026, 0.026, 0.035, y, gold, 8));
  // A star in the middle of two rings that stand across each other.
  const middle = 0.82;
  g.add(
    at(ringOf(0.15, 0.013, gold), 0, middle),
    at(turned(ringOf(0.115, 0.011, gem), 1.2, 0.5, 0), 0, middle),
  );
  for (let i = 0; i < 5; i++)
    g.add(at(turned(spike(0.028, 0.095, gem), 0, 0, (i / 5) * Math.PI * 2), 0, middle));
  g.add(at(ball(0.035, solid('#ffffff', 1), 1), 0, middle));
  for (const p of both((k) => at(ball(0.022, solid('#fde68a', 0.9)), k * 0.15, middle + 0.04))) g.add(p);
  return g;
};

// ---- bows ----
const BOW = { half: 0.62, deep: 0.2 } as const;
/** The bow itself: grip at the origin, belly towards +x, tips at (deep, ±half). */
const limbs = (look: 'hunter' | 'light', s: SwordConfig) => {
  const light = look === 'light';
  const g = new THREE.Group();
  const wood = solid(light ? '#f6c453' : s.sheathColor!, light ? 0.35 : 0);
  const tipOf = solid(light ? '#fffbeb' : '#d6a56b', light ? 0.6 : 0.1);
  g.add(pole(0.022, 0.022, 0.17, -0.085, solid(light ? '#7c2d12' : '#3b2414'), 8));
  const STEPS = 7;
  /** The curve of one limb: out in front of the grip, then back to the string and forward again at the end. */
  const on = (u: number): [number, number] => [
    BOW.deep * (u ** 1.7 - 0.36 * Math.max(0, u - 0.72) * 2.6) - 0.02 * Math.sin(u * Math.PI),
    BOW.half * (0.12 + 0.88 * u) - 0.04 * u * u,
  ];
  for (const k of [1, -1] as const)
    for (let i = 0; i < STEPS; i++) {
      const [x0, y0] = on(i / STEPS);
      const [x1, y1] = on((i + 1) / STEPS);
      const long = Math.hypot(x1 - x0, y1 - y0);
      const r = 0.021 - 0.0014 * i;
      const part = pole(r, r - 0.0014, long + 0.01, 0, i > 4 ? tipOf : wood, 7);
      const joint = at(group(part), x0, k * y0);
      joint.rotation.z = Math.atan2(-(x1 - x0), k * (y1 - y0));
      g.add(joint);
      if (light && i > 1)
        // Feathers of light along the outside.
        g.add(
          at(
            turned(
              spike(0.024, 0.15 - 0.012 * i, tipOf, 4),
              0,
              0,
              k > 0 ? 0.95 + 0.06 * i : Math.PI - 0.95 - 0.06 * i,
            ),
            x0 - 0.01,
            k * y0,
          ),
        );
    }
  if (light)
    g.add(
      at(ball(0.036, solid('#fb923c', 0.8), 1), -0.02, 0.1),
      at(ball(0.026, solid('#fb923c', 0.8), 1), -0.02, -0.1),
    );
  const [x, y] = on(1);
  return { g, end: new THREE.Vector3(x, y, 0) };
};
const arrowOf = (look: 'hunter' | 'light') => {
  // From the nock, along -x.
  const light = look === 'light';
  const shaft = solid(light ? '#fff7c2' : '#d9bea2', light ? 1 : 0.05);
  const g = group(
    pole(0.011, 0.011, 0.72, 0, shaft, 6),
    at(spike(0.028, 0.09, solid(light ? '#ffffff' : '#cbd5e1', light ? 1 : 0.2)), 0, 0.71),
  );
  for (let i = 0; i < 3; i++)
    g.add(
      at(
        turned(
          block(0.05, 0.11, 0.008, solid(light ? '#fde047' : '#dc2626', light ? 0.9 : 0.1)),
          0,
          (i / 3) * Math.PI * 2,
        ),
        0,
        0.08,
      ),
    );
  return turned(g, 0, 0, Math.PI / 2);
};
function bowOf(
  look: 'hunter' | 'light',
  s: SwordConfig,
): { bow: THREE.Group; draw: NonNullable<Arm3D['draw']> } {
  const { g, end } = limbs(look, s);
  const cord = solid(look === 'light' ? '#fffbe0' : '#efe6d2', look === 'light' ? 1 : 0.2);
  const strings = both(
    () => new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5), cord),
  ) as THREE.Mesh[];
  const arrow = arrowOf(look);
  g.add(...strings, arrow);
  const up = new THREE.Vector3(0, 1, 0);
  const draw: NonNullable<Arm3D['draw']> = (hand) => {
    const nock = hand ?? new THREE.Vector3(end.x, 0, 0);
    strings.forEach((cordHalf, i) => {
      const from = new THREE.Vector3(end.x, i ? -end.y : end.y, 0);
      const way = nock.clone().sub(from);
      cordHalf.position.copy(from).addScaledVector(way, 0.5);
      cordHalf.scale.y = way.length();
      cordHalf.quaternion.setFromUnitVectors(up, way.normalize());
    });
    arrow.visible = hand !== null;
    if (!hand) return;
    arrow.position.copy(nock);
    // It lies on the hand that holds the bow.
    arrow.quaternion.setFromUnitVectors(up, new THREE.Vector3(-0.02, 0.03, 0).sub(nock).normalize());
  };
  draw(null);
  return { bow: g, draw };
}
const quiver = (look: 'hunter' | 'light') => {
  const light = look === 'light';
  const g = group(
    pole(0.05, 0.062, 0.46, -0.23, solid(light ? '#7c2d12' : '#5b3a21'), 10),
    pole(0.066, 0.066, 0.035, 0.2, solid(light ? '#fcd34d' : '#d6a56b', 0.2), 10),
    pole(0.056, 0.056, 0.03, -0.22, solid(light ? '#fcd34d' : '#d6a56b', 0.2), 10),
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.add(
      at(
        block(0.045, 0.1, 0.012, solid(light ? '#fde047' : i % 2 ? '#dc2626' : '#f5f5f4', light ? 0.8 : 0.1)),
        Math.cos(a) * 0.03,
        0.29,
        Math.sin(a) * 0.03,
      ),
    );
  }
  return g;
};
const bowOnBack = (look: 'hunter' | 'light') => (s: SwordConfig) =>
  group(
    at(turned(quiver(look), 0, 0, -0.5), 0.06, 0.06, 0.035),
    at(turned(bowOf(look, s).bow, 0, Math.PI, 0.55), 0.02, 0.02, 0.1),
  );

// ---- dagger, boomerang, mace and wand ----
const dagger = (s: SwordConfig) => {
  const edge = solid(s.glowColor!, 0.85);
  const steel = solid(s.bladeColor!, 0.25);
  const dark = solid(s.sheathColor!, 0.08);
  const leaf = (grow: number, deep: number, m: THREE.Material) =>
    slab(
      outlineOf(0.31 + grow, 14, (u) => {
        // Broad above the guard, drawn in, and a long point: made to go in and not to come out easily.
        const w = (u < 0.2 ? 0.03 + 0.05 * u : 0.04 * (1 - ((u - 0.2) / 0.8) ** 1.7)) + grow * 0.55;
        return [-w, w * (u > 0.1 && u < 0.26 ? 0.72 : 1)];
      }),
      deep,
      m,
    );
  const g = group(
    pole(0.019, 0.016, 0.15, -0.075, dark, 8),
    at(turned(spike(0.022, 0.06, edge, 5), Math.PI), 0, -0.075),
    at(leaf(0.026, 0.012, edge), 0, 0.078),
    at(leaf(0, 0.022, steel), 0, 0.085),
    at(ball(0.017, solid('#ffe4ea', 0.9), 1), 0, 0.082, 0.014),
  );
  // Two horns for a guard, bent towards the point.
  for (const p of both((k) => at(turned(spike(0.016, 0.1, dark, 6), 0, 0, -k * 1.0), k * 0.012, 0.07)))
    g.add(p);
  for (const y of [-0.05, -0.015, 0.02, 0.055]) g.add(pole(0.021, 0.021, 0.008, y, solid('#7f1d3a', 0.2), 8));
  return g;
};
const boomerang = (s: SwordConfig) => {
  const wood = solid(s.bladeColor!, 0.08);
  const paint = solid(s.glowColor!, 0.3);
  const cream = solid('#fff3d6', 0.12);
  // Two arms at an angle; the hand holds the end of one.
  const elbow = new THREE.Vector2(0, 0.25);
  const arm = (k: 1 | -1) => {
    const turn = k > 0 ? -0.98 : Math.PI;
    const g = turned(new THREE.Group(), 0, 0, turn);
    const leaf = slab(
      outlineOf(0.33, 10, (u) => {
        const w = 0.044 * (1 - 0.25 * u) * (u > 0.86 ? Math.sqrt(1 - ((u - 0.86) / 0.14) ** 2) + 0.08 : 1);
        return [-w, w];
      }),
      0.024,
      wood,
    );
    g.add(
      leaf,
      at(block(0.078, 0.022, 0.028, paint), 0, 0.2),
      at(block(0.074, 0.012, 0.028, cream), 0, 0.225),
    );
    g.add(at(block(0.07, 0.016, 0.028, paint), 0, 0.255));
    return at(g, elbow.x, elbow.y);
  };
  return group(arm(1), arm(-1), at(turned(ball(0.047, wood, 1), 0, 0, 0), elbow.x, elbow.y, 0));
};
/** A wheel of three curved blades round a ring; the hand holds the foot of one. */
const windWheel = (s: SwordConfig) => {
  const steel = solid(s.bladeColor!, 0.22);
  const edge = solid(s.glowColor!, 0.8);
  const dark = solid(s.sheathColor!, 0.1);
  const g = new THREE.Group();
  const hub = new THREE.Vector2(0, 0.25);
  for (let i = 0; i < 3; i++) {
    const leaf = (grow: number, deep: number, m: THREE.Material) =>
      slab(
        outlineOf(0.31 + grow, 14, (u) => {
          // It bends forward like a claw and ends in a point.
          const w = 0.05 * (1 - u ** 2.4) + grow * 0.5;
          const bend = 0.12 * u * u;
          return [bend - w, bend + w * 0.7];
        }),
        deep,
        m,
      );
    const arm = turned(
      group(at(leaf(0.022, 0.014, edge), 0, 0.02), at(leaf(0, 0.026, steel), 0, 0.028)),
      0,
      0,
      Math.PI + (i * Math.PI * 2) / 3,
    );
    g.add(at(arm, hub.x, hub.y));
  }
  return group(
    g,
    at(ringOf(0.062, 0.017, dark), hub.x, hub.y),
    at(ball(0.036, edge, 1), hub.x, hub.y),
    at(block(0.05, 0.12, 0.036, dark), 0, 0),
  );
};
const mace = (s: SwordConfig) => {
  const steel = solid(s.bladeColor!, 0.18);
  const gold = solid(s.glowColor!, 0.2);
  const g = group(
    pole(0.02, 0.018, 0.66, -0.24, solid(s.sheathColor!), 8),
    at(ball(0.032, gold, 1), 0, -0.26),
    pole(0.027, 0.027, 0.03, 0.37, gold, 8),
    pole(0.046, 0.05, 0.19, 0.42, steel, 12),
    at(spike(0.032, 0.09, steel, 8), 0, 0.6),
    pole(0.052, 0.052, 0.022, 0.4, gold, 12),
    pole(0.052, 0.052, 0.022, 0.6, gold, 12),
    at(wrap('#3b2414', '#d6a56b', 0.2), 0, -0.02),
  );
  for (let i = 0; i < 6; i++) {
    const wing = slab(
      [
        [0.03, 0],
        [0.088, 0.045],
        [0.106, 0.1],
        [0.088, 0.155],
        [0.03, 0.2],
      ],
      0.02,
      steel,
    );
    g.add(at(turned(wing, 0, (i / 6) * Math.PI * 2, 0), 0, 0.41));
  }
  return g;
};
/** The stick of a great drum: a barrel for a head, bound with rings, and forks of lightning out of its ends. */
const drumStick = (s: SwordConfig) => {
  const skin = solid('#f5e6c4', 0.2);
  const body = solid(s.bladeColor!, 0.18);
  const gold = solid(s.glowColor!, 0.6);
  const dark = solid(s.sheathColor!, 0.12);
  const barrel = turned(
    group(
      pole(0.088, 0.088, 0.24, -0.12, body, 14),
      pole(0.1, 0.1, 0.03, -0.1, gold, 14),
      pole(0.1, 0.1, 0.03, 0.07, gold, 14),
      pole(0.08, 0.08, 0.26, -0.13, skin, 14),
    ),
    0,
    0,
    Math.PI / 2,
  );
  const g = group(
    pole(0.021, 0.018, 0.68, -0.24, dark, 8),
    at(ball(0.034, gold, 1), 0, -0.26),
    pole(0.028, 0.028, 0.03, 0.36, gold, 8),
    at(wrap('#1e1b4b', s.glowColor!, 0.25), 0, -0.02),
    at(barrel, 0, 0.51),
    at(spike(0.03, 0.1, gold, 5), 0, 0.64),
  );
  for (const side of [1, -1] as const)
    for (const up of [0.42, 0, -0.42])
      g.add(
        at(
          turned(spike(0.018, 0.085, gold, 4), 0, 0, -side * (Math.PI / 2 - up)),
          side * 0.145,
          0.51 + up * 0.13,
        ),
      );
  return g;
};
const wand = (s: SwordConfig) => {
  const bark = solid(s.bladeColor!, 0.08);
  const glow = solid(s.glowColor!, 0.75);
  const gold = solid('#f2c14e', 0.25);
  const g = group(
    pole(0.015, 0.009, 0.4, -0.06, bark, 8),
    pole(0.021, 0.019, 0.12, -0.07, solid(s.sheathColor!), 8),
    pole(0.023, 0.023, 0.014, 0.05, gold, 8),
    at(ball(0.021, gold, 1), 0, -0.08),
  );
  // A small star held by two shoots.
  for (const p of both((k) => at(turned(spike(0.009, 0.075, bark, 5), 0, 0, -k * 0.62), k * 0.006, 0.31)))
    g.add(p);
  for (let i = 0; i < 5; i++)
    g.add(at(turned(spike(0.021, 0.062, glow, 4), 0, 0, (i / 5) * Math.PI * 2), 0, 0.385));
  g.add(at(ball(0.026, solid('#fff7fb', 0.95), 1), 0, 0.385));
  return g;
};

/** A splinter of clear ice in a ring that floats about it. */
const auroraWand = (s: SwordConfig) => {
  const pale = solid(s.bladeColor!, 0.3);
  const dark = solid(s.sheathColor!, 0.1);
  const [cold, warm] = [solid(s.glowColor!, 0.8), solid('#6ef0d0', 0.85)];
  const g = group(
    pole(0.015, 0.011, 0.36, -0.06, pale, 6),
    pole(0.021, 0.019, 0.13, -0.075, dark, 8),
    pole(0.024, 0.024, 0.014, 0.05, cold, 8),
    at(turned(spike(0.02, 0.05, cold, 5), Math.PI), 0, -0.08),
    at(spike(0.034, 0.11, cold, 5), 0, 0.4),
    at(turned(spike(0.034, 0.075, warm, 5), Math.PI), 0, 0.34),
    at(turned(ringOf(0.072, 0.008, warm), Math.PI / 2.4, 0, 0.4), 0, 0.37),
  );
  for (const [k, m] of [
    [1, cold],
    [-1, warm],
  ] as const)
    g.add(at(turned(spike(0.013, 0.07, m, 4), 0, 0, -k * 0.7), k * 0.03, 0.31));
  return g;
};

// ---- flail and whip ----
const CHAIN = 0.34;
const LASH = 1.5;
const UP = new THREE.Vector3(0, 1, 0);
/** Links or pieces of leather between one place and the next, laid anew for every picture. */
function strung(pieces: number, one: (k: number) => THREE.Object3D, end?: THREE.Object3D) {
  const links = Array.from({ length: pieces }, (_, k) => one(k / pieces));
  const lay = (places: readonly THREE.Vector3[]) => {
    links.forEach((link, k) => {
      const [a, b] = [places[k]!, places[k + 1]!];
      const way = b.clone().sub(a);
      link.position.copy(a).addScaledVector(way, 0.5);
      link.scale.y = way.length();
      link.quaternion.setFromUnitVectors(UP, way.normalize());
    });
    if (end) {
      const [a, b] = [places.at(-2)!, places.at(-1)!];
      end.position.copy(b);
      end.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    }
  };
  return { links, lay };
}
const flailOf = (s: SwordConfig) => {
  const iron = solid(s.bladeColor!, 0.15);
  const dark = solid('#64748b', 0.1);
  const handle = group(
    pole(0.021, 0.019, 0.52, -0.2, solid(s.sheathColor!), 8),
    pole(0.027, 0.027, 0.04, 0.3, iron, 8),
    pole(0.027, 0.027, 0.035, -0.21, iron, 8),
    at(wrap('#292018', s.glowColor!, 0.2), 0, -0.02),
    at(ringOf(0.02, 0.007, iron), 0, 0.352),
  );
  // One of them fell from the sky: dark outside, still burning within.
  const star = s.id === 'flail_meteor';
  const orb = group(ball(star ? 0.094 : 0.078, iron, star ? 0 : 1));
  if (star) orb.add(ball(0.086, solid(s.glowColor!, 0.95), 1));
  for (const [x, y, z] of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 1, 1],
    [-1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
    [1, -1, 1],
    [-1, -1, 1],
    [1, -1, -1],
    [-1, -1, -1],
  ] as const) {
    const way = new THREE.Vector3(x, y, z).normalize();
    const thorn = star
      ? spike(0.034, 0.06, solid(x + y + z > 0 ? s.bladeColor! : s.glowColor!, x + y + z > 0 ? 0.12 : 0.8), 4)
      : spike(0.024, 0.062, solid(s.glowColor!, 0.12), 6);
    thorn.position.copy(way).multiplyScalar(star ? 0.078 : 0.066);
    thorn.quaternion.setFromUnitVectors(UP, way);
    orb.add(thorn);
  }
  const { links, lay } = strung(
    6,
    (k) => {
      const link = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.2, 5, 10),
        Math.round(k * 6) % 2 ? iron : dark,
      );
      link.scale.set(0.055, 1, 0.055);
      return turnedLink(link, Math.round(k * 6) % 2);
    },
    orb,
  );
  handle.add(...links, orb);
  return { g: handle, lay, end: 0.36 };
};
/** Every other link stands across. */
const turnedLink = (link: THREE.Mesh, across: number) => {
  link.geometry.rotateY(across ? Math.PI / 2 : 0);
  return link;
};
const whipOf = (s: SwordConfig) => {
  const leather = solid(s.bladeColor!, 0.08);
  const jade = s.id === 'whip_jade';
  const pale = solid(jade ? s.glowColor! : '#d08a4e', jade ? 0.55 : 0.12);
  const handle = group(
    pole(0.021, 0.018, 0.3, -0.1, solid(s.sheathColor!), 8),
    at(ball(0.029, solid(s.glowColor!, 0.25), 1), 0, -0.115),
    pole(0.025, 0.025, 0.02, 0.19, solid(s.glowColor!, 0.25), 8),
    at(jade ? wrap('#0d2f1f', s.glowColor!, 0.25) : wrap('#241509', '#c98f2f', 0.2), 0, 0.02),
  );
  const thick = (k: number) => (jade ? 0.026 - 0.011 * k : 0.0205 - 0.0125 * k);
  // The jade one has a small head with two eyes at its end.
  const head = jade
    ? group(
        at(turned(spike(0.034, 0.1, leather, 6), 0, 0, 0), 0, 0.03),
        at(ball(0.012, solid('#fde047', 0.95), 0), 0.02, 0.03, 0.018),
        at(ball(0.012, solid('#fde047', 0.95), 0), -0.02, 0.03, 0.018),
      )
    : undefined;
  const { links, lay } = strung(
    18,
    (k) =>
      new THREE.Mesh(
        new THREE.CylinderGeometry(thick(k + 1 / 18), thick(k), 1.08, 6),
        Math.round(k * 18) % (jade ? 2 : 3) ? leather : pale,
      ),
    head,
  );
  handle.add(...links, ...(head ? [head] : []));
  return { g: handle, lay, end: 0.2 };
};
/** Coiled up at the back, or a chain hanging down from its handle. */
const ropeOnBack = (kind: 'flail' | 'whip') => (s: SwordConfig) => {
  const { g, lay, end } = kind === 'flail' ? flailOf(s) : whipOf(s);
  if (kind === 'flail') {
    // Head down, the ball beside the hip.
    lay(Array.from({ length: 7 }, (_, i) => new THREE.Vector3(0, end + (i * CHAIN) / 6, 0)));
    return group(at(turned(g, 0, 0, Math.PI - 0.5), -0.05, 0.1, 0.05));
  }
  lay(
    Array.from({ length: 19 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2 * 2.6 + 0.3;
      const r = 0.13 + 0.012 * Math.sin(i * 1.7);
      return i
        ? new THREE.Vector3(Math.sin(a) * r, 0.1 - Math.cos(a) * r, 0.012 * (i % 4))
        : new THREE.Vector3(0, end, 0);
    }),
  );
  return group(at(turned(g, 0, 0, -0.5), -0.02, -0.02, 0.04));
};
const slungBack =
  (make: (s: SwordConfig) => THREE.Group, turn: number, x: number, y: number) => (s: SwordConfig) =>
    group(at(turned(make(s), 0, 0, turn), x, y, 0.035));

/** From when to when a boomerang is on its way, as shares of the throw. In step with `ACTED` in `tools/anime3d/arms.py`. */
const FLIES: Record<string, readonly [number, number]> = {
  boo1: [0.215, 0.745],
  boo2: [0.21, 0.735],
  boo3: [0.322, 0.772],
  boo4: [0.24, 0.81],
};
const thrown = (clip: string, u: number): boolean => {
  const span = FLIES[clip];
  return Boolean(span && u > span[0] && u < span[1]);
};

const MAKING: Record<string, Making> = {
  dagger_night: { main: dagger, edge: [0.12, 0.37], back: slungBack(dagger, Math.PI - 1.15, 0.05, -0.2) },
  boomerang_wind: { main: boomerang, edge: [0.2, 0.42], back: slungBack(boomerang, 0.4, -0.06, -0.12) },
  boomerang_storm: { main: windWheel, edge: [0.2, 0.46], back: slungBack(windWheel, 0.4, -0.04, -0.14) },
  mace_thunder: {
    main: drumStick,
    edge: [0.4, 0.68],
    back: slungBack(drumStick, Math.PI - 0.55, 0.08, 0.02),
  },
  wand_aurora: { main: auroraWand, edge: [0.28, 0.46], back: slungBack(auroraWand, -0.75, -0.08, -0.12) },
  mace_iron: { main: mace, edge: [0.42, 0.68], back: slungBack(mace, Math.PI - 0.55, 0.08, 0.02) },
  wand_dawn: { main: wand, edge: [0.25, 0.42], back: slungBack(wand, -0.75, -0.08, -0.12) },
  spear_iron: { main: spearOf('iron'), edge: [0.7, 1.33], back: longOnBack(spearOf('iron'), 0.12) },
  spear_dragon: { main: spearOf('dragon'), edge: [0.72, 1.44], back: longOnBack(spearOf('dragon'), 0.16) },
  axe_mountain: { main: axeOf('mountain'), edge: [0.34, 0.78], back: axeOnBack('mountain') },
  axe_quake: { main: axeOf('quake'), edge: [0.34, 0.8], back: axeOnBack('quake') },
  twin_swallow: {
    main: sabreOf('swallow'),
    off: sabreOf('swallow'),
    edge: [0.3, 0.78],
    back: pairOnBack('swallow'),
  },
  twin_moon: { main: sabreOf('moon'), off: sabreOf('moon'), edge: [0.28, 0.74], back: pairOnBack('moon') },
  shield_bronze: {
    main: shortSword('bronze'),
    off: shieldOnArm('bronze'),
    edge: [0.3, 0.73],
    back: shieldOnBack('bronze'),
  },
  shield_turtle: {
    main: shortSword('turtle'),
    off: shieldOnArm('turtle'),
    edge: [0.3, 0.73],
    back: shieldOnBack('turtle'),
  },
  staff_spirit: { main: staffOf('spirit'), edge: [0.5, 0.86], back: longOnBack(staffOf('spirit'), 0.02) },
  staff_star: { main: staffOf('star'), edge: [0.5, 0.96], back: longOnBack(staffOf('star'), 0.02) },
};

/** A weapon that is no sword, drawn or on the back; null for a sword. */
export function buildArm(s: SwordConfig, held: boolean): Arm3D | null {
  const root = new THREE.Object3D();
  const tip = new THREE.Object3D();
  if (s.family === 'bow') {
    const look = s.id === 'bow_light' ? 'light' : 'hunter';
    if (!held) return { main: bowOnBack(look)(s), root, tip };
    const { bow, draw } = bowOf(look, s);
    return { main: group(root, tip), off: bow, root, tip, draw };
  }
  if (s.family === 'flail' || s.family === 'whip') {
    if (!held) return { main: ropeOnBack(s.family)(s), root, tip };
    const flail = s.family === 'flail';
    const { g, lay, end } = flail ? flailOf(s) : whipOf(s);
    root.position.y = end;
    g.add(root, tip);
    const rope = new Rope(
      flail
        ? { pieces: 6, long: CHAIN, heavy: 6, keeps: 0.1 }
        : { pieces: 18, long: LASH, heavy: 0.5, keeps: 0.02 },
    );
    // As it lies until somebody lets it swing: for a picture of the thing alone.
    lay(
      Array.from({ length: flail ? 7 : 19 }, (_, i) => {
        if (flail)
          return new THREE.Vector3(
            0.05 * Math.min(i, 2) + 0.012 * i,
            end + 0.04 * Math.min(i, 1) - i * 0.052,
            0.03,
          );
        const a = (i / 18) * Math.PI * 5 - 0.4;
        return i
          ? new THREE.Vector3(0.17 + Math.sin(a) * 0.14, 0.12 + Math.cos(a) * 0.13, 0.014 * (i % 5))
          : new THREE.Vector3(0, end, 0);
      }),
    );
    return {
      main: g,
      root,
      tip,
      rope,
      lay: (places) => {
        lay(places);
        tip.position.copy(places.at(-1)!);
      },
    };
  }
  const make = Object.hasOwn(MAKING, s.id) ? MAKING[s.id]! : null;
  if (!make) return null;
  if (!held) return { main: make.back(s), root, tip };
  const main = make.main(s);
  root.position.y = make.edge[0];
  tip.position.y = make.edge[1];
  main.add(root, tip);
  const off = make.off?.(s);
  if (s.family === 'boomerang') return { main, root, tip, away: thrown };
  if (!off || s.family !== 'twin') return { main, off, root, tip };
  const [offRoot, offTip] = [root.clone(), tip.clone()];
  off.add(offRoot, offTip);
  return { main, off, root, tip, offRoot, offTip };
}

/** When the string is taken and when it is let go, as shares of the blow. In step with `ACTED` in `tools/anime3d/arms.py`. */
const DRAWS: Record<string, readonly [number, number]> = {
  cun1: [0.15, 0.4],
  cun2: [0.15, 0.39],
  cun3: [0.13, 0.385],
  cun4: [0.12, 0.595],
  cun5: [0.11, 0.545],
  gcun_draw: [0, 1],
};
/** Whether an arrow lies on the string `u` of the way through a clip. */
export const isDrawn = (clip: string, u: number): boolean => {
  const span = DRAWS[clip];
  return Boolean(span && u >= span[0] && u <= span[1]);
};
