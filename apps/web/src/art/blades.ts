import type { SwordConfig } from '@cozy/game-data';
import * as THREE from 'three';

/**
 * The six swords, each its own shape. Everything points up along +y with the grip at the origin, in metres; a dot of the
 * game is 1.25 cm, so nothing thinner than that is worth building.
 */
export const solid = (color: string, glow = 0): THREE.MeshLambertMaterial => {
  const c = new THREE.Color(color);
  return new THREE.MeshLambertMaterial({
    color: c,
    emissive: c,
    emissiveIntensity: glow,
    side: THREE.DoubleSide,
  });
};
export const pole = (
  r0: number,
  r1: number,
  length: number,
  from: number,
  material: THREE.Material,
  sides = 10,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, length, sides), material);
  mesh.position.y = from + length / 2;
  return mesh;
};
export const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0): T => {
  o.position.set(x, y, z);
  return o;
};
export const ball = (r: number, material: THREE.Material, detail = 0) =>
  new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), material);
export const block = (w: number, h: number, d: number, material: THREE.Material) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
/** A slim spike along +y. */
export const spike = (r: number, length: number, material: THREE.Material, sides = 4) => {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, length, sides), material);
  mesh.geometry.translate(0, length / 2, 0);
  return mesh;
};

type Side = readonly [x: number, y: number];
/** A blade cut out of a flat outline, thickest along its middle so both faces catch the light. */
export function slab(outline: readonly Side[], thick: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thick * 0.3,
    bevelEnabled: true,
    bevelThickness: thick * 0.35,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  g.translate(0, 0, -thick * 0.15);
  return new THREE.Mesh(g, material);
}
/** Right edge up, left edge down: one width per height. */
export const outlineOf = (
  length: number,
  steps: number,
  edges: (u: number) => readonly [number, number],
): Side[] => {
  const right: Side[] = [];
  const left: Side[] = [];
  for (let i = 0; i <= steps; i++) {
    const [l, r] = edges(i / steps);
    right.push([r, (i / steps) * length]);
    left.push([l, (i / steps) * length]);
  }
  return [...right, ...left.reverse()];
};
/** A ribbon or tassel hanging from the pommel. */
export const tassel = (color: string, length: number) => {
  const g = new THREE.Group();
  const cloth = solid(color, 0.1);
  g.add(at(ball(0.02, cloth), 0, -0.01), pole(0.026, 0.012, length, -length - 0.02, cloth, 6));
  return g;
};
export const wrap = (color: string, band: string, length = 0.24) => {
  const g = new THREE.Group();
  g.add(pole(0.017, 0.017, length, -length / 2, solid(color)));
  for (let y = -length / 2 + 0.035; y < length / 2 - 0.01; y += 0.05)
    g.add(pole(0.0195, 0.0195, 0.016, y, solid(band)));
  return g;
};

interface Making {
  /** Everything but blade and scabbard. */
  hilt: () => THREE.Group;
  blade: () => THREE.Group;
  /** Where the blade starts, and how long it is. */
  from: number;
  long: number;
  /** Width of the scabbard; the great sword rides bare. */
  sheath: number | null;
}
export const group = (...parts: THREE.Object3D[]) => {
  const g = new THREE.Group();
  g.add(...parts);
  return g;
};

