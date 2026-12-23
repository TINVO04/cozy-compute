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
/** Hairstyles fit both builds. `brow` keeps the eyebrows in step with the style's own colour. */
export const ANIME_HAIR = [
  { id: 'duoi-lech', name: 'Đuôi lệch', brow: '#c9bf9a' },
  { id: 'dai-thang', name: 'Dài thẳng', brow: '#2c3050' },
  { id: 'ngang-vai', name: 'Ngang vai', brow: '#2c3050' },
  { id: 'bui-doi', name: 'Búi đôi', brow: '#7a5a4c' },
  { id: 'tai-meo', name: 'Tai mèo', brow: '#2f2a3a' },
  { id: 'tai-may', name: 'Tai máy', brow: '#aab4c0' },
  { id: 'bong-ngan', name: 'Bồng ngắn', brow: '#a8716d' },
  { id: 'roi-ngan', name: 'Rối ngắn', brow: '#2b2a44' },
] as const;
export type AnimeHair = (typeof ANIME_HAIR)[number]['id'];

/** Face sliders, each from -1 to 1; 0 is the face as drawn. */
export const FACE_SLIDERS = [
  { id: 'eyeSize', name: 'Cỡ mắt' },
  { id: 'eyeGap', name: 'Khoảng cách mắt' },
  { id: 'eyeTilt', name: 'Độ xếch mắt' },
  { id: 'eyeHeight', name: 'Mắt cao thấp' },
  { id: 'nose', name: 'Mũi' },
  { id: 'mouthWidth', name: 'Bề rộng miệng' },
  { id: 'mouthHeight', name: 'Miệng cao thấp' },
  { id: 'jaw', name: 'Bề rộng hàm' },
  { id: 'chin', name: 'Độ dài cằm' },
] as const;
export type FaceShape = Record<(typeof FACE_SLIDERS)[number]['id'], number>;
export const PLAIN_FACE = Object.fromEntries(FACE_SLIDERS.map((f) => [f.id, 0])) as FaceShape;
type Point = [number, number, number];
/** Measured from the head bone: x to the side, y up, z forward, in metres. */
export interface FaceSpots {
  eye: Point;
  nose: Point;
  mouth: Point;
  chin: Point;
}

const step = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** 1 around the middle of an oval, fading to 0 at `reach` times its size. */
const oval = (x: number, y: number, w: number, h: number, reach: number) =>
  1 - step(0.8, reach, Math.hypot(x / w, y / h));

/** Moves one point of the face. Smooth everywhere, so lashes, iris and skin travel together. */
export function shapeFace([x, y, z]: Point, face: FaceShape, at: FaceSpots): Point {
  const side = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const front = step(-0.01, 0.05, z);
  let [dx, dy, dz] = [0, 0, 0];

  const ex = ax - at.eye[0];
  const ey = y - at.eye[1];
  const eye = oval(ex, ey, 0.024, 0.018, 2) * front;
  const size = 1 + 0.2 * face.eyeSize;
  const tilt = 0.22 * face.eyeTilt;
  dx += side * eye * (ex * (size - 1) + 0.005 * face.eyeGap);
  dy += eye * (ey * (size - 1) + ex * tilt + 0.006 * face.eyeHeight);

  const nose = oval(x, y - at.nose[1], 0.01, 0.012, 2.2) * front;
  dz += nose * 0.006 * face.nose;
  dy += nose * 0.0015 * face.nose;

  const mouth = oval(x, y - at.mouth[1], 0.022, 0.008, 1.9) * front;
  dx += mouth * x * 0.32 * face.mouthWidth;
  dy += mouth * 0.005 * face.mouthHeight;

  const low = step(at.eye[1] - 0.012, at.chin[1] + 0.012, y) * front;
  dx += low * x * 0.16 * face.jaw;
  dy -= step(at.nose[1] - 0.008, at.chin[1], y) * front * 0.011 * face.chin;
  return [x + dx, y + dy, z + dz];
}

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
export type AnimeTint = 'hair' | 'skin' | 'eyes';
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
  notes: {
    /** Runs of body triangles this garment always covers: first, how many. */
    hides?: [number, number][];
    /** The box of the face a head layer was made for, measured from the head bone. */
    skull?: [Point, Point];
    spots?: FaceSpots;
  };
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
  return { vrm, notes: (gltf.asset as { extras?: Layer['notes'] }).extras ?? {} };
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
const PAINTED: Record<AnimeTint, RegExp> = { hair: /HAIR|FaceBrow/, skin: /SKIN/, eyes: /EyeIris/ };
const PAINTS: Record<AnimeTint, (d: Uint8ClampedArray, tone: number[]) => void> = {
  hair: paintHair,
  skin: paintSkin,
  eyes: paintIris,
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

/** Keeps the dark pupil and the bright lower rim, and swaps the colour in between. */
export function paintIris(d: Uint8ClampedArray, tone: number[]): void {
  let top = 1;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3]! > 8) top = Math.max(top, lightness(d[i]!, d[i + 1]!, d[i + 2]!));
  for (let i = 0; i < d.length; i += 4) {
    const v = lightness(d[i]!, d[i + 1]!, d[i + 2]!) / top;
    for (let c = 0; c < 3; c++) d[i + c] = tone[c]! * Math.min(1, v * 1.7) + 255 * 0.45 * step(0.6, 1, v);
  }
}

