import { getRodVisualColors, normalizeRodId, normalizeSwordId, SWORDS } from '@cozy/game-data';
import * as THREE from 'three';
import type { PersonProp } from './person-prop-key';

/** Things a person carries. Every one points up along +y with its grip at the origin, in metres. */
const solid = (color: string, glow = 0) => {
  const c = new THREE.Color(color);
  return new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: glow });
};
const pole = (r0: number, r1: number, length: number, from: number, material: THREE.Material, sides = 10) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, length, sides), material);
  mesh.position.y = from + length / 2;
  return mesh;
};

function blade(length: number, width: number, material: THREE.Material): THREE.Mesh {
  // A flattened diamond that narrows to a point, so both faces catch the light.
  const w = width / 2;
  const t = 0.016;
  const neck = length * 0.86;
  const p = [
    [-w, 0, 0],
    [0, 0, t],
    [w, 0, 0],
    [0, 0, -t],
    [-w * 0.86, neck, 0],
    [0, neck, t],
    [w * 0.86, neck, 0],
    [0, neck, -t],
    [0, length, 0],
  ];
  const faces = [
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 4,
    8,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      faces.flatMap((i) => p[i]!),
      3,
    ),
  );
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

function sword(id: string, held: boolean): THREE.Group {
  const s = SWORDS[normalizeSwordId(id)] ?? SWORDS.sword_training!;
  const group = new THREE.Group();
  const trim = solid(s.glowColor ?? '#a16207', 0.15);
  group.add(
    pole(0.014, 0.014, 0.2, -0.1, solid(s.sheathColor ?? '#334155')),
    pole(0.022, 0.018, 0.035, -0.135, trim),
  );
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.026, 0.04), trim);
  guard.position.y = 0.11;
  group.add(guard);
  if (held) {
    const edge = blade(0.84, 0.058, solid(s.bladeColor ?? '#e2e8f0', s.auraEffect ? 0.35 : 0.12));
    edge.position.y = 0.12;
    group.add(edge);
  } else {
    // Sheathed: the scabbard is what shows on the back.
    group.add(
      pole(0.026, 0.026, 0.8, 0.125, solid(s.sheathColor ?? '#334155'), 8),
      pole(0.029, 0.029, 0.05, 0.86, trim, 8),
    );
  }
  return group;
}

/** Length of the drawn rod from the grip. */
const ROD_LENGTH = 1.55;
/** Telescoped for the road, so it clears doorways. */
const SLUNG_LENGTH = 1.12;
/** The stiff part in the hands, and how many pieces the bending part is made of. */
const BUTT = 0.24;
const JOINTS = 8;

/** A rod that bends towards whatever pulls on it, with a reel that turns. */
export class Rod extends THREE.Group {
  /** The very end, where the line leaves. */
  readonly tip = new THREE.Object3D();
  private readonly joints: THREE.Group[] = [];
  private readonly reel = new THREE.Group();

  constructor(id: string, long: number) {
    super();
    const rodId = normalizeRodId(id);
    const c = getRodVisualColors(rodId);
    const body = solid(c.body, c.glow ? 0.3 : 0);
    const accent = solid(c.accent, c.glow ? 0.5 : 0.1);
    this.add(pole(0.023, 0.023, 0.48, -0.24, solid('#2b2320')), pole(0.028, 0.028, 0.03, -0.26, accent));
    const step = (long - BUTT) / JOINTS;
    const thick = (k: number) => 0.021 - 0.013 * (k / JOINTS);
    let on: THREE.Group | null = null;
    for (let k = 0; k < JOINTS; k++) {
      const joint = new THREE.Group();
      joint.position.y = k ? step : BUTT;
      // A little overlap hides the seam on the outside of the curve.
      joint.add(pole(thick(k), thick(k + 1), step + 0.008, 0, body));
      if (k % 2 === 0) joint.add(pole(thick(k) + 0.007, thick(k) + 0.007, 0.028, 0, accent));
      (on ?? this).add(joint);
      this.joints.push(joint);
      on = joint;
    }
    this.tip.position.y = step;
    this.joints.at(-1)!.add(this.tip);
    if (rodId === 'rod_twig')
      for (const [k, side] of [
        [3, 1],
        [5, -1],
      ] as const) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), solid('#4ade80', 0.15));
        leaf.scale.set(1, 0.5, 0.35);
        leaf.position.set(side * 0.055, step * 0.5, 0);
        leaf.rotation.z = side * 0.6;
        this.joints[k]!.add(leaf);
      }
    else if (c.glow) this.tip.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.034), accent));
    const metal = solid('#e2e8f0', 0.1);
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.045, 14), solid(c.reel, 0.1));
    spool.rotation.z = Math.PI / 2;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), accent);
    knob.position.set(0.05, 0.075, 0);
    const arm = pole(0.01, 0.01, 0.08, 0, metal, 6);
    arm.position.x = 0.04;
    this.reel.add(spool, arm, knob);
    this.reel.position.set(0, 0.09, -0.065);
    this.add(this.reel);
  }

  /** Bends by `amount` radians in all towards `pull`, a direction in the rod's own space. */
  bend(pull: THREE.Vector3, amount: number): void {
    const axis = new THREE.Vector3(0, 1, 0).cross(pull);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    // The thin end gives way first.
    const total = (JOINTS * (JOINTS + 1)) / 2;
    this.joints.forEach((joint, k) => joint.quaternion.setFromAxisAngle(axis, (amount * (k + 1)) / total));
  }

  /** Turns the reel's handle; `turns` counts whole rounds. */
  crank(turns: number): void {
    this.reel.rotation.x = turns * Math.PI * 2;
  }
}

export const buildProp = (p: PersonProp): THREE.Group =>
  p.kind === 'rod' ? new Rod(p.id, p.held ? ROD_LENGTH : SLUNG_LENGTH) : sword(p.id, p.held);
export function disposeProp(thing: THREE.Object3D): void {
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
}
