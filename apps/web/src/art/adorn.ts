import * as THREE from 'three';
import { pole, solid } from './blades';
import type { HandPose } from './handheld';
import { buildWearable, wearablePlace } from './wearables';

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
/** Below zero it is darker instead. */
const lighter = (color: string, by: number) =>
  `#${new THREE.Color(color).lerp(new THREE.Color(by < 0 ? '#000000' : '#ffffff'), Math.abs(by)).getHexString()}`;
const GOLD = '#f2c14e';

const HATS: Record<string, Make> = {
  bucket: (c) => {
    const cloth = solid(c);
    return [
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.89, 1.08, 0.83, 32), cloth), 0, 0.56),
      put(new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.39, 0.31, 32), cloth), 0, 0.08),
      band(1.07, 0.14, 0.22, solid('#38584a')),
      put(ring(1.38, 0.034, solid('#fff1db')), 0, -0.073),
      put(box(0.35, 0.16, 0.06, solid('#fff8ee')), 0, 0.29, 1.06),
    ];
  },
  hardhat: (c) => {
    const shell = solid(c);
    const ridge = dome(1, solid(lighter(c, 0.28)));
    ridge.scale.set(0.19, 1.17, 1.1);
    const brim = put(
      new THREE.Mesh(new THREE.CylinderGeometry(1.17, 1.23, 0.113, 32), shell),
      0,
      0.058,
      0.22,
    );
    brim.scale.z = 1.13;
    return [dome(1.1, shell), ridge, brim, band(1.113, 0.092, 0.125, solid('#ffea96'))];
  },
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
  fedora: (c) => {
    const felt = solid(c);
    const brim = put(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.62, 0.09, 32), felt), 0, 0.14);
    const crown = put(ball(1.06, felt, [1, 0.98, 1]), 0, 0.2);
    // The pinch in front.
    const dent = put(ball(0.4, solid(lighter(c, -0.14)), [0.5, 0.5, 1.5]), 0, 1.14, 0.1);
    return [brim, crown, dent, band(1.09, 0.24, 0.2, solid('#1d1a1a'))];
  },
  tricorne: (c) => {
    const felt = solid(c);
    const gold = solid(GOLD, 0.15);
    const flaps = [0, 1, 2].flatMap((i) => {
      const a = (i / 3) * Math.PI * 2 + Math.PI;
      const flap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.3, 0.62, 16, 1, true, -0.92, 1.84),
        felt,
      );
      const edge = new THREE.Mesh(
        new THREE.CylinderGeometry(1.77, 1.75, 0.09, 16, 1, true, -0.92, 1.84),
        gold,
      );
      const g = new THREE.Group();
      g.rotation.y = a;
      g.add(put(flap, 0, 0.42, -0.24), put(edge, 0, 0.75, -0.24));
      return [g];
    });
    const plume = put(new THREE.Group(), 0.95, 0.75, -0.2);
    plume.add(put(ball(0.2, solid('#fdf8f0', 0.1), [0.55, 2.7, 1]), 0, 0.4));
    plume.rotation.z = -0.5;
    return [dome(1.08, felt), ...flaps, plume];
  },
  bunny_ears: (c) => {
    const ear = (side: number) => {
      const g = put(new THREE.Group(), side * 0.42, 0.9, 0);
      const inner = put(ball(0.2, solid('#f7b6c8', 0.1), [0.62, 2.6, 0.4]), 0, 0.72, 0.09);
      g.add(put(ball(0.24, solid(c, 0.08), [0.85, 3.1, 0.5]), 0, 0.7), inner);
      if (side < 0) {
        // One of them has had enough and hangs over.
        const bent = put(new THREE.Group(), 0, 1.1);
        bent.add(put(ball(0.22, solid(c, 0.08), [0.85, 2, 0.5]), 0, 0.3));
        bent.rotation.z = 2.1;
        g.add(bent);
      }
      g.rotation.z = side * -0.16;
      return g;
    };
    return [
      new THREE.Mesh(new THREE.TorusGeometry(1.07, 0.07, 8, 28, Math.PI), solid('#f7b6c8', 0.1)),
      ear(1),
      ear(-1),
    ];
  },
  sport_band: (c) => [band(1.1, 0.3, 0.06, solid(c)), band(1.105, 0.08, 0.17, solid('#ffffff', 0.1))],
  santa: (c) => {
    const cloth = solid(c, 0.05);
    const fur = solid('#fffaf2', 0.15);
    const flop = put(new THREE.Group(), 0.1, 1.05, -0.05);
    flop.add(pole(0.62, 0.34, 0.66, -0.05, cloth, 18));
    const end = put(new THREE.Group(), 0, 0.58);
    end.add(pole(0.36, 0.12, 0.85, 0, cloth, 16), put(ball(0.29, fur), 0, 0.95));
    end.rotation.z = -1.35;
    flop.add(end, put(ball(0.36, cloth), 0, 0.58));
    flop.rotation.z = -0.55;
    return [
      dome(1.08, cloth),
      put(ball(0.86, cloth), 0.02, 0.62, -0.03),
      flop,
      put(ring(1.07, 0.21, fur), 0, 0.12),
    ];
  },
  elf: (c) => {
    const cloth = solid(c, 0.05);
    const red = solid('#d2232a', 0.05);
    const tip = put(new THREE.Group(), 0, 1.1, 0);
    tip.add(pole(0.5, 0.06, 0.95, 0, cloth, 16), put(ball(0.17, solid(GOLD, 0.3)), 0, 1.02));
    tip.rotation.set(-0.3, 0, 0.5);
    // A brim of points, like leaves folded up.
    const points = around(8, 1.1, 0.24, (i) => {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.62, 4), red);
      leaf.scale.z = 0.35;
      leaf.rotation.set(0.22, (i / 8) * Math.PI * 2, 0, 'YXZ');
      return leaf;
    });
    return [pole(1.08, 0.5, 1.05, 0.1, cloth, 22), put(ball(0.52, cloth), 0, 1.1), tip, ...points];
  },
  antlers: (c) => {
    const horn = solid(c);
    const side = (k: number) => {
      const g = put(new THREE.Group(), k * 0.5, 0.88, 0);
      g.add(pole(0.12, 0.085, 0.95, 0, horn, 8));
      for (const [y, long, turn] of [
        [0.4, 0.42, 1.0],
        [0.68, 0.5, -0.85],
        [0.9, 0.46, 0.55],
      ] as const) {
        const arm = put(new THREE.Group(), 0, y);
        arm.add(pole(0.085, 0.045, long, 0, horn, 8), put(ball(0.06, horn), 0, long));
        arm.rotation.z = -k * turn;
        g.add(arm);
      }
      g.rotation.z = -k * 0.42;
      return g;
    };
    return [
      new THREE.Mesh(new THREE.TorusGeometry(1.07, 0.075, 8, 28, Math.PI), solid('#b3262e', 0.05)),
      side(1),
      side(-1),
      put(ball(0.13, solid(GOLD, 0.3)), 0.82, 0.62, 0.24),
      put(ball(0.13, solid(GOLD, 0.3)), -0.82, 0.62, 0.24),
    ];
  },
  butterfly: (c) => {
    const clip = put(new THREE.Group(), 0.76, 0.52, 0.62);
    clip.rotation.set(-0.23, 0.81, -0.26);
    for (const s of [-1, 1]) {
      const wing = put(ball(0.22, solid(c), [0.76, 1.22, 0.28]), s * 0.185, 0.108);
      wing.rotation.z = -0.72 * s;
      clip.add(
        wing,
        put(ball(0.135, solid(lighter(c, 0.35)), [1, 1, 0.4]), s * 0.145, -0.133),
        put(ball(0.049, solid('#fffaf5')), s * 0.252, 0.181, 0.051),
      );
    }
    clip.add(ball(0.064, solid(GOLD), [1, 2.55, 1]));
    return [clip];
  },
  hair_bow: (c) => {
    const silk = solid(c, 0.08);
    const g = put(new THREE.Group(), -0.66, 0.82, 0.42);
    for (const k of [1, -1]) {
      const loop = put(ball(0.3, silk, [1.15, 0.8, 0.45]), k * 0.32, 0.04);
      loop.rotation.z = k * 0.35;
      const end = put(ball(0.2, solid(lighter(c, -0.12), 0.05), [0.5, 1.4, 0.3]), k * 0.16, -0.3);
      end.rotation.z = k * 0.4;
      g.add(loop, end);
    }
    g.add(put(ball(0.14, solid(lighter(c, 0.25), 0.1)), 0, 0.03, 0.06));
    g.rotation.set(-0.3, -0.75, 0.35);
    return [g];
  },
  frangipani: (c) => {
    const g = put(new THREE.Group(), 0.8, 0.42, 0.62);
    for (let i = 0; i < 5; i++) {
      const petal = new THREE.Group();
      petal.add(put(ball(0.19, solid(c, 0.15), [0.72, 1.25, 0.3]), 0, 0.22));
      petal.rotation.z = (i / 5) * Math.PI * 2;
      g.add(petal);
    }
    g.add(put(ball(0.13, solid('#f7b733', 0.25)), 0, 0, 0.05));
    g.rotation.set(-0.15, 0.85, 0);
    return [g];
  },
  hair_clips: (c) =>
    [c, '#f472b6', '#fde047'].map((hue, i) => {
      const clip = put(box(0.46, 0.09, 0.09, solid(hue, 0.2)), 0.83, 0.5 - i * 0.17, 0.62 + i * 0.02);
      clip.rotation.set(0, 0.92, 0.12 * (i - 1));
      return clip;
    }),
  holly: (c) => {
    const g = put(new THREE.Group(), -0.72, 0.68, 0.55);
    for (const k of [1, -1]) {
      const leaf = put(ball(0.26, solid('#1f7a43', 0.05), [1.3, 0.55, 0.3]), k * 0.27, 0.08);
      leaf.rotation.z = k * 0.45;
      g.add(leaf);
    }
    for (const [x, y] of [
      [0, -0.06],
      [0.12, 0.08],
      [-0.11, 0.09],
    ] as const)
      g.add(put(ball(0.105, solid(c, 0.15)), x, y, 0.1));
    g.rotation.set(-0.2, -0.85, 0.2);
    return [g];
  },
  starlight_pin: (c) => {
    const pin = put(star(0.36, solid(c, 0.55)), 0.72, 0.36, 0.72);
    pin.rotation.y = 0.8;
    return [pin];
  },
};