/** The underwear is painted on the same picture as the skin, so dark and strongly coloured pixels stay. */
export function paintSkin(d: Uint8ClampedArray, tone: number[]): void {
  for (let i = 0; i < d.length; i += 4) {
    const high = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
    const much = (high - Math.min(d[i]!, d[i + 1]!, d[i + 2]!)) / (high || 1);
    const k = step(105, 165, high) * (1 - step(0.55, 0.7, much));
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c]! * (1 - k + (k * tone[c]!) / 255);
  }
}

export interface Anime3D {
  root: THREE.Group;
  /** Height of the eyes above the ground, for a close look at the face. */
  eyeLevel: number;
  play(clip: AnimeClip): void;
  update(seconds: number): void;
  /** `null` goes back to the artist's own colour. */
  tint(what: AnimeTint, hex: string | null): void;
  shapeFace(face: FaceShape): void;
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

export interface AnimePerson {
  build: AnimeBuild;
  hair: AnimeHair;
  wear?: readonly string[];
}
/** A person: one body and face per build, a hairstyle, and the listed clothes. */
export async function loadAnime3D({ build, hair: hairId, wear = [] }: AnimePerson): Promise<Anime3D> {
  const [clips, { vrm: body }, faceLayer, hairLayer, ...clothes] = await Promise.all([
    loadMotions(),
    loadLayer(`than-${build}`),
    loadLayer(`mat-${build}`),
    loadLayer(`toc-${hairId}`),
    ...wear.map((id) => loadLayer(`do-${id}`)),
  ]);
  const head = faceLayer.vrm;
  const hair = hairLayer.vrm;
  const root = new THREE.Group();
  const stage = new THREE.Group();
  root.add(stage);
  // Bodies stand as if in shoes; without any, the soles come down to the ground.
  const shod = ANIME_WEAR.some((w) => wear.includes(w.id) && w.slots.includes('giay'));
  stage.position.y = shod ? 0 : -BARE_SOLE[build];
  stage.add(body.scene, head.scene, hair.scene, ...clothes.map((c) => c.vrm.scene));
  const hides = clothes.flatMap((c) => c.notes.hides ?? []);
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
  /** Hangs a layer that was made for another skull on this body's head bone. */
  const wearOnHead = (vrm: VRM, from: Layer['notes'], to: Layer['notes']) => {
    vrm.scene.updateMatrix();
    vrm.scene.updateMatrixWorld(true);
    const inverse = vrm.scene.matrixWorld
      .clone()
      .invert()
      .multiply(vrm.humanoid.getRawBoneNode('head')!.matrixWorld)
      .invert();
    vrm.scene.matrixAutoUpdate = false;
    const [a0, a1] = from.skull!.map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3];
    const [b0, b1] = to.skull!.map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3];
    const scale = b1.clone().sub(b0).divide(a1.clone().sub(a0));
    const fit = new THREE.Matrix4()
      .makeScale(scale.x, scale.y, scale.z)
      .setPosition(b0.clone().sub(a0.clone().multiply(scale)));
    fit.multiply(inverse);
    return () => {
      vrm.scene.matrix.copy(stage.matrixWorld).invert().multiply(bodyHead.matrixWorld).multiply(fit);
      vrm.scene.updateMatrixWorld(true);
    };
  };
  const carried = [
    wearOnHead(head, faceLayer.notes, faceLayer.notes),
    wearOnHead(hair, hairLayer.notes, faceLayer.notes),
  ];
  /** Carries face and hair along on the body's neck. */
  const followNeck = () => {
    root.updateMatrixWorld(true);
    for (const carry of carried) carry();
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

  const layers = [body, head, hair, ...clothes.map((c) => c.vrm)];
  const originals = new Map<Toon, Original>();
  const painted: THREE.Texture[] = [];
  const materials = (what: AnimeTint) => {
    const found = new Set<Toon>();
    for (const vrm of layers)
      for (const mesh of meshesOf(vrm))
        for (const m of [mesh.material].flat() as Toon[]) if (PAINTED[what].test(m.name)) found.add(m);
    return found;
  };

  const browHex = ANIME_HAIR.find((h) => h.id === hairId)!.brow;
  const browTone = [1, 3, 5].map((i) => parseInt(browHex.slice(i, i + 2), 16));
  /** Eyebrows take the hairstyle's own colour unless the player picks one. */
  const browColour = (m: Toon) => {
    if (!m.map) return;
    m.map = repaint(m.map, (d) => paintHair(d, browTone));
    painted.push(m.map);
    if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = m.map;
  };

  // The face as drawn, so sliders always start from the same place.
  const spots = faceLayer.notes.spots!;
  const headAt = head.humanoid.getRawBoneNode('head')!.getWorldPosition(new THREE.Vector3());
  head.scene.worldToLocal(headAt);
  const drawn = meshesOf(head).map((mesh) => ({
    mesh,
    rest: Float32Array.from(mesh.geometry.attributes.position!.array),
    moves: (mesh.geometry.morphAttributes.position ?? []).map((a) => Float32Array.from(a.array)),
  }));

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
    hair.update(seconds);
    for (const { vrm } of clothes) vrm.update(seconds);
  };
  let clock = 0;
  let nextBlink = 2;
  root.updateMatrixWorld(true);
  const eyeLevel = bodyHead.getWorldPosition(new THREE.Vector3()).y + spots.eye[1];
  return {
    root,
    eyeLevel,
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
        const copy = repaint(texture, (d) => PAINTS[what](d, rgb));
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
        if (what === 'hair' && !hex && /FaceBrow/.test(m.name)) browColour(m);
        if (what !== 'hair' || /FaceBrow/.test(m.name)) continue;
        m.color.copy(was.color);
        if (hex) m.color.setScalar(1);
        if (was.shade) m.shadeColorFactor!.copy(was.shade);
        if (hex && was.shade) m.shadeColorFactor!.setRGB(0.62, 0.58, 0.66);
      }
    },
    shapeFace(face) {
      // Older files look along -z, so forward is turned round on the way in and out.
      const moved = (x: number, y: number, z: number) =>
        shapeFace([x - headAt.x, y - headAt.y, headAt.z - z], face, spots);
      for (const { mesh, rest, moves } of drawn) {
        const position = mesh.geometry.attributes.position!;
        const morphs = mesh.geometry.morphAttributes.position ?? [];
        for (let i = 0; i < rest.length; i += 3) {
          const [x, y, z] = [rest[i]!, rest[i + 1]!, rest[i + 2]!];
          const base = moved(x, y, z);
          position.setXYZ(i / 3, base[0] + headAt.x, base[1] + headAt.y, headAt.z - base[2]);
          // Expressions are stored as moves; carry their end points through the same change.
          moves.forEach((d, k) => {
            if (!d[i] && !d[i + 1] && !d[i + 2]) return;
            const end = moved(x + d[i]!, y + d[i + 1]!, z + d[i + 2]!);
            morphs[k]!.setXYZ(i / 3, end[0] - base[0], end[1] - base[1], base[2] - end[2]);
          });
        }
        position.needsUpdate = true;
        // Expressions live in a texture that three only rebuilds for a fresh geometry.
        if (morphs.length) mesh.geometry.dispose();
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
export function animeCamera(aspect: number, height = 2, middle = height * 0.45): THREE.OrthographicCamera {
  const w = (height * aspect) / 2;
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