const MAKING: Record<string, (s: SwordConfig) => Making> = {
  // A bamboo practice sword: jointed staves, cloth grip, blunt end.
  sword_training: () => ({
    from: 0.13,
    long: 0.78,
    sheath: null,
    hilt: () =>
      group(
        wrap('#5b3a21', '#d9bea2'),
        pole(0.05, 0.05, 0.022, 0.115, solid('#8a5a2b'), 12),
        pole(0.026, 0.026, 0.03, -0.14, solid('#3f2a18')),
      ),
    blade: () => {
      const g = group(pole(0.03, 0.024, 0.78, 0, solid('#d8b46a'), 8));
      for (const y of [0.14, 0.33, 0.52, 0.7]) g.add(pole(0.034, 0.034, 0.02, y, solid('#8a6a2c'), 8));
      return g;
    },
  }),
  // A straight forged sword with a brass guard and a red tassel.
  sword_iron: () => ({
    from: 0.13,
    long: 0.86,
    sheath: 0.034,
    hilt: () => {
      const brass = solid('#c98f2f', 0.1);
      const wing = (s: number) => {
        const w = spike(0.022, 0.085, brass);
        w.rotation.z = -s * 1.95;
        return at(w, s * 0.05, 0.125);
      };
      return group(
        wrap('#1e2430', '#7a1f1f'),
        block(0.13, 0.03, 0.05, brass).translateY(0.115),
        wing(1),
        wing(-1),
        at(ball(0.032, brass, 1), 0, -0.14),
        at(tassel('#d3222a', 0.17), 0, -0.15),
      );
    },
    blade: () =>
      group(
        slab(
          outlineOf(0.86, 14, (u) =>
            u < 0.86 ? [-0.034, 0.034] : [-0.034 * (1 - (u - 0.86) / 0.14), 0.034 * (1 - (u - 0.86) / 0.14)],
          ),
          0.03,
          solid('#dfe8f2', 0.18),
        ),
        at(block(0.014, 0.62, 0.036, solid('#7d8ba0')), 0, 0.33),
      ),
  }),
  // Grown, not forged: a faceted shard with smaller ones breaking out of it.
  sword_crystal: () => ({
    from: 0.12,
    long: 0.9,
    sheath: 0.04,
    hilt: () => {
      const gem = solid('#5ff0dc', 0.5);
      const g = group(wrap('#0f4a4a', '#7ff5e4'), at(ball(0.034, gem), 0, -0.145));
      for (const [x, y, turn, long] of [
        [0.02, 0.1, -1.1, 0.12],
        [-0.02, 0.1, 1.1, 0.12],
        [0.01, 0.1, -0.55, 0.08],
        [-0.01, 0.1, 0.55, 0.08],
      ] as const) {
        const s = spike(0.026, long, gem, 5);
        s.rotation.z = turn;
        g.add(at(s, x, y));
      }
      return g;
    },
    blade: () => {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.028, 0.66, 5), solid('#3fd9c6', 0.35));
      body.scale.z = 0.6;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.24, 5), solid('#a8fff2', 0.55));
      tip.scale.z = 0.6;
      const g = group(
        at(body, 0, 0.33),
        at(tip, 0, 0.78),
        at(block(0.018, 0.56, 0.06, solid('#d6fffa', 0.7)), 0.004, 0.36),
      );
      for (const [x, y, turn, long] of [
        [0.03, 0.24, -0.6, 0.11],
        [-0.03, 0.4, 0.6, 0.13],
        [0.035, 0.55, -0.5, 0.1],
      ] as const) {
        const s = spike(0.02, long, solid('#8df7e8', 0.5), 4);
        s.rotation.z = turn;
        g.add(at(s, x, y));
      }
      return g;
    },
  }),
  // A broad dragon-slaying sabre: gold back, dark edge, rings that ring.
  sword_ancient: () => ({
    from: 0.15,
    long: 0.98,
    sheath: null,
    hilt: () => {
      const gold = solid('#e6a621', 0.22);
      const horn = (s: number) => {
        const h = spike(0.024, 0.13, gold);
        h.rotation.z = -s * 0.95;
        return at(h, s * 0.055, 0.125);
      };
      return group(
        wrap('#4a1d12', '#e6a621', 0.32),
        block(0.15, 0.05, 0.07, gold).translateY(0.13),
        horn(1),
        horn(-1),
        at(ball(0.03, solid('#d11f2f', 0.5), 1), 0, 0.135, 0.03),
        at(ball(0.036, gold, 1), 0, -0.19),
        at(tassel('#8f1420', 0.14), 0, -0.2),
      );
    },
    blade: () => {
      const g = group(
        // The back swells towards the end and the point curves over.
        slab(
          outlineOf(0.98, 18, (u) => [
            -0.05 - 0.012 * Math.sin(u * 14),
            u < 0.8 ? 0.05 + 0.045 * u : 0.086 - 0.135 * ((u - 0.8) / 0.2) ** 1.4,
          ]),
          0.036,
          solid('#59606e', 0.08),
        ),
        at(
          slab(
            outlineOf(0.8, 12, () => [-0.012, 0.018]),
            0.05,
            solid('#f0b92e', 0.3),
          ),
          -0.036,
          0.02,
        ),
      );
      const edge = slab(
        outlineOf(0.8, 12, (u) => [0.034 + 0.045 * u, 0.056 + 0.045 * u]),
        0.026,
        solid('#e8edf4', 0.25),
      );
      g.add(edge);
      for (const y of [0.3, 0.46, 0.62]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 10), solid('#ffd35c', 0.3));
        g.add(at(ring, -0.078, y));
      }
      return g;
    },
  }),
  // A blade like a tongue of fire round a white-hot core.
  sword_flame: () => ({
    from: 0.15,
    long: 0.96,
    sheath: 0.05,
    hilt: () => {
      const dark = solid('#3a0f12');
      const fire = solid('#ff6a1a', 0.7);
      const g = group(
        wrap('#24090b', '#c3301c', 0.3),
        block(0.09, 0.05, 0.07, dark).translateY(0.125),
        at(ball(0.034, fire, 1), 0, 0.13, 0.025),
        at(ball(0.036, fire), 0, -0.175),
      );
      for (const s of [1, -1])
        for (const [turn, long, y] of [
          [1.25, 0.15, 0.12],
          [0.75, 0.1, 0.14],
        ] as const) {
          const horn = spike(0.024, long, long > 0.12 ? dark : fire);
          horn.rotation.z = -s * turn;
          g.add(at(horn, s * 0.035, y));
        }
      return g;
    },
    blade: () => {
      const lick = (u: number) => Math.sin(u * 17) * 0.017 * (1 - u * 0.4);
      const body = (half: number) => (u: number) => {
        const w = u < 0.78 ? half : half * (1 - ((u - 0.78) / 0.22) ** 1.3);
        return [-w + lick(u), w + lick(u)] as const;
      };
      return group(
        slab(outlineOf(0.96, 30, body(0.056)), 0.028, solid('#e2321a', 0.55)),
        slab(outlineOf(0.88, 28, body(0.032)), 0.042, solid('#ff9a2b', 0.8)),
        slab(outlineOf(0.76, 24, body(0.012)), 0.054, solid('#fff1b8', 1)),
      );
    },
  }),
  // Long and slim, clear ice with a snowflake for a guard.
  sword_frost: () => ({
    from: 0.13,
    long: 1.02,
    sheath: 0.036,
    hilt: () => {
      const ice = solid('#9fe4ff', 0.55);
      const g = group(
        wrap('#e8f4ff', '#5b9bd8', 0.26),
        at(ball(0.026, solid('#2f7fd6', 0.6), 1), 0, 0.12, 0.024),
      );
      for (let i = 0; i < 6; i++) {
        const arm = spike(0.018, i % 3 ? 0.11 : 0.075, ice);
        arm.rotation.z = (i / 6) * Math.PI * 2 + Math.PI / 2;
        g.add(at(arm, 0, 0.12));
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.01, 6, 12), solid('#cfe9ff', 0.4));
      g.add(at(ring, 0, -0.165), at(tassel('#7fc4ff', 0.2), 0, -0.19));
      return g;
    },
    blade: () => {
      const w = (half: number) => (u: number) => {
        const k = u < 0.8 ? half * (1 - 0.18 * u) : half * 0.856 * (1 - (u - 0.8) / 0.2);
        return [-k, k] as const;
      };
      const g = group(
        slab(outlineOf(1.02, 20, w(0.04)), 0.026, solid('#74c9f5', 0.5)),
        slab(outlineOf(0.94, 18, w(0.017)), 0.042, solid('#f4fdff', 0.9)),
      );
      for (const [s, y] of [
        [1, 0.1],
        [-1, 0.17],
        [1, 0.26],
      ] as const) {
        const barb = spike(0.016, 0.075, solid('#c9f1ff', 0.7));
        barb.rotation.z = -s * 0.7;
        g.add(at(barb, s * 0.032, y));
      }
      return g;
    },
  }),
};