/** Between the eyes to one eye, in metres. */
const EYE = 0.0427;
/** The lobe of the left ear, a little outside the hair that falls over it. */
const EAR = { x: 0.082, y: -0.043, z: -0.04 } as const;
const FACES: Record<string, Make> = {
  aviator: (c) => {
    const gold = solid(GOLD, 0.2);
    return [
      ...[-1, 1].flatMap((s) => [
        put(ball(0.036, gold, [1, 0.86, 0.18]), s * EYE, -0.004, 0.025),
        put(ball(0.033, solid(c), [1, 0.86, 0.2]), s * EYE, -0.004, 0.028),
        put(ball(0.007, solid('#badbea'), [1.7, 0.54, 0.24]), s * EYE - 0.01, 0.007, 0.034),
        put(box(0.004, 0.005, 0.11, gold), s * 0.076, 0.005, -0.028),
      ]),
      put(box(0.056, 0.004, 0.005, gold), 0, 0.018, 0.026),
      put(box(0.026, 0.004, 0.005, gold), 0, 0.004, 0.026),
    ];
  },
  visor: (c) => {
    const frame = solid('#212036');
    return [
      put(box(0.17, 0.012, 0.022, frame), 0, 0.023, 0.023),
      put(ball(0.087, solid(c), [1, 0.34, 0.19]), 0, -0.002, 0.025),
      ...[-1, 1].flatMap((s) => [
        put(box(0.008, 0.014, 0.11, frame), s * 0.08, 0.02, -0.027),
        put(box(0.033, 0.005, 0.006, solid('#ffdbcb')), s * 0.046, 0.009, 0.038),
      ]),
    ];
  },
  star_drop: (c) =>
    [-1, 1].map((s) => {
      const jewel = put(new THREE.Group(), s * EAR.x, EAR.y, EAR.z);
      jewel.add(
        ball(0.008, solid('#fff5eb')),
        put(box(0.003, 0.026, 0.003, solid(GOLD)), 0, -0.015),
        put(star(0.019, solid(c, 0.26)), 0, -0.04),
      );
      jewel.rotation.y = s * 0.55;
      return jewel;
    }),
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

Object.assign(FACES, {
  heart_glasses: (c) => {
    const lens = solid(c, 0.25);
    const rim = solid(lighter(c, -0.2));
    const heart = (m: THREE.Material, size: number, z: number, side: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.032 * size);
      shape.bezierCurveTo(-0.05 * size, 0.004 * size, -0.03 * size, 0.036 * size, 0, 0.014 * size);
      shape.bezierCurveTo(0.03 * size, 0.036 * size, 0.05 * size, 0.004 * size, 0, -0.032 * size);
      return put(
        new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false }), m),
        side * EYE,
        0,
        z,
      );
    };
    return [
      ...[-1, 1].flatMap((side) => [
        heart(rim, 1.2, 0.024, side),
        heart(lens, 0.95, 0.027, side),
        put(box(0.008, 0.008, 0.1, rim), side * 0.0755, 0.008, -0.024),
      ]),
      put(box(0.024, 0.008, 0.007, rim), 0, 0.006, 0.027),
    ];
  },
  monocle: (c) => {
    const gold = solid(c, 0.2);
    const chain = Array.from({ length: 7 }, (_, i) =>
      put(
        ball(0.0032, gold),
        EYE + 0.03 + 0.012 * Math.sin((i / 6) * Math.PI),
        -0.012 - i * 0.0125,
        0.02 - i * 0.004,
      ),
    );
    return [
      put(new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0056, 8, 24), gold), EYE, -0.002, 0.027),
      ...chain,
    ];
  },
  freckles: (c) =>
    [-1, 1].flatMap((side) =>
      (
        [
          [0.036, -0.03],
          [0.046, -0.037],
          [0.054, -0.029],
          [0.062, -0.037],
        ] as const
      ).map(([x, y]) => put(ball(0.0034, solid(c), [1, 1, 0.5]), side * x, y, 0.017 - (x - 0.036) * 0.55)),
    ),
  whiskers: (c) =>
    [-1, 1].flatMap((side) =>
      [0, 1, 2].map((i) => {
        const hair = put(box(0.036, 0.0046, 0.004, solid(c)), side * 0.062, -0.026 - i * 0.0115, 0.012);
        hair.rotation.set(0, side * 0.55, side * (0.22 - 0.22 * i));
        return hair;
      }),
    ),
  red_nose: (c) => [
    put(ball(0.0155, solid(c, 0.4)), 0, -0.026, 0.036),
    put(ball(0.0045, solid('#ffffff', 0.6)), -0.005, -0.02, 0.049),
  ],
  lollipop: (c) => {
    const stick = pole(0.0032, 0.0032, 0.052, 0, solid('#ffffff', 0.1), 6);
    stick.rotation.set(1.2, 0, -0.55);
    return [
      put(stick, 0.006, -0.057, 0.022),
      put(ball(0.0185, solid(c, 0.15)), 0.028, -0.043, 0.062),
      put(ball(0.0105, solid('#ffe4ec', 0.2), [1, 1, 0.4]), 0.028, -0.043, 0.079),
    ];
  },
  bandana: (c) => {
    const cloth = solid(c);
    // Drawn tight over nose and cheeks, its corner hanging down in front.
    const point = put(new THREE.Mesh(new THREE.ConeGeometry(0.066, 0.085, 4), cloth), 0, -0.118, -0.008);
    point.rotation.set(Math.PI, 0, 0);
    point.scale.z = 0.42;
    return [
      put(ball(0.0735, cloth, [1.02, 0.6, 0.76]), 0, -0.063, -0.024),
      point,
      ...[-1, 0, 1].map((k) =>
        put(
          ball(0.0045, solid('#fff3e0', 0.1), [1, 1, 0.5]),
          k * 0.025,
          -0.066 - Math.abs(k) * 0.004,
          0.032 - Math.abs(k) * 0.005,
        ),
      ),
    ];
  },
  santa_beard: (c) => {
    const fur = solid(c, 0.12);
    const parts: THREE.Object3D[] = [-1, 1].map((side) => {
      const half = put(ball(0.026, fur, [1.2, 0.46, 0.5]), side * 0.02, -0.046, 0.022);
      half.rotation.z = side * -0.32;
      return half;
    });
    // Locks that follow the jaw and run together to a point.
    for (const [x, y, z, w, h] of [
      [0.062, -0.055, -0.026, 0.02, 0.034],
      [0.049, -0.078, -0.012, 0.024, 0.036],
      [0.028, -0.096, -0.002, 0.027, 0.042],
      [0, -0.108, 0.002, 0.032, 0.056],
    ] as const)
      for (const side of x ? [1, -1] : [1]) {
        const lock = put(ball(1, fur, [w, h, 0.021]), side * x, y, z);
        lock.rotation.z = side * -0.35 * (x / 0.06);
        parts.push(lock);
      }
    return parts;
  },
  hoops: (c) =>
    [-1, 1].map((side) => {
      const hoop = put(
        new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.0038, 8, 20), solid(c, 0.25)),
        side * EAR.x,
        EAR.y - 0.018,
        EAR.z,
      );
      hoop.rotation.y = 0.5 * side;
      return hoop;
    }),
  jade_drops: (c) =>
    [-1, 1].flatMap((side) => [
      put(ball(0.0055, solid(GOLD, 0.25)), side * EAR.x, EAR.y, EAR.z),
      put(ball(0.0115, solid(c, 0.35), [0.8, 1.5, 0.8]), side * EAR.x, EAR.y - 0.025, EAR.z),
    ]),
  baubles: (c) =>
    [-1, 1].flatMap((side) => [
      put(box(0.006, 0.009, 0.006, solid(GOLD, 0.3)), side * EAR.x, EAR.y - 0.006, EAR.z),
      put(ball(0.0165, solid(side > 0 ? c : '#2f8f4e', 0.2)), side * EAR.x, EAR.y - 0.026, EAR.z),
      put(ball(0.0045, solid('#ffffff', 0.6)), side * EAR.x + 0.004, EAR.y - 0.02, EAR.z + 0.014),
    ]),
  elf_ears: (c) =>
    [-1, 1].map((side) => {
      const ear = put(new THREE.Group(), side * 0.074, -0.006, -0.055);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.085, 10), solid(c, 0.05));
      outer.scale.z = 0.45;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.0105, 0.06, 8), solid('#e58f7b', 0.05));
      inner.scale.z = 0.4;
      ear.add(put(outer, 0, 0.034), put(inner, 0, 0.03, 0.006));
      ear.rotation.set(-0.25, side * 0.25, side * -1.02);
      return ear;
    }),
} satisfies Record<string, Make>);

