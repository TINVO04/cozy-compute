/**
 * People made of layers: one bare body per build, a head (face and hair), and any clothes on top.
 * Bodies, heads and sample clothes come from VRoid samples (CC0). Motion comes from Quaternius (CC0)
 * and gait-motion-lab (MIT).
 */
import {
  VRMHumanBoneList,
  VRMLoaderPlugin,
  VRMUtils,
  type VRM,
  type VRMHumanBoneName,
} from '@pixiv/three-vrm';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type AnimeBuild = 'nu' | 'nam';
export const ANIME_HEADS = [
  { id: 'victoria', name: 'Victoria', build: 'nu' },
  { id: 'shino', name: 'Shino', build: 'nu' },
  { id: 'shibu', name: 'Shibu', build: 'nu' },
  { id: 'vita', name: 'Vita', build: 'nu' },
  { id: 'vivi', name: 'Vivi', build: 'nu' },
  { id: 'fumiriya', name: 'Fumiriya', build: 'nam' },
  { id: 'haru', name: 'Haru', build: 'nam' },
] as const satisfies readonly { id: string; name: string; build: AnimeBuild }[];
export type AnimeHead = (typeof ANIME_HEADS)[number]['id'];

/** Where a garment sits. A dress fills both `ao` and `quan`. */
export type AnimeSlot = 'ao' | 'quan' | 'giay';
export interface AnimeWear {
  id: string;
  name: string;
  build: AnimeBuild;
  slots: readonly AnimeSlot[];
}
/** Sample clothes that prove the layers work; the game's own wardrobe is added to this list. */
export const ANIME_WEAR: readonly AnimeWear[] = [
  { id: 'ao-len-nu', name: 'Áo len', build: 'nu', slots: ['ao'] },
  { id: 'ao-trang', name: 'Áo trắng', build: 'nu', slots: ['ao'] },
  { id: 'chan-vay', name: 'Chân váy', build: 'nu', slots: ['quan'] },
  { id: 'vay-hong', name: 'Váy hồng', build: 'nu', slots: ['ao', 'quan'] },
  { id: 'vay-xanh', name: 'Váy xanh', build: 'nu', slots: ['ao', 'quan'] },
  { id: 'giay-nau-nu', name: 'Giày nâu', build: 'nu', slots: ['giay'] },
  { id: 'giay-hong', name: 'Giày hồng', build: 'nu', slots: ['giay'] },
  { id: 'ao-hoodie', name: 'Áo hoodie', build: 'nam', slots: ['ao'] },
  { id: 'ao-len-nam', name: 'Áo len', build: 'nam', slots: ['ao'] },
  { id: 'quan-nam', name: 'Quần dài', build: 'nam', slots: ['quan'] },
  { id: 'giay-nau-nam', name: 'Giày nâu', build: 'nam', slots: ['giay'] },
];
/** Puts a garment on, taking off whatever used the same place; choosing a worn garment takes it off. */
export function changeWear(worn: readonly string[], id: string): string[] {
  if (worn.includes(id)) return worn.filter((w) => w !== id);
  const slots = ANIME_WEAR.find((w) => w.id === id)?.slots ?? [];
  const stays = worn.filter((w) => !ANIME_WEAR.find((x) => x.id === w)?.slots.some((s) => slots.includes(s)));
  return [...stays, id];
}

export const ANIME_CLIPS = [
  'idle',
  'walk',
  'run',
  'sit',
  'slash',
  'cast',
  'cheer',
  'water',
  'chop',
  'talk',
] as const;
export type AnimeClip = (typeof ANIME_CLIPS)[number];
export type AnimeTint = 'hair' | 'skin';
/** Turn of the model for each facing: 0 down, 1 left, 2 right, 3 up. */
export const ANIME_YAW = [0, -Math.PI / 2, Math.PI / 2, Math.PI] as const;

/** Bone turns as whole numbers (1/10000), hips as a share of the hip height. */
export interface MotionClip {
  seconds: number;
  frames: number;
  loop: boolean;
  hips: number[];
  bones: Record<string, number[]>;
}
type Motions = Record<string, MotionClip>;
/** Some clips differ between women and men (`walk@nu`); the rest are shared. */
export const clipFor = (motions: Motions, clip: AnimeClip, build: AnimeBuild): MotionClip =>
  motions[`${clip}@${build}`] ?? motions[clip]!;

let motions: Promise<Motions> | null = null;
const loadMotions = () =>
  (motions ??= fetch('/anime3d/motion.json')
    .then((r) => {
      if (!r.ok) throw new Error(`motion ${r.status}`);
      return r.json() as Promise<Motions>;
    })
    .catch((error: unknown) => {
      motions = null;
      throw error;
    }));

