/** Loads the 3D hero and dresses it in the soft cartoon shading of its model sheet. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const HERO_URL = '/hero3d/qipao.glb';
export const HERO_CLIPS = ['idle', 'walk', 'run', 'sit', 'slash', 'cast', 'cheer'] as const;
export type HeroClip = (typeof HERO_CLIPS)[number];
/** Turn of the model for each facing: 0 down, 1 left, 2 right, 3 up. */
export const HERO_YAW = [0, -Math.PI / 2, Math.PI / 2, Math.PI] as const;

const LIGHT = new THREE.Vector3(-0.4, 0.72, 0.62).normalize();

/** `sink` is how far an outline sits behind its own part, so it never draws over the next one. */
const vertex = (outline: boolean, sink = 0) => `
#include <common>
#include <skinning_pars_vertex>
attribute vec3 color;
varying vec3 vC; varying vec3 vN; varying vec2 vU;
${outline ? 'uniform float width;' : ''}
void main() {
  vC = color; vU = uv;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vN = normalize(mat3(modelViewMatrix) * objectNormal);
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  ${outline ? `mv.xyz += vN * width; mv.z -= ${sink.toFixed(3)};` : ''}
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = `
uniform sampler2D map; uniform float hasMap, decal, metal, hair, skin, sheer; uniform vec3 light, tint;
varying vec3 vC; varying vec3 vN; varying vec2 vU;
void main() {
  vec3 n = normalize(vN);
  vec3 c = vC * tint;
  if (hasMap > 0.5) {
    vec4 t = texture2D(map, vU);
    t.rgb = pow(t.rgb, vec3(1.0 / 2.2));
    c = decal > 0.5 ? mix(c, t.rgb, t.a) : t.rgb * tint;
  }
  // Sheer cloth: the leg shows through wherever a sight line passes it. vC.r is the threshold.
  if (sheer > 0.5) {
    float facing = n.z / max(length(n.xz), 1e-4);
    c = mix(vec3(0.075, 0.125, 0.17), vec3(0.345, 0.285, 0.265), smoothstep(vC.r - 0.03, vC.r + 0.03, facing)) * tint;
  }
  // Every hair part carries the distance across its strands in vU.x, so fringe, buns and plaits match.
  if (hair > 0.5) {
    float lock = abs(sin(vU.x * 3.14159 / 7.0 + 0.5 * sin(vU.x * 0.31)));
    float fine = abs(sin(vU.x * 3.14159 / 2.1 + 1.3 * sin(vU.x * 0.23)));
    c *= 0.74 + 0.22 * smoothstep(0.0, 0.75, lock) + 0.09 * fine;
    float sheen = smoothstep(0.20, 0.40, n.y) * (1.0 - smoothstep(0.46, 0.68, n.y)) * smoothstep(0.25, 0.75, n.z);
    c += sheen * (0.35 + 0.65 * fine) * smoothstep(0.15, 0.7, lock) * vec3(0.20, 0.165, 0.155);
  }
  float d = dot(n, light);
  vec3 shade = skin > 0.5 ? vec3(0.965, 0.80, 0.76) : hair > 0.5 ? vec3(0.62, 0.60, 0.66) : vec3(0.82, 0.83, 0.90);
  float soft = skin > 0.5 ? 0.35 : 0.22;
  float lit = smoothstep(-soft, soft, d);
  if (decal > 0.5) lit = max(lit, smoothstep(0.2, 0.6, n.z));
  c *= mix(shade, vec3(1.0), lit);
  if (metal > 0.5) {
    c *= 0.72 + 0.5 * smoothstep(-0.3, 0.7, reflect(vec3(0.0, 0.0, -1.0), n).y);
    c += smoothstep(0.86, 0.97, dot(n, normalize(light + vec3(0.0, 0.0, 1.0)))) * 0.35;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const INK: Record<string, string> = { face: '#9c5e54', skin: '#9c5e54', dress: '#7d6a66' };
const SINK: Record<string, number> = { hair: 0.012, skin: 0.05 };
const rawColor = (hex: string) => new THREE.Color(hex).convertLinearToSRGB();

export type HeroTint = 'hair' | 'skin' | 'dress' | 'pants';

export interface Hero3D {
  root: THREE.Group;
  play(clip: HeroClip): void;
  update(seconds: number): void;
  tint(what: HeroTint, hex: string): void;
  show(slot: string, visible: boolean): void;
  /** 1 keeps the model sheet's proportions; a little more keeps the face readable at street size. */
  headScale(factor: number): void;
}

export async function loadHero3D(url = HERO_URL): Promise<Hero3D> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
  });
  const tints = new Map<string, THREE.Color[]>();
  const slots = new Map<string, THREE.Object3D[]>();
  for (const mesh of meshes) {
    const source = mesh.material as THREE.MeshStandardMaterial;
    const kind = source.name;
    const skin = kind === 'face' || kind === 'skin';
    const tint = new THREE.Color(1, 1, 1);
    const group = kind === 'sheer' ? 'pants' : skin ? 'skin' : kind;
    tints.set(group, [...(tints.get(group) ?? []), tint]);
    mesh.material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: source.map },
        hasMap: { value: source.map ? 1 : 0 },
        decal: { value: kind === 'face' ? 1 : 0 },
        metal: { value: kind === 'metal' ? 1 : 0 },
        hair: { value: kind === 'hair' ? 1 : 0 },
        skin: { value: skin ? 1 : 0 },
        sheer: { value: kind === 'sheer' ? 1 : 0 },
        light: { value: LIGHT },
        tint: { value: tint },
      },
      vertexShader: vertex(false),
      fragmentShader: FRAGMENT,
    });
    mesh.frustumCulled = false;
    const slot = String(mesh.userData.slot ?? '');
    slots.set(slot, [...(slots.get(slot) ?? []), mesh]);
    // Piping is a line already; outlining it would smear ink over the skin beside it.
    if (kind === 'trim') continue;
    const line = new THREE.SkinnedMesh(
      mesh.geometry,
      new THREE.ShaderMaterial({
        uniforms: { width: { value: 0.007 }, ink: { value: rawColor(INK[kind] ?? '#1c1519') } },
        side: THREE.BackSide,
        vertexShader: vertex(true, SINK[kind] ?? 0.03),
        fragmentShader: 'uniform vec3 ink; void main() { gl_FragColor = vec4(ink, 1.0); }',
      }),
    );
    line.bind(mesh.skeleton, mesh.bindMatrix);
    line.frustumCulled = false;
    mesh.parent!.add(line);
    slots.get(slot)!.push(line);
  }
  const head = gltf.scene.getObjectByName('head');
  const mixer = new THREE.AnimationMixer(gltf.scene);
  let current: THREE.AnimationAction | null = null;
  return {
    root: gltf.scene,
    play(name) {
      const clip = gltf.animations.find((a) => a.name === name);
      if (!clip) return;
      const next = mixer.clipAction(clip);
      if (next === current) return;
      next.reset().play();
      if (current) next.crossFadeFrom(current, 0.18, false);
      current = next;
    },
    update: (seconds) => void mixer.update(seconds),
    tint(what, hex) {
      for (const c of tints.get(what) ?? []) c.copy(rawColor(hex));
    },
    show(slot, visible) {
      for (const o of slots.get(slot) ?? []) o.visible = visible;
    },
    headScale: (factor) => void head?.scale.setScalar(factor),
  };
}

/** The camera every sprite of the game is seen through: straight on, very slightly from above. */
export function heroCamera(aspect: number, height = 6.7): THREE.OrthographicCamera {
  const w = (height * aspect) / 2;
  const cam = new THREE.OrthographicCamera(-w, w, height / 2, -height / 2, 0.1, 50);
  cam.position.set(0, 3.02 + Math.sin(0.12) * 10, Math.cos(0.12) * 10);
  cam.lookAt(0, 3.02, 0);
  return cam;
}
