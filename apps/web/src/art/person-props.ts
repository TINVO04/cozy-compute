import { getRodVisualColors, normalizeRodId, normalizeSwordId, SWORDS } from '@cozy/game-data';
import * as THREE from 'three';

/** Things a person carries. Every one points up along +y with its grip at the origin, in metres. */
export type PersonProp = { kind: 'sword'; id: string; held: boolean } | { kind: 'rod'; id: string };

export const propKey = (p: PersonProp | null): string =>
  !p
    ? ''
    : p.kind === 'rod'
      ? `rod:${normalizeRodId(p.id)}`
      : `${p.held ? 'hand' : 'back'}:${normalizeSwordId(p.id)}`;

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
  const t = 0.009;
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

/** Length of the drawn rod from the grip, shared with whoever hangs the line on its tip. */
export const ROD_LENGTH = 1.55;
function rod(id: string): THREE.Group {
  const c = getRodVisualColors(normalizeRodId(id));
  const group = new THREE.Group();
  group.add(
    pole(0.017, 0.017, 0.42, -0.24, solid('#2b2320')),
    pole(0.013, 0.004, ROD_LENGTH - 0.18, 0.18, solid(c.body, c.glow ? 0.3 : 0)),
  );
  for (const y of [0.24, 0.62, 0.98, 1.28])
    group.add(pole(0.016, 0.016, 0.022, y, solid(c.accent, c.glow ? 0.5 : 0.1)));
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 14), solid(c.reel, 0.1));
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0, 0.07, -0.05);
  group.add(reel);
  return group;
}

export const buildProp = (p: PersonProp): THREE.Group => (p.kind === 'rod' ? rod(p.id) : sword(p.id, p.held));
export function disposeProp(thing: THREE.Object3D): void {
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
}