/** Older VRM files face away from the viewer, so their turns are mirrored front to back. */
export function flipForOldVrm(values: number[], size: 3 | 4): number[] {
  return values.map((v, i) => ((size === 4 ? i % 2 === 0 : i % 3 !== 1) ? -v : v));
}

function buildClip(vrm: VRM, name: AnimeClip, m: MotionClip): THREE.AnimationClip {
  const old = vrm.meta.metaVersion === '0';
  const times = Array.from({ length: m.frames }, (_, i) => (m.seconds * i) / (m.frames - 1));
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [bone, raw] of Object.entries(m.bones)) {
    const node = vrm.humanoid.getNormalizedBoneNode(bone as VRMHumanBoneName);
    if (!node) continue;
    const turns = raw.map((v) => v / 1e4);
    tracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${node.name}.quaternion`,
        turns.length === 4 ? [0] : times,
        old ? flipForOldVrm(turns, 4) : turns,
      ),
    );
  }
  const hips = vrm.humanoid.getNormalizedBoneNode('hips')!;
  const rest = vrm.humanoid.normalizedRestPose.hips!.position!;
  const moves = m.hips.map((v) => (v / 1e4) * rest[1]);
  tracks.push(
    new THREE.VectorKeyframeTrack(
      `${hips.name}.position`,
      times,
      (old ? flipForOldVrm(moves, 3) : moves).map((v, i) => v + rest[i % 3]!),
    ),
  );
  return new THREE.AnimationClip(name, m.seconds, tracks);
}

interface Layer {
  vrm: VRM;
  /** Runs of body triangles this garment always covers: first, how many. */
  hides: [number, number][];
}
async function loadLayer(file: string): Promise<Layer> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(`/anime3d/${file}.vrm`);
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => void (o.frustumCulled = false));
  // The rim glow was meant for close-ups; at street size it breaks the outline into white specks.
  for (const mesh of meshesOf(vrm))
    for (const m of [mesh.material].flat() as Toon[]) {
      m.matcapFactor?.multiplyScalar(0.25);
      m.parametricRimColorFactor?.multiplyScalar(0.25);
    }
  const extras = (gltf.asset as { extras?: { hides?: [number, number][] } }).extras;
  return { vrm, hides: extras?.hides ?? [] };
}

/** Keeps the triangles no garment covers, so skin cannot poke through cloth. */
export function uncovered(index: ArrayLike<number>, hides: readonly (readonly [number, number])[]): number[] {
  const gone = new Uint8Array(index.length / 3);
  for (const [start, count] of hides) gone.fill(1, start, start + count);
  const kept: number[] = [];
  for (let t = 0; t < gone.length; t++)
    if (!gone[t]) kept.push(index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!);
  return kept;
}

const meshesOf = (vrm: VRM) => {
  const list: THREE.Mesh[] = [];
  vrm.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) list.push(o);
  });
  return list;
};

type Toon = THREE.Material & {
  color: THREE.Color;
  shadeColorFactor?: THREE.Color;
  matcapFactor?: THREE.Color;
  parametricRimColorFactor?: THREE.Color;
  map: THREE.Texture | null;
  shadeMultiplyTexture?: THREE.Texture | null;
};
interface Original {
  color: THREE.Color;
  shade: THREE.Color | null;
  map: THREE.Texture | null;
  shadeMap: THREE.Texture | null;
}

function repaint(texture: THREE.Texture, change: (d: Uint8ClampedArray) => void): THREE.Texture {
  const image = texture.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  change(data.data);
  ctx.putImageData(data, 0, 0);
  const copy = new THREE.CanvasTexture(canvas);
  copy.flipY = texture.flipY;
  copy.colorSpace = texture.colorSpace;
  copy.wrapS = texture.wrapS;
  copy.wrapT = texture.wrapT;
  copy.channel = texture.channel;
  return copy;
}

const step = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const lightness = (r: number, g: number, b: number) => r * 0.3 + g * 0.59 + b * 0.11;

/** Hair is painted in its own colour. Levelling the strands to light grey lets them take any colour evenly. */
export function paintHair(d: Uint8ClampedArray, [r, g, b]: number[]): void {
  const seen = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3]! > 8) {
      seen[Math.round(lightness(d[i]!, d[i + 1]!, d[i + 2]!))]!++;
      n++;
    }
  let mid = 0;
  for (let sum = 0; mid < 255 && sum < n / 2; mid++) sum += seen[mid]!;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(90, 255 + (lightness(d[i]!, d[i + 1]!, d[i + 2]!) - mid) * 1.1) / 255;
    d[i] = r! * v;
    d[i + 1] = g! * v;
    d[i + 2] = b! * v;
  }
}

/** Stockings and gloves are painted on the same picture as the skin, so only skin-like pixels change. */
export function paintSkin(d: Uint8ClampedArray, tone: number[]): void {
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    const high = Math.max(r, g, b);
    const range = high - Math.min(r, g, b);
    if (high !== r || range < 1) continue;
    const hue = ((g - b) / range) * 60;
    const much = range / high;
    const k =
      step(-14, 2, hue) *
      (1 - step(34, 46, hue)) *
      step(0.04, 0.1, much) *
      (1 - step(0.55, 0.7, much)) *
      step(110, 170, high);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c]! * (1 - k + (k * tone[c]!) / 255);
  }
}

export interface Anime3D {
  root: THREE.Group;
  play(clip: AnimeClip): void;
  update(seconds: number): void;
  /** `null` goes back to the artist's own colour. */
  tint(what: AnimeTint, hex: string | null): void;
  headScale(factor: number): void;
  dispose(): void;
}

/** How far above the ground a bare foot rests, in metres. */
const BARE_SOLE = { nu: 0.035, nam: 0.02 } as const;

/**
 * Hangs the front and sides of a skirt from the thighs instead of the hips, so it lies over the lap
 * when sitting and lets the knees through when walking. Returns what to do every frame.
 */
function drapeSkirt(vrm: VRM): (() => void)[] {
  const hips = vrm.humanoid.getRawBoneNode('hips');
  if (!hips) return [];
  const jobs: (() => void)[] = [];
  const still = new THREE.Quaternion();
  for (const [side, letter] of [
    ['left', 'L'],
    ['right', 'R'],
  ] as const) {
    const thigh = vrm.humanoid.getRawBoneNode(`${side}UpperLeg`)!;
    for (const [part, share] of [
      ['Front', 0.8],
      ['Side', 0.6],
    ] as const) {
      const bone =
        vrm.scene.getObjectByName(`J_Sec_${letter}_Skirt${part}0`) ??
        vrm.scene.getObjectByName(`J_Sec_${letter}_Skirt${part}`);
      if (!bone) continue;
      const pivot = new THREE.Object3D();
      pivot.position.copy(thigh.position);
      hips.add(pivot);
      vrm.scene.updateMatrixWorld(true);
      pivot.attach(bone);
      jobs.push(() => void pivot.quaternion.slerpQuaternions(still, thigh.quaternion, share));
    }
  }
  if (jobs.length) vrm.springBoneManager?.setInitState();
  return jobs;
}

/** A person: the body for that head's build, the head, and the listed clothes. */
export async function loadAnime3D(headId: AnimeHead, wear: readonly string[] = []): Promise<Anime3D> {
  const build = ANIME_HEADS.find((h) => h.id === headId)!.build;
  const [clips, { vrm: body }, { vrm: head }, ...clothes] = await Promise.all([
    loadMotions(),
    loadLayer(`than-${build}`),
    loadLayer(`dau-${headId}`),
    ...wear.map((id) => loadLayer(`do-${id}`)),
  ]);
  const root = new THREE.Group();
  const stage = new THREE.Group();
  root.add(stage);
  // Bodies stand as if in shoes; without any, the soles come down to the ground.
  const shod = ANIME_WEAR.some((w) => wear.includes(w.id) && w.slots.includes('giay'));
  stage.position.y = shod ? 0 : -BARE_SOLE[build];
  stage.add(body.scene, head.scene, ...clothes.map((c) => c.vrm.scene));
  const hides = clothes.flatMap((c) => c.hides);
  if (hides.length)
    for (const mesh of meshesOf(body)) {
      const kept = uncovered(mesh.geometry.index!.array, hides);
      mesh.geometry.setIndex(kept);
      // The outline is drawn as a second group over the same triangles.
      for (const g of mesh.geometry.groups) g.count = kept.length;
    }

  const mixer = new THREE.AnimationMixer(body.scene);
  const actions = new Map<AnimeClip, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  const bodyHead = body.humanoid.getRawBoneNode('head')!;
  head.scene.updateMatrix();
  head.scene.updateMatrixWorld(true);
  const toHead = head.scene.matrixWorld
    .clone()
    .invert()
    .multiply(head.humanoid.getRawBoneNode('head')!.matrixWorld)
    .invert();
  head.scene.matrixAutoUpdate = false;
  // The heads were drawn for bodies of different sizes; bring them all to this body's neck.
  const headSize =
    body.humanoid.normalizedRestPose.hips!.position![1] / head.humanoid.normalizedRestPose.hips!.position![1];
  const fit = new THREE.Matrix4().makeScale(headSize, headSize, headSize);
  /** Carries the head along on the body's neck. */
  const followNeck = () => {
    root.updateMatrixWorld(true);
    head.scene.matrix
      .copy(stage.matrixWorld)
      .invert()
      .multiply(bodyHead.matrixWorld)
      .multiply(fit)
      .multiply(toHead);
    head.scene.updateMatrixWorld(true);
  };
  // Clothes are cut to the body's own skeleton, so they simply copy its pose.
  const pairs = clothes.flatMap(({ vrm }) =>
    VRMHumanBoneList.flatMap((name) => {
      const from = body.humanoid.getRawBoneNode(name);
      const to = vrm.humanoid.getRawBoneNode(name);
      return from && to ? [[from, to] as const] : [];
    }),
  );
  for (const { vrm } of clothes) vrm.humanoid.autoUpdateHumanBones = false;
  const drapes = clothes.flatMap(({ vrm }) => drapeSkirt(vrm));

  const layers = [body, head, ...clothes.map((c) => c.vrm)];
  const originals = new Map<Toon, Original>();
  const painted: THREE.Texture[] = [];
  const materials = (what: AnimeTint) => {
    const found = new Set<Toon>();
    for (const vrm of layers)
      for (const mesh of meshesOf(vrm))
        for (const m of [mesh.material].flat() as Toon[])
          if (what === 'hair' ? /HAIR/.test(m.name) : /SKIN/.test(m.name)) found.add(m);
    return found;
  };

  const advance = (seconds: number) => {
    mixer.update(seconds);
    body.update(seconds);
    for (const [from, to] of pairs) {
      to.quaternion.copy(from.quaternion);
      to.position.copy(from.position);
    }
    for (const drape of drapes) drape();
    followNeck();
    head.update(seconds);
    for (const { vrm } of clothes) vrm.update(seconds);
  };
  let clock = 0;
  let nextBlink = 2;
  return {
    root,
    play(name) {
      let next = actions.get(name);
      if (!next) {
        next = mixer.clipAction(buildClip(body, name, clipFor(clips, name, build)));
        actions.set(name, next);
      }
      if (next === current) return;
      next.reset().play();
      if (current)
        next.crossFadeFrom(current, name === 'sit' || current === actions.get('sit') ? 0.55 : 0.2, false);
      const first = !current;
      current = next;
      // Coming out of the T-pose flings hair and skirt about; let them hang before anyone looks.
      if (first) for (let i = 0; i < 90; i++) advance(i ? 1 / 60 : 0);
    },
    update(seconds) {
      clock += seconds;
      const since = clock - nextBlink;
      head.expressionManager?.setValue(
        'blink',
        since < 0 ? 0 : Math.max(0, 1 - Math.abs(since - 0.08) / 0.08),
      );
      if (since > 0.16) nextBlink = clock + 2 + Math.random() * 3;
      advance(seconds);
    },
    tint(what, hex) {
      const rgb = hex && [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const done = new Map<THREE.Texture, THREE.Texture>();
      const recolour = (texture: THREE.Texture) => {
        const known = done.get(texture);
        if (known || !rgb) return known ?? texture;
        const copy = repaint(texture, (d) => (what === 'hair' ? paintHair : paintSkin)(d, rgb));
        done.set(texture, copy);
        painted.push(copy);
        return copy;
      };
      for (const m of materials(what)) {
        const was: Original = originals.get(m) ?? {
          color: m.color.clone(),
          shade: m.shadeColorFactor?.clone() ?? null,
          map: m.map,
          shadeMap: m.shadeMultiplyTexture ?? null,
        };
        originals.set(m, was);
        m.map = was.map && recolour(was.map);
        if (m.shadeMultiplyTexture !== undefined)
          m.shadeMultiplyTexture = was.shadeMap && recolour(was.shadeMap);
        if (what !== 'hair') continue;
        m.color.copy(was.color);
        if (hex) m.color.setScalar(1);
        if (was.shade) m.shadeColorFactor!.copy(was.shade);
        if (hex && was.shade) m.shadeColorFactor!.setRGB(0.62, 0.58, 0.66);
      }
    },
    headScale(factor) {
      bodyHead.scale.setScalar(factor);
    },
    dispose() {
      mixer.stopAllAction();
      for (const t of painted) t.dispose();
      for (const vrm of layers) VRMUtils.deepDispose(vrm.scene);
    },
  };
}

/** The camera every sprite of the game is seen through: straight on, very slightly from above. Heights in metres. */
export function animeCamera(aspect: number, height = 2): THREE.OrthographicCamera {
  const w = (height * aspect) / 2;
  const middle = height * 0.45;
  const cam = new THREE.OrthographicCamera(-w, w, height / 2, -height / 2, 0.1, 50);
  cam.position.set(0, middle + Math.sin(0.12) * 10, Math.cos(0.12) * 10);
  cam.lookAt(0, middle, 0);
  return cam;
}

/** One soft light from the front, the way the models were painted to be lit. */
export function animeLights(): THREE.Object3D {
  const lights = new THREE.Group();
  const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 0.92);
  sun.position.set(-0.4, 0.8, 1);
  lights.add(sun, new THREE.AmbientLight(0xffffff, 0.35));
  return lights;
}