/** Hats the hair goes into. The others sit on top of it. */
const COVERS = new Set([
  'bucket',
  'hardhat',
  'beanie',
  'cap',
  'chef',
  'straw_summer',
  'witch_cosmic',
  'non_la_bienhoa',
  'fedora',
  'tricorne',
  'santa',
  'elf',
]);

const PINNED = new Set(['hair_bow', 'frangipani', 'hair_clips', 'holly', 'starlight_pin', 'butterfly']);
const EXTRAS = {
  beads: 'wrist',
  cuff: 'wrist',
  camera: 'off',
  rose: 'off',
  drink: 'off',
  lantern: 'off',
  courier: 'behind',
  belt_bag: 'waist',
  watch: 'wrist',
  handbag: 'off',
  suitcase: 'off',
  candy_cane: 'off',
  easter_egg: 'off',
  party_star: 'off',
  pool_ball: 'off',
  pool_ring: 'waist',
  duck_float: 'waist',
  skis: 'behind',
  snowboard: 'behind',
  ski_goggles: 'face',
} as const;
type Extra = keyof typeof EXTRAS;
const HOLDS = {
  camera: 'handle',
  rose: 'stem',
  drink: 'cup',
  lantern: 'handle',
  handbag: 'handle',
  suitcase: 'handle',
  candy_cane: 'stem',
  easter_egg: 'stem',
  party_star: 'stem',
  pool_ball: 'ball',
} satisfies Record<{ [K in Extra]: (typeof EXTRAS)[K] extends 'off' ? K : never }[Extra], HandPose>;

