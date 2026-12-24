import * as THREE from 'three';
import { pole, solid } from './blades';

/**
 * Hats and things for the face. A hat is made for a round head of its own: the brim lies at y = 0, the hair reaches
 * out to 1 and up to 1, and `anime3d.ts` stretches that over whatever hairstyle is worn. Things for the face are in
 * metres from between the eyes, z forward.
 */
type Make = (color: string) => THREE.Object3D[];

const put = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.position.set(x, y, z);
  return o;
};
const ball = (r: number, m: THREE.Material, [x, y, z] = [1, 1, 1]) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m);
  mesh.scale.set(x, y, z);
  return mesh;
};
/** The upper half of a ball. */
const dome = (r: number, m: THREE.Material) =>
  new THREE.Mesh(new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m);
/** A lying ring. */
const ring = (r: number, thick: number, m: THREE.Material) => {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 28), m);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
};
const box = (w: number, h: number, d: number, m: THREE.Material) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
/** A band round the head, open above and below. */
const band = (r: number, height: number, from: number, m: THREE.Material) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, height, 28, 1, true), m);
  mesh.position.y = from + height / 2;
  return mesh;
};
const star = (r: number, m: THREE.Material) => {
  const shape = new THREE.Shape(
    Array.from({ length: 10 }, (_, i) => {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const far = i % 2 ? r * 0.45 : r;
      return new THREE.Vector2(Math.cos(a) * far, Math.sin(a) * far);
    }),
  );
  return new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: r * 0.35, bevelEnabled: false }), m);
};
const around = (n: number, r: number, y: number, make: (i: number) => THREE.Object3D) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return put(make(i), Math.sin(a) * r, y, Math.cos(a) * r);
  });
const lighter = (color: string, by: number) =>
  `#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), by).getHexString()}`;
const GOLD = '#f2c14e';

const HATS: Record<string, Make> = {
  beanie: (c) => [
    dome(1.1, solid(c)),
    put(ring(1.06, 0.15, solid(lighter(c, 0.3))), 0, 0.08),
    put(ball(0.27, solid('#fff3e0')), 0, 1.24),
  ],
  cap: (c) => {
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.08, 24), solid(lighter(c, 0.18)));
    peak.scale.z = 1.05;
    peak.rotation.x = 0.12;
    return [
      dome(1.08, solid(c)),
      put(peak, 0, 0.1, 1.02),
      put(ball(0.09, solid(lighter(c, 0.4))), 0, 1.1),
      put(ball(0.26, solid('#ffffff'), [1, 1, 0.25]), 0, 0.5, 0.98),
    ];
  },
  chef: (c) => {
    const cloth = solid(c, 0.08);
    return [
      band(1.05, 0.62, 0.08, solid('#e9e2d6')),
      ...around(7, 0.66, 0.98, () => ball(0.52, cloth)),
      put(ball(0.78, cloth), 0, 1.2),
    ];
  },
  cone: (c) => [
    put(box(1.95, 0.14, 1.95, solid(c)), 0, 0.72),
    pole(0.78, 0.13, 1.6, 0.76, solid(c), 20),
    pole(0.62, 0.45, 0.36, 1.16, solid('#fff8ee', 0.1), 20),
  ],
  crown: (c) => {
    const gold = solid(c, 0.12);
    const point = () => new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.44, 5), gold);
    return [
      band(0.84, 0.36, 0.58, gold),
      ...around(8, 0.84, 1.08, point),
      ...around(8, 0.84, 1.34, () => ball(0.09, solid('#fff2c4', 0.2))),
      ...around(4, 0.87, 0.75, (i) => ball(0.12, solid(i % 2 ? '#3f7de0' : '#d8304f', 0.2))),
    ];
  },
  cat_ears: (c) => {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.07, 0.07, 8, 28, Math.PI), solid(c, 0.1));
    const ear = (side: number) => {
      const group = put(new THREE.Group(), side * 0.62, 0.78, 0.05);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.72, 4), solid(c, 0.1));
      outer.position.y = 0.3;
      outer.scale.z = 0.45;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.46, 4), solid(lighter(c, 0.62), 0.25));
      inner.position.set(0, 0.24, 0.1);
      inner.scale.z = 0.45;
      group.add(outer, inner);
      group.rotation.z = -side * 0.34;
      return group;
    };
    return [hoop, ear(1), ear(-1)];
  },
  straw_summer: (c) => {
    const straw = solid(lighter(c, 0.35));
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.8, 0.09, 32), straw);
    return [put(brim, 0, 0.12), dome(1.07, straw), band(1.09, 0.24, 0.16, solid('#2f6fb5'))];
  },
  witch_cosmic: (c) => {
    const cloth = solid(c);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.86, 0.1, 32), solid(lighter(c, 0.1)));
    const tip = put(new THREE.Group(), 0, 1.16, 0);
    tip.add(pole(0.52, 0.05, 1.05, 0, cloth, 18));
    tip.rotation.set(-0.42, 0, -0.3);
    return [
      put(brim, 0, 0.14),
      pole(1.07, 0.52, 1.02, 0.16, cloth, 22),
      band(1.08, 0.2, 0.18, solid(GOLD, 0.15)),
      tip,
      put(star(0.24, solid('#ffe27a', 0.5)), 0, 0.62, 0.86),
    ];
  },
  beret_artist: (c) => {
    const cloth = put(ball(1.24, solid(c), [1, 0.42, 1]), 0.16, 0.74, -0.06);
    cloth.rotation.z = -0.2;
    return [
      cloth,
      band(1.0, 0.14, 0.34, solid(lighter(c, 0.15))),
      put(ball(0.09, solid(c)), 0.24, 1.3, -0.06),
    ];
  },
  halo_angel: (c) => [put(ring(0.78, 0.09, solid(c, 0.75)), 0, 1.62)],
  diamond_crown: (c) => {
    const silver = solid('#e8eef7', 0.18);
    const gem = (r: number) => new THREE.Mesh(new THREE.OctahedronGeometry(r), solid(c, 0.45));
    return [
      band(0.84, 0.26, 0.6, silver),
      ...around(10, 0.84, 0.98, (i) => {
        const g = gem(i % 2 ? 0.13 : 0.21);
        g.scale.y = 1.7;
        return g;
      }),
      put(gem(0.3), 0, 1.06, 0.86),
      ...around(10, 0.86, 0.73, () => ball(0.06, solid('#ffffff', 0.4))),
    ];
  },
  non_la_bienhoa: () => {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.42, 32, 1, true), solid('#f1dfb0', 0.05));
    return [
      put(leaf, 0, 0.76),
      put(ring(1.88, 0.05, solid('#c99a4a')), 0, 0.09),
      put(ring(1.42, 0.045, solid('#3f86c6')), 0, 0.45),
      put(ring(0.72, 0.04, solid('#c99a4a')), 0, 0.95),
      put(ball(0.2, solid('#f28bb0', 0.1), [1.2, 0.8, 0.5]), 0.2, 0.72, 1.02),
    ];
  },
  starlight_pin: (c) => {
    const pin = put(star(0.36, solid(c, 0.55)), 0.72, 0.36, 0.72);
    pin.rotation.y = 0.8;
    return [pin];
  },
};