export interface Sword3D {
  thing: THREE.Group;
  /** From where to where the blade leaves a trail: its outer two thirds, which are what moves fast. */
  root: THREE.Object3D;
  tip: THREE.Object3D;
}
export function buildSword(s: SwordConfig, held: boolean): Sword3D {
  const make = (MAKING[s.id] ?? MAKING.sword_training!)(s);
  const thing = make.hilt();
  const root = at(new THREE.Object3D(), 0, make.from + make.long * 0.35);
  const tip = at(new THREE.Object3D(), 0, make.from + make.long);
  thing.add(root, tip);
  if (held || make.sheath === null) {
    const blade = make.blade();
    blade.position.y = make.from;
    thing.add(blade);
  } else {
    // Sheathed: the scabbard is what shows on the back, in the sword's own colours.
    const body = solid(s.sheathColor ?? '#334155', 0.08);
    const trim = solid(s.glowColor ?? '#c98f2f', 0.3);
    const r = make.sheath;
    const long = make.long * 0.97;
    thing.add(
      pole(r, r * 0.8, long, make.from, body, 8),
      pole(r * 1.2, r * 1.2, 0.05, make.from, trim, 8),
      pole(r * 1.12, r * 1.12, 0.035, make.from + long * 0.45, trim, 8),
      pole(r * 0.96, r * 0.6, 0.09, make.from + long - 0.06, trim, 8),
    );
  }
  return { thing, root, tip };
}
