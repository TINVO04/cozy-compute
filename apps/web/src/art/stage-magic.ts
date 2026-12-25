import type Phaser from 'phaser';
import * as THREE from 'three';
import { solid } from './blades';
import { ensureWingTexture } from './wing-textures';

/**
 * Wings and auras for the mirror. In the town the game draws them round the sheet; a person seen in 3D wears the same
 * things here, fastened between the shoulder blades.
 */
const put = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.position.set(x, y, z);
  return o;
};
const dot = (r: number, color: string, glow = 0.8) =>
  new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), solid(color, glow));

/** The town's own picture of a wing. */
function wingPicture(kind: string): HTMLCanvasElement | null {
  let made: HTMLCanvasElement | null = null;
  const scene = {
    textures: {
      exists: () => false,
      addCanvas: (_: string, c: HTMLCanvasElement) => {
        made = c;
        return { setFilter: () => undefined };
      },
    },
  };
  ensureWingTexture(scene as unknown as Phaser.Scene, kind, 'front');
  return made;
}

export function buildMagic(sprite: string): THREE.Group {
  const kind = sprite.split(':')[0]!;
  const group = new THREE.Group();
  const every = (work: (clip: string, u: number, now: number) => void) => {
    // Its own clock: a cloud does not hurry because its master runs.
    group.userData.work = (clip: string, u: number) => work(clip, u, performance.now());
  };
  if (kind.startsWith('wings_')) {
    const picture = wingPicture(kind);
    if (!picture) return group;
    const map = new THREE.CanvasTexture(picture);
    map.colorSpace = THREE.SRGBColorSpace;
    // Painted for this pair alone; materials do not take their pictures with them.
    group.userData.pictures = [map];
    const [w, h] = [(picture.width / 58) * 0.62, (picture.height / 58) * 0.62];
    const wings = [1, -1].map((side) => {
      const paint = new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        side: THREE.DoubleSide,
        alphaTest: 0.05,
      });
      const wing = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paint);
      // The root of the drawn wing is its right edge; the other side is its mirror image.
      wing.geometry.translate(-w * 0.44, h * 0.02, 0);
      const arm = put(new THREE.Group(), side * 0.02, -0.02, -0.12);
      arm.scale.x = side;
      arm.add(wing);
      group.add(arm);
      return [arm, side] as const;
    });
    every((_, __, now) => {
      for (const [arm, side] of wings) arm.rotation.y = side * (0.32 + 0.24 * Math.sin(now / 320));
    });
    return group;
  }
  if (kind === 'snowfall') {
    // Off to one side and a little behind: right above the head it passes for a cook's hat.
    const cloud = put(new THREE.Group(), 0.36, 0.56, -0.2);
    for (const [x, y, r] of [
      [0, 0, 0.12],
      [0.13, -0.02, 0.09],
      [-0.13, -0.015, 0.1],
      [0.05, 0.05, 0.09],
    ] as const)
      cloud.add(put(dot(r, '#dbe7f3', 0.35), x, y));
    cloud.scale.set(0.85, 0.6, 0.85);
    const flakes = Array.from({ length: 14 }, () => dot(0.013, '#ffffff', 1));
    group.add(cloud, ...flakes);
    every((_, __, now) => {
      cloud.position.x = 0.36 + 0.03 * Math.sin(now * 0.0009);
      flakes.forEach((f, i) => {
        const fall = (now * 0.00025 + i * 0.381) % 1;
        f.position.set(
          (((i * 37) % 30) - 15) * 0.02,
          0.66 - fall * 1.6,
          0.04 + (((i * 23) % 22) - 11) * 0.022,
        );
      });
    });
    return group;
  }
  const orb = kind === 'magic_orb' ? put(dot(0.075, '#c084fc', 0.7), -0.38, 0.22, -0.12) : null;
  if (orb) group.add(orb);
  const hues = orb ? ['#e9ff8f'] : ['#ffffff', '#fde047', '#38bdf8', '#f472b6', '#fef08a', '#ffffff'];
  const ring = Array.from({ length: orb ? 4 : 6 }, (_, i) =>
    orb
      ? dot(0.018, hues[0]!, 1)
      : new THREE.Mesh(new THREE.OctahedronGeometry(0.036), solid(hues[i % hues.length]!, 1)),
  );
  group.add(...ring);
  every((_, __, now) => {
    ring.forEach((o, i) => {
      const a = (i / ring.length) * Math.PI * 2 + now * 0.0008;
      o.position.set(
        Math.cos(a) * 0.5,
        0.25 - ((i * 0.37) % 0.85) + 0.04 * Math.sin(now * 0.002 + i),
        Math.sin(a) * 0.5,
      );
      o.rotation.y = now * 0.003;
    });
    if (orb) orb.position.y = 0.22 + 0.04 * Math.sin(now * 0.0026);
  });
  return group;
}