/** Between the eyes to one eye, in metres. */
const EYE = 0.0427;
const FACES: Record<string, Make> = {
  glasses: (c) => {
    const wire = solid(c);
    return [-1, 1].flatMap((side) => [
      put(new THREE.Mesh(new THREE.TorusGeometry(0.0285, 0.0046, 8, 22), wire), side * EYE, -0.002, 0.026),
      put(box(0.007, 0.007, 0.1, wire), side * 0.0735, 0.004, -0.022),
      put(box(0.016, 0.007, 0.007, wire), side * 0.008, 0.002, 0.03),
    ]);
  },
  shades: (c) => {
    const glass = solid(c);
    return [
      ...[-1, 1].flatMap((side) => [
        put(ball(0.034, glass, [1, 0.72, 0.3]), side * EYE, -0.003, 0.026),
        put(ball(0.008, solid('#6d7391'), [1.4, 0.8, 0.5]), side * EYE - 0.012, 0.007, 0.036),
        put(box(0.008, 0.009, 0.1, glass), side * 0.0745, 0.006, -0.022),
      ]),
      put(box(0.04, 0.009, 0.008, glass), 0, 0.01, 0.03),
    ];
  },
  mustache: (c) =>
    [-1, 1].map((side) => {
      const half = put(ball(0.02, solid(c), [1, 0.42, 0.5]), side * 0.017, -0.046, 0.025);
      half.rotation.z = side * -0.3;
      return half;
    }),
  blush_anime: (c) =>
    [-1, 1].map((side) => put(ball(0.017, solid(c, 0.15), [1, 0.6, 0.3]), side * 0.057, -0.036, 0.002)),
  bandage: (c) => [
    put(box(0.046, 0.015, 0.012, solid(c)), 0, -0.026, 0.028),
    put(box(0.015, 0.0155, 0.014, solid('#fff6e2')), 0, -0.026, 0.028),
  ],
  eyepatch: (c) => {
    const strap = put(box(0.17, 0.008, 0.008, solid(c)), 0.012, 0.034, 0.024);
    strap.rotation.z = -0.32;
    return [put(ball(0.034, solid(c), [1, 0.95, 0.3]), -EYE, -0.002, 0.022), strap];
  },
  mask_kawaii: (c) => {
    const cloth = solid(lighter(c, 0.45));
    return [
      put(ball(0.07, cloth, [1, 0.66, 0.74]), 0, -0.06, -0.022),
      put(ball(0.0105, solid('#5b4636'), [1.25, 0.8, 0.5]), 0, -0.05, 0.03),
      ...[-1, 1].map((side) =>
        put(ball(0.009, solid('#f49bb6'), [1.2, 0.8, 0.5]), side * 0.028, -0.061, 0.025),
      ),
    ];
  },
};

/** Hats the hair goes into. The others sit on top of it. */
const COVERS = new Set(['beanie', 'cap', 'chef', 'straw_summer', 'witch_cosmic', 'non_la_bienhoa']);

/** Where a piece is fastened: on the hair or on the face. */
export const adornPlace = (sprite: string): 'hat' | 'face' =>
  (sprite.split(':')[0] ?? '') in FACES ? 'face' : 'hat';

/** A piece by its sprite name, `kind:#colour`; an unknown one is simply not there. */
export function buildAdorn(sprite: string): THREE.Group {
  const [kind = '', color = '#888888'] = sprite.split(':');
  const group = new THREE.Group();
  group.userData.covers = COVERS.has(kind);
  group.add(...((HATS[kind] ?? FACES[kind])?.(color) ?? []));
  return group;
}