function studioProp(kind: Extra, color: string) {
  const g = new THREE.Group();
  const paint = solid(color),
    ink = solid('#252448'),
    milk = solid('#fffaec'),
    gold = solid('#ffbf54');
  const loop = (r: number, w: number, m: THREE.Material) =>
    new THREE.Mesh(new THREE.TorusGeometry(r, w, 10, 40), m);
  const sides = [-1, 1];
  if (kind in HOLDS) g.userData.handheld = HOLDS[kind as keyof typeof HOLDS];
  switch (kind) {
    case 'beads':
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7;
        g.add(put(ball(0.0087, i % 3 ? paint : milk), 0, 0.037 * Math.cos(a), 0.037 * Math.sin(a)));
      }
      break;
    case 'cuff': {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.033, 24), paint);
      strap.rotation.z = Math.PI / 2;
      g.add(strap);
      for (const s of sides) {
        const rim = put(loop(0.04, 0.003, gold), s * 0.016);
        rim.rotation.y = Math.PI / 2;
        const gem = put(box(0.016, 0.008, 0.016, ink), 0, s * 0.041);
        gem.rotation.y = Math.PI / 4;
        g.add(rim, gem);
      }
      break;
    }
    case 'camera':
      g.add(
        put(loop(0.049, 0.005, ink), 0, -0.045),
        put(box(0.18, 0.105, 0.066, paint), 0, -0.133),
        put(box(0.18, 0.026, 0.071, milk), 0, -0.095),
        put(box(0.048, 0.023, 0.04, ink), 0, -0.073),
        put(ball(0.012, solid('#e34544')), 0.065, -0.08),
        put(loop(0.037, 0.009, ink), 0, -0.14, 0.052),
        put(ball(0.035, solid('#397fb0'), [1, 1, 0.45]), 0, -0.14, 0.049),
        put(ball(0.01, milk), -0.011, -0.128, 0.06),
      );
      break;
    case 'rose': {
      const leaf = solid('#31805c');
      g.add(pole(0.005, 0.005, 0.34, -0.12, leaf, 8), put(ball(0.043, paint, [1, 1.4, 1]), 0, 0.252));
      for (const s of sides) {
        const blade = put(ball(0.026, leaf, [0.66, 1.92, 0.41]), s * 0.028, 0.12 + s * 0.035);
        blade.rotation.z = -s * 0.69;
        g.add(blade);
      }
      g.add(
        ...around(6, 0.032, 0.245, (i) => {
          const petal = ball(0.029, solid(lighter(color, i % 2 ? 0.16 : 0.05)), [1, 1.7, 0.55]);
          petal.rotation.x = 0.42;
          return petal;
        }),
      );
      break;
    }
    case 'drink': {
      const tea = solid('#643c3c');
      g.add(
        pole(0.041, 0.052, 0.155, -0.081, paint, 20),
        pole(0.056, 0.054, 0.016, 0.072, milk, 20),
        pole(0.009, 0.009, 0.11, 0.075, ink, 10),
      );
      for (const y of [-0.062, -0.043]) g.add(...around(10, 0.042, y, () => ball(0.01, tea)));
      break;
    }
    case 'lantern':
      g.add(
        put(loop(0.062, 0.005, gold), 0, -0.058),
        put(ball(0.106, paint, [1, 0.92, 1]), 0, -0.201),
        pole(0.058, 0.058, 0.019, -0.119, gold, 20),
        pole(0.058, 0.058, 0.019, -0.302, gold, 20),
        pole(0.014, 0.02, 0.082, -0.385, paint, 12),
      );
      for (let i = 0; i < 5; i++) {
        const seam = put(loop(0.106, 0.003, gold), 0, -0.201);
        seam.rotation.y = (i * Math.PI) / 5;
        seam.scale.y = 0.92;
        g.add(seam);
      }
      break;
    case 'courier':
      g.userData.deep = 0.265;
      g.add(
        put(box(0.328, 0.33, 0.247, paint), 0, -0.16, -0.222),
        put(box(0.35, 0.065, 0.266, ink), 0, -0.026, -0.222),
        put(box(0.337, 0.03, 0.254, milk), 0, -0.256, -0.222),
        put(box(0.167, 0.093, 0.012, milk), 0, -0.15, -0.35),
        put(box(0.09, 0.014, 0.014, paint), 0, -0.15, -0.354),
      );
      break;
    case 'belt_bag': {
      const belt = put(ring(0.142, 0.014, ink), 0, 0.037);
      belt.scale.x = 1.12;
      g.add(
        belt,
        put(ball(0.098, paint, [1.15, 0.58, 0.61]), 0.056, 0.03, 0.134),
        put(box(0.148, 0.008, 0.01, solid('#ff8a42')), 0.055, 0.046, 0.185),
        put(box(0.013, 0.028, 0.013, gold), 0.088, 0.034, 0.193),
      );
      break;
    }
    case 'watch': {
      const strap = ring(0.032, 0.008, ink);
      strap.rotation.x = 0;
      strap.rotation.y = Math.PI / 2;
      g.add(
        strap,
        put(ball(0.026, paint, [1, 0.44, 1]), 0, 0.034),
        put(ball(0.021, ink, [1, 0.28, 1]), 0, 0.042),
        put(box(0.004, 0.002, 0.016, milk), 0, 0.048, 0.006),
        put(box(0.013, 0.002, 0.004, gold), 0.005, 0.048, 0),
      );
      break;
    }
    case 'handbag':
    case 'suitcase': {
      const travel = kind === 'suitcase';
      g.add(
        put(loop(0.056, 0.009, ink), 0, -0.048),
        put(box(0.235, travel ? 0.29 : 0.154, 0.107, paint), 0, travel ? -0.21 : -0.15),
      );
      if (travel) {
        for (const x of sides) g.add(put(ball(0.022, ink), x * 0.082, -0.36));
        for (let i = -2; i <= 2; i++) g.add(put(box(0.009, 0.216, 0.125, ink), i * 0.042, -0.207));
        g.add(put(box(0.06, 0.078, 0.02, gold), 0.068, -0.106, 0.069));
      } else
        g.add(put(box(0.245, 0.062, 0.118, ink), 0, -0.105), put(box(0.046, 0.033, 0.13, gold), 0, -0.134));
      break;
    }
    case 'candy_cane': {
      for (let i = 0; i < 16; i++)
        g.add(
          put(
            new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.026, 12), i % 2 ? milk : paint),
            0,
            i * 0.025 - 0.122,
          ),
        );
      for (let i = 0; i < 8; i++) {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.066, 0.017, 10, 6, Math.PI / 8 + 0.01),
          i % 2 ? milk : paint,
        );
        arc.rotation.z = (i * Math.PI) / 8;
        g.add(put(arc, -0.066, 0.265));
      }
      break;
    }
    case 'party_star':
    case 'easter_egg': {
      g.add(put(box(0.016, 0.29, 0.016, gold), 0, 0.04));
      if (kind === 'party_star')
        g.add(put(star(0.12, paint), 0, 0.23), put(star(0.07, milk), 0, 0.23, 0.041));
      else
        g.add(
          put(ball(0.081, paint, [1, 1.34, 1]), 0, 0.208),
          put(ring(0.079, 0.008, milk), 0, 0.212),
          put(ring(0.073, 0.006, gold), 0, 0.171),
        );
      break;
    }
    case 'pool_ball': {
      g.add(
        ball(0.124, paint),
        put(ring(0.12, 0.007, milk), 0, 0.03),
        put(ring(0.12, 0.007, gold), 0, -0.03),
      );
      break;
    }
    case 'pool_ring':
    case 'duck_float': {
      g.add(ring(0.244, 0.076, paint));
      if (kind === 'duck_float') {
        g.add(
          put(ball(0.086, paint), 0, 0.109, 0.244),
          put(ball(0.065, solid('#fa7235'), [1, 0.41, 0.83]), 0, 0.093, 0.313),
        );
        for (const s of sides) g.add(put(ball(0.011, ink), s * 0.04, 0.135, 0.315));
      } else
        for (let i = 0; i < 8; i++) {
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.244, 0.077, 14, 8, 0.28), milk);
          band.rotation.x = Math.PI / 2;
          band.rotateZ((i * Math.PI) / 4);
          g.add(band);
        }
      break;
    }
    case 'skis':
    case 'snowboard': {
      const single = kind === 'snowboard';
      const w = single ? 0.19 : 0.065;
      g.userData.deep = 0.15;
      for (const s of single ? [1] : sides) {
        const board = new THREE.Group();
        board.rotation.z = s * (single ? 0.5 : 0.29);
        board.position.set(0, -0.264, -0.176 + s * 0.021);
        board.add(box(w, 0.973, 0.026, paint));
        for (const t of sides)
          board.add(
            put(ball(w / 2, paint, [1, 1, 0.026 / w]), 0, t * 0.485),
            put(box(w, 0.041, 0.029, milk), 0, t * 0.427),
            put(box(w * 0.84, 0.11, 0.053, ink), 0, t * 0.151),
            put(box(w * 0.87, 0.032, 0.06, gold), 0, t * 0.151),
          );
        g.add(board);
      }
      break;
    }
    case 'ski_goggles': {
      g.add(put(box(0.183, 0.037, 0.023, ink), 0, 0, 0.02));
      for (const s of sides) {
        g.add(
          put(ball(0.047, ink, [1, 0.71, 0.54]), s * 0.041, 0, 0.018),
          put(ball(0.04, paint, [1, 0.65, 0.44]), s * 0.041, 0, 0.031),
          put(box(0.018, 0.005, 0.004, milk), s * 0.043, 0.009, 0.048),
        );
      }
      break;
    }
  }
  return g;
}
export type AdornPlace = 'hat' | 'hair' | 'face' | 'neck' | 'behind' | 'waist' | 'off' | 'wrist';
/** Where a piece is fastened. */
export const adornPlace = (sprite: string): AdornPlace => {
  const kind = sprite.split(':')[0] ?? '';
  if (Object.hasOwn(EXTRAS, kind)) return EXTRAS[kind as Extra];
  return wearablePlace(kind) ?? (Object.hasOwn(FACES, kind) ? 'face' : PINNED.has(kind) ? 'hair' : 'hat');
};
/** Whether a piece is made in 3D. Wings and auras are drawn by the game instead. */
export const isAdorn = (sprite: string): boolean => {
  const kind = sprite.split(':')[0] ?? '';
  if (Object.hasOwn(EXTRAS, kind)) return true;
  return Object.hasOwn(HATS, kind) || Object.hasOwn(FACES, kind) || wearablePlace(kind) !== null;
};

/** A piece by its sprite name, `kind:#colour`; an unknown one is simply not there. */
export function buildAdorn(sprite: string): THREE.Group {
  const [kind = '', color = '#888888'] = sprite.split(':');
  if (Object.hasOwn(EXTRAS, kind)) return studioProp(kind as Extra, color);
  const group = new THREE.Group();
  group.userData.covers = COVERS.has(kind);
  const worn = buildWearable(kind, color);
  if (worn) {
    group.add(...worn.parts);
    group.userData.work = worn.work;
    group.userData.deep = worn.deep ?? 0;
    worn.work?.('idle', 0);
    return group;
  }
  const make = Object.hasOwn(HATS, kind) ? HATS[kind] : Object.hasOwn(FACES, kind) ? FACES[kind] : undefined;
  group.add(...(make?.(color) ?? []));
  return group;
}
