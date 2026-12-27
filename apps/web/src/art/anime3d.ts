/**
 * People made of layers: one bare body per build, a head (face and hair), and any clothes on top.
 * Bodies, heads and sample clothes come from VRoid samples (CC0). Motion comes from Quaternius (CC0)
 * and gait-motion-lab (MIT).
 */
import type { AdornPlace } from './adorn';
import { holdAccessory, type HandPose } from './handheld';
import type { SoulClip } from './soul-poses';
import {
  VRMHumanBoneList,
  VRMLoaderPlugin,
  VRMUtils,
  type VRM,
  type VRMHumanBoneName,
} from '@pixiv/three-vrm';
import {
  PERSON_HAIR,
  PERSON_WEAR,
  SWORD_ACTS,
  SWORD_GUARDS,
  type FaceShape,
  type PersonBuild,
  type PersonHair,
  type PersonTint,
} from '@cozy/game-data';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

type Walking<G extends string> = `${G}_walk` | `${G}_run`;
const GUARD_WALKS = SWORD_GUARDS.flatMap((g) => [`${g}_walk`, `${g}_run`]) as Walking<
  (typeof SWORD_GUARDS)[number]
>[];
export const ANIME_CLIPS = [
  'idle',
  'walk',
  'run',
  'sit',
  'ground',
  'squat',
  'ride',
  'pedal',
  'row',
  'steer',
  'lift',
  'lift_walk',
  'lift_run',
  'talk',
  'cheer',
  'fists',
  'fists_walk',
  'fists_run',
  'jab',
  'cross',
  'hook',
  'smash',
  'fish_ready',
  'fish_cast',
  'fish_hold',
  'fish_nibble',
  'fish_bite',
  'fish_strike',
  'fish_fight',
  'fish_reel',
  'fish_land',
  'fish_miss',
  'water',
  'chop',
  ...SWORD_GUARDS,
  ...GUARD_WALKS,
  // An archer going somewhere with the string held back.
  'gcun_draw',
  ...SWORD_ACTS,
] as const;
export type AnimeClip = (typeof ANIME_CLIPS)[number];
/** Turn of the model for each facing: 0 down, 1 left, 2 right, 3 up. */
export const ANIME_YAW = [0, -Math.PI / 2, Math.PI / 2, Math.PI] as const;

/** Bone turns as whole numbers (1/10000), hips as a share of the hip height. */
export interface MotionClip {
  seconds: number;
  frames: number;
  hips: number[];
  bones: Record<string, number[]>;
  /** Where the left hand is along the shaft in every picture, when it slides. */
  apart?: number[];
  /** How far the weapon is turned about its own length in either hand, so that the edge leads. */
  roll?: number[];
  offRoll?: number[];
  /** How far up the shaft the right hand has gone, in metres. */
  slide?: number[];
}
type Motions = Record<string, MotionClip>;
/** Some clips differ between women and men (`walk@nu`); the rest are shared. */
const HELD_UP: readonly string[] = ['lift', 'fists', ...SWORD_GUARDS];
const ARMS = /Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/;
export function clipFor(motions: Motions, clip: AnimeClip, build: PersonBuild): MotionClip {
  const own = `${clip}@${build}`;
  const [arms, legs] = clip.split('_');
  // Walking with something overhead or the guard up: the legs of one clip under the still arms of the other.
  if (HELD_UP.includes(arms!) && legs && !motions[own]) {
    const under = clipFor(motions, legs as AnimeClip, build);
    const over = Object.entries(clipFor(motions, arms as AnimeClip, build).bones).filter(([b]) =>
      ARMS.test(b),
    );
    motions[own] = {
      ...under,
      bones: { ...under.bones, ...Object.fromEntries(over.map(([b, turns]) => [b, turns.slice(0, 4)])) },
    };
  }
  return motions[own] ?? motions[clip]!;
}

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
    /** Body triangle runs copied into a fitted layer, in mesh order. */
    underlay?: [number, number][];
    /** The box of the face a head layer was made for, measured from the head bone. */
    skull?: [Point, Point];
    spots?: FaceSpots;
  };
}
/** Files are fetched together but read one after another, with room for a frame of the game in between. */
let reading: Promise<unknown> = Promise.resolve();
async function loadLayer(file: string, texture?: number): Promise<Layer> {
  const answer = await fetch(`/anime3d/${file}.vrm`);
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  const data = await answer.arrayBuffer();
  const mine = reading.then(() => readLayer(data, texture));
  reading = mine.then(
    () => new Promise((resolve) => setTimeout(resolve)),
    () => undefined,
  );
  return mine;
}
/** A figure that is all of a piece. */
export const readFigure = async (data: ArrayBuffer, texture?: number): Promise<VRM> =>
  (await readLayer(data, texture)).vrm;
async function readLayer(data: ArrayBuffer, texture?: number): Promise<Layer> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(data, '');
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => void (o.frustumCulled = false));
  // The rim glow was meant for close-ups; at street size it breaks the outline into white specks.
  for (const mesh of meshesOf(vrm))
    for (const m of [mesh.material].flat() as Toon[]) {
      m.matcapFactor?.multiplyScalar(0.25);
      m.parametricRimColorFactor?.multiplyScalar(0.25);
    }
  if (texture) shrinkTextures(vrm, texture);
  return { vrm, notes: (gltf.asset as { extras?: Layer['notes'] }).extras ?? {} };
}

/** Someone 60 pixels tall does not need pictures made for a close-up. */
function shrinkTextures(vrm: VRM, size: number): void {
  const small = new Map<THREE.Texture, THREE.Texture>();
  for (const mesh of meshesOf(vrm))
    for (const m of [mesh.material].flat() as unknown as Record<string, unknown>[])
      for (const key of [
        'map',
        'shadeMultiplyTexture',
        'normalMap',
        'emissiveMap',
        'matcapTexture',
        'rimMultiplyTexture',
        'outlineWidthMultiplyTexture',
        'shadingShiftTexture',
      ]) {
        const was = m[key];
        if (!(was instanceof THREE.Texture)) continue;
        const { width } = was.image as { width: number };
        if (width <= size) continue;
        if (!small.has(was)) small.set(was, repaint(was, null, size));
        m[key] = small.get(was);
      }
  for (const was of small.keys()) {
    was.dispose();
    (was.image as Partial<ImageBitmap>).close?.();
  }
}

/** Keeps the triangles no garment covers, so skin cannot poke through cloth. */
export function uncovered(
  index: ArrayLike<number>,
  hides: readonly (readonly [number, number])[],
  underlay: readonly (readonly [number, number])[] = [[0, index.length / 3]],
): number[] {
  const gone = new Uint8Array(underlay.reduce((size, [start, count]) => Math.max(size, start + count), 0));
  for (const [start, count] of hides) gone.fill(1, start, start + count);
  const kept: number[] = [];
  let i = 0;
  for (const [start, count] of underlay)
    for (let t = start; t < start + count; t++, i += 3)
      if (!gone[t]) kept.push(index[i]!, index[i + 1]!, index[i + 2]!);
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
  isOutline?: boolean;
  outlineWidthMode?: string;
  outlineWidthFactor?: number;
};
const PAINTED: Record<PersonTint, RegExp> = { hair: /HAIR|FaceBrow/, skin: /SKIN/, eyes: /EyeIris/ };
const PAINTS: Record<PersonTint, (d: Uint8ClampedArray, tone: number[]) => void> = {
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

function repaint(
  texture: THREE.Texture,
  change: ((d: Uint8ClampedArray) => void) | null,
  size?: number,
): THREE.Texture {
  const image = texture.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = size ?? image.width;
  canvas.height = size ? Math.max(1, Math.round((size * image.height) / image.width)) : image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: Boolean(change) })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (change) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    change(data.data);
    ctx.putImageData(data, 0, 0);
  }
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
  const share = (i: number) => {
    const high = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
    const much = (high - Math.min(d[i]!, d[i + 1]!, d[i + 2]!)) / (high || 1);
    return step(105, 165, high) * (1 - step(0.55, 0.7, much));
  };
  // The colour most of this skin was painted in becomes the chosen one; lighter and darker spots keep their distance to it.
  const counts = [0, 1, 2].map(() => new Uint32Array(256));
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3]! > 200 && share(i) > 0.95 && d[i]! > d[i + 2]!)
      for (let c = 0; c < 3; c++) counts[c]![d[i + c]!]!++;
  const usual = counts.map((n) => {
    let left = n.reduce((sum, v) => sum + v, 0) / 2;
    const at = left ? n.findIndex((v) => (left -= v) <= 0) : 255;
    return Math.max(1, at);
  });
  for (let i = 0; i < d.length; i += 4) {
    const k = share(i);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c]! * (1 - k + (k * tone[c]!) / usual[c]!);
  }
}

/** Where things are fastened to a person. */
export type Fastening = 'hand' | 'off' | 'back' | 'spine' | 'sling' | AdornPlace;
export interface Anime3D {
  root: THREE.Group;
  hands: readonly THREE.Object3D[];
  /** Height of the eyes above the ground, for a close look at the face. */
  eyeLevel: number;
  /** `fade` in seconds; 0 cuts straight to the clip. */
  play(clip: AnimeClip | SoulClip, fade?: number, hang?: boolean): void;
  /** Seconds one pass of a clip takes as it was acted. */
  length(clip: AnimeClip | SoulClip): number;
  /** Moves time on without blinking, for pictures that must come out the same every time. */
  step(seconds: number): void;
  update(seconds: number): void;
  /** Which way it is about to be seen from, for those who move differently then: 0 down, 1 left, 2 right, 3 up. */
  faces?(dir: number): void;
  /** Gives the person things to carry, each pointing up along +y with its grip at the origin; replaces what they had. */
  carry(
    things: readonly {
      thing: THREE.Object3D;
      where: Fastening;
    }[],
  ): void;
  /** `null` goes back to the artist's own colour. */
  tint(what: PersonTint, hex: string | null): void;
  shapeFace(face: FaceShape): void;
  /**
   * Draws the ink line as this share of the picture's height, whatever the zoom, so it never breaks into dots.
   * As a `cut` it leaves next to nothing where the ink would be, and whoever takes the picture draws the line.
   */
  outline(share: number, cut?: boolean): void;
  dispose(): void;
}

/** The town's people have large heads and short legs; these turn the artist's tall figures into neighbours. */
export const HEAD_SIZE = 1.62;
export const LEG_LENGTH = 0.72;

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

/** Where the brim of a hat lies, in metres above the head bone. */
const HAT_BRIM = 0.125;
/** How much of a hat its hair may fill. */
const UNDER_HAT = 0.94;
/** How far the hair reaches round and above the brim of a hat, measured from the head bone before it is enlarged. */
function hairCrown(
  hair: VRM,
  skull: THREE.Vector3,
): { wide: number; high: number; deep: number; middle: number } {
  const level: THREE.Vector3[] = [];
  const above: number[] = [];
  for (const mesh of meshesOf(hair)) {
    const n = mesh.geometry.attributes.position!.count;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1500))) {
      const v = mesh.localToWorld(mesh.getVertexPosition(i, new THREE.Vector3())).sub(skull);
      v.divideScalar(HEAD_SIZE);
      if (v.y > HAT_BRIM && Math.abs(v.x) < 0.06) above.push(v.y);
      if (v.y > HAT_BRIM - 0.01 && v.y < HAT_BRIM + 0.05) level.push(v);
    }
  }
  // Nearly the farthest: a single stray lock should not blow up the hat.
  const far = (values: number[], otherwise: number) =>
    values.sort((a, b) => a - b)[Math.floor(values.length * 0.96)] ?? otherwise;
  // A tail on one side is not part of the head.
  const wide = Math.min(
    far(
      level.map((v) => v.x),
      0.12,
    ),
    far(
      level.map((v) => -v.x),
      0.12,
    ),
  );
  const middles = level.filter((v) => Math.abs(v.x) < wide * 0.6);
  const front = far(
    middles.map((v) => v.z),
    0.1,
  );
  const back = far(
    middles.map((v) => -v.z),
    0.12,
  );
  return {
    wide: Math.max(0.1, wide),
    high: Math.max(0.07, far(above, 0.22) - HAT_BRIM),
    deep: Math.max(0.1, (front + back) / 2),
    middle: (front - back) / 2,
  };
}

/** The same hair with everything above the brim pulled inside the hat. */
function tuckedHair(hair: readonly { mesh: THREE.Mesh; toHat: THREE.Matrix4 }[]) {
  return hair.map(({ mesh, toHat }) => {
    const loose = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const tucked = loose.clone();
    const back = toHat.clone().invert();
    const v = new THREE.Vector3();
    for (let i = 0; i < tucked.count; i++) {
      v.fromBufferAttribute(loose, i).applyMatrix4(toHat);
      const far = v.length();
      if (v.y <= 0 || far <= UNDER_HAT) continue;
      v.multiplyScalar(UNDER_HAT / far).applyMatrix4(back);
      tucked.setXYZ(i, v.x, v.y, v.z);
    }
    return { mesh, loose, tucked };
  });
}

/** How far down the grip the left hand holds on, in metres; 0 when it is free. */
function handsApart(clip: AnimeClip): number {
  // Going places one hand is enough: what is heavy leans on the shoulder, hangs from a long arm or drags behind. A
  // beginner walks with both on the grip; the spear is run with across the body and the sword of fire by the hip.
  if (/^g.*_run/.test(clip) && !/^g(thu|fla)/.test(clip)) return 0;
  if (/^g(?!tre).*_walk/.test(clip)) return 0;
  // A spear is led by the left hand, further up the shaft than the right one.
  if (/^g?thu/.test(clip)) return -0.38;
  if (/^g?(tre|iro|cry|anc|fla)/.test(clip)) return 0.088;
  if (/^g?riu/.test(clip)) return 0.27;
  return /^fish_(ready|cast|hold|nibble|bite|strike|fight)$/.test(clip) ? 0.17 : 0;
}

/**
 * Closes the left hand on what the right one holds. The clips are made for one pair of arms and shoulders; this bends the
 * elbows until both palms are on the grip, whoever moves. Out of the left arm's reach, the right one brings it closer.
 */
export function bothHands(vrm: Pick<VRM, 'humanoid'>): (apart: number) => void {
  const bone = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name)!;
  const spot = () => new THREE.Vector3();
  const knuckle = bone('rightIndexProximal').position.x;
  const arm = (side: 'left' | 'right') => {
    const [upper, lower, hand] = [bone(`${side}UpperArm`), bone(`${side}LowerArm`), bone(`${side}Hand`)];
    return {
      upper,
      lower,
      hand,
      a: lower.position.length(),
      b: hand.position.length(),
      palm: new THREE.Vector3(knuckle * (side === 'right' ? 0.9 : -0.9), Math.abs(knuckle) * -0.4, 0),
      /** The hand stays turned like this, with its palm this far from the wrist. */
      held: new THREE.Quaternion(),
      reach: spot(),
      shoulder: spot(),
      goal: spot(),
    };
  };
  const [left, right] = [arm('left'), arm('right')];
  const [grip, back, way, side, elbow, was, now] = [spot(), spot(), spot(), spot(), spot(), spot(), spot()];
  const [turn, whole, parent] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  /** Turns a bone in the world by the turn that takes `was` to `now`. */
  const swing = (node: THREE.Object3D) => {
    turn.setFromUnitVectors(was.normalize(), now.normalize());
    node.getWorldQuaternion(whole).premultiply(turn);
    node.quaternion.copy(node.parent!.getWorldQuaternion(parent).invert().multiply(whole));
    node.updateWorldMatrix(false, true);
  };
  const bend = ({ upper, lower, hand, a, b, held, shoulder, goal }: typeof left) => {
    way.subVectors(goal, shoulder);
    const long = Math.min(way.length(), (a + b) * 0.999);
    way.normalize();
    // The elbow keeps to the side it was on.
    lower.getWorldPosition(elbow);
    was.subVectors(elbow, shoulder);
    side.copy(was).addScaledVector(way, -was.dot(way));
    if (side.lengthSq() < 1e-6) side.set(0, -1, 0).addScaledVector(way, way.y);
    side.normalize();
    const along = (a * a - b * b + long * long) / (2 * long);
    now.copy(way).multiplyScalar(along);
    now.addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
    swing(upper);
    lower.getWorldPosition(elbow);
    was.subVectors(hand.getWorldPosition(was), elbow);
    now.copy(shoulder).addScaledVector(way, long).sub(elbow);
    swing(lower);
    hand.quaternion.copy(lower.getWorldQuaternion(parent).invert().multiply(held));
    hand.updateWorldMatrix(false, true);
  };
  return (apart) => {
    right.hand.updateWorldMatrix(true, false);
    left.upper.updateWorldMatrix(true, true);
    grip.copy(right.palm);
    right.hand.localToWorld(grip);
    right.hand.getWorldQuaternion(right.held);
    back.set(0, 0, 1).transformDirection(right.hand.matrixWorld);
    // Both hands lie square on the grip.
    was.set(0, 0, 1).transformDirection(left.hand.matrixWorld);
    left.hand.getWorldQuaternion(left.held).premultiply(turn.setFromUnitVectors(was, back));
    for (const it of [left, right]) {
      it.reach.copy(it.palm).applyQuaternion(it.held);
      it.upper.getWorldPosition(it.shoulder);
    }
    for (let i = 0; i < 6; i++)
      for (const it of [right, left]) {
        it.goal.copy(grip).sub(it.reach);
        if (it === left) it.goal.addScaledVector(back, apart);
        way.subVectors(it.goal, it.shoulder);
        const over = way.length() - (it.a + it.b) * 0.985;
        if (over > 0) grip.addScaledVector(way.normalize(), -over);
      }
    right.goal.copy(grip).sub(right.reach);
    left.goal.copy(grip).sub(left.reach).addScaledVector(back, apart);
    bend(right);
    bend(left);
  };
}

export interface AnimePerson {
  build: PersonBuild;
  hair: PersonHair;
  wear?: readonly string[];
  /** Largest texture side, for people who are only ever seen small. */
  texture?: number;
}
/** Draws the ink line of a figure; see `outline` of {@link Anime3D}. */
export function inkFigure(layers: readonly VRM[], share: number, cut = false): void {
  for (const vrm of layers)
    for (const mesh of meshesOf(vrm))
      for (const m of [mesh.material].flat() as Toon[]) {
        if (!m.isOutline || !m.outlineWidthFactor) continue;
        // Hair is a hundred locks, and a line round each of them is a tangle. Set back behind all the others,
        // only the line round the whole head is left.
        if (/HAIR/.test(m.name)) {
          m.visible = !cut;
          m.polygonOffset = true;
          m.polygonOffsetUnits = 120_000;
        }
        if (cut) {
          m.blending = THREE.CustomBlending;
          m.blendSrc = m.blendDst = m.blendDstAlpha = THREE.ZeroFactor;
          m.blendSrcAlpha = THREE.ConstantAlphaFactor;
          m.blendAlpha = CUT_TRACE;
        }
        m.outlineWidthMode = 'screenCoordinates';
        // The material multiplies by the distance to the camera and half the picture's height.
        m.outlineWidthFactor = (share * 2) / CAMERA_AWAY;
      }
}

/** A person: one body and face per build, a hairstyle, and the listed clothes. */
export async function loadAnime3D({
  build,
  hair: hairId,
  wear = [],
  texture,
}: AnimePerson): Promise<Anime3D> {
  const [clips, { vrm: body }, faceLayer, hairLayer, ...clothes] = await Promise.all([
    loadMotions(),
    loadLayer(`than-${build}`, texture),
    loadLayer(`mat-${build}`, texture),
    loadLayer(`toc-${hairId}`, texture),
    ...wear.map((id) => loadLayer(`do-${id}@${build}`, texture)),
  ]);
  const head = faceLayer.vrm;
  const hair = hairLayer.vrm;
  const root = new THREE.Group();
  const stage = new THREE.Group();
  root.add(stage);
  // Bodies stand as if in shoes; without any, the soles come down to the ground.
  const shod = PERSON_WEAR.some(
    (w) => w.id !== 'xang-dan' && wear.includes(w.id) && w.slots.includes('giay'),
  );
  stage.position.y = shod ? 0 : -BARE_SOLE[build];
  stage.add(body.scene, head.scene, hair.scene, ...clothes.map((c) => c.vrm.scene));
  const clipLayer = (layer: VRM, hides: [number, number][], underlay?: [number, number][]) => {
    if (!hides.length) return;
    for (const mesh of meshesOf(layer)) {
      const kept = uncovered(mesh.geometry.index!.array, hides, underlay);
      mesh.geometry.setIndex(kept);
      // The outline is drawn as a second group over the same triangles.
      for (const g of mesh.geometry.groups) g.count = kept.length;
    }
  };
  clipLayer(
    body,
    clothes.flatMap((c) => c.notes.hides ?? []),
  );
  // A shoe hides the same portion of a sock as of a foot, regardless of equip order.
  for (const { vrm, notes } of clothes) {
    if (notes.underlay)
      clipLayer(
        vrm,
        clothes.flatMap((c) => (c.notes.underlay ? [] : (c.notes.hides ?? []))),
        notes.underlay,
      );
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
  // Cloth is carried along by the hips: a leap or a lunge swings it only as far as the body turns, and never throws it up.
  const midst = new THREE.Object3D();
  root.add(midst);
  for (const { vrm } of clothes)
    for (const joint of vrm.springBoneManager?.joints ?? []) joint.center = midst;

  const layers = [body, head, hair, ...clothes.map((c) => c.vrm)];
  for (const [i, layer] of layers.entries())
    for (const mesh of meshesOf(layer)) mesh.userData.portraitLayer = ['skin', 'face', 'hair'][i] ?? 'cloth';
  const originals = new Map<Toon, Original>();
  const painted: THREE.Texture[] = [];
  const materials = (what: PersonTint) => {
    const found = new Set<Toon>();
    for (const vrm of layers)
      for (const mesh of meshesOf(vrm))
        for (const m of [mesh.material].flat() as Toon[]) if (PAINTED[what].test(m.name)) found.add(m);
    return found;
  };

  const browHex = PERSON_HAIR.find((h) => h.id === hairId)!.brow;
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

  const legs = [body, ...clothes.map((c) => c.vrm)].flatMap((vrm) =>
    (['leftUpperLeg', 'rightUpperLeg'] as const).flatMap((b) => vrm.humanoid.getRawBoneNode(b) ?? []),
  );
  for (const leg of legs) leg.scale.setScalar(LEG_LENGTH);
  bodyHead.scale.setScalar(HEAD_SIZE);
  const floor = stage.position.y;
  const joint = new THREE.Vector3();
  const holdOn = bothHands(body);
  let hold: ReturnType<typeof holdAccessory> | undefined;
  let apart = 0;
  let playing: MotionClip | undefined;
  const advance = (seconds: number) => {
    mixer.update(seconds);
    const now = (track?: readonly number[]) => {
      if (!track || !current) return null;
      const at = (current.time / current.getClip().duration) * (track.length - 1);
      const i = Math.min(Math.floor(at), track.length - 2);
      return track[i]! + (track[i + 1]! - track[i]!) * (at - i);
    };
    apart = now(playing?.apart) ?? apart;
    grips.hand.rotation.y = now(playing?.roll) ?? 0;
    grips.off.rotation.y = now(playing?.offRoll) ?? 0;
    grips.hand.position.z = now(playing?.slide) ?? 0;
    if (apart) holdOn(apart);
    body.update(seconds);
    hold?.(current?.getClip().name ?? 'idle');
    // Shorter legs carry the body lower, in every pose by as much as the hips are off the ground.
    stage.position.y = floor;
    stage.updateMatrixWorld(true);
    legs[0]!.getWorldPosition(joint);
    stage.position.y = floor - (1 - LEG_LENGTH) * (joint.y - root.position.y);
    for (const [from, to] of pairs) {
      to.quaternion.copy(from.quaternion);
      to.position.copy(from.position);
    }
    for (const drape of drapes) drape();
    body.humanoid.getRawBoneNode('hips')!.getWorldPosition(midst.position);
    root.worldToLocal(midst.position);
    midst.updateMatrixWorld(true);
    followNeck();
    head.update(seconds);
    hair.update(seconds);
    for (const { vrm } of clothes) vrm.update(seconds);
  };
  // Older files look along -z with the right hand at +x, so the thumb of a flat hand points along -z.
  const grips = {
    wrist: new THREE.Group(),
    palm: new THREE.Group(),
    hand: new THREE.Group(),
    off: new THREE.Group(),
    back: new THREE.Group(),
    spine: new THREE.Group(),
    sling: new THREE.Group(),
    hat: new THREE.Group(),
    hair: new THREE.Group(),
    face: new THREE.Group(),
    neck: new THREE.Group(),
    behind: new THREE.Group(),
    waist: new THREE.Group(),
  };
  grips.hand.rotation.x = -Math.PI / 2;
  const knuckle = body.humanoid.getNormalizedBoneNode('rightIndexProximal')!.position.x;
  // Just under the knuckles, where the fingers of `tools/anime3d` close.
  grips.hand.position.set(knuckle * 0.9, Math.abs(knuckle) * -0.4, 0);
  body.humanoid.getRawBoneNode('rightHand')!.add(grips.hand);
  // The left hand is its mirror image.
  grips.off.rotation.x = -Math.PI / 2;
  grips.off.position.set(knuckle * -0.9, Math.abs(knuckle) * -0.4, 0);
  // Keep wardrobe props independent of the off-hand weapon's animated roll.
  body.humanoid.getRawBoneNode('leftHand')!.add(grips.off, grips.palm);
  body.humanoid.getRawBoneNode('rightHand')!.add(grips.wrist);
  // Slung across the back, grip over the right shoulder.
  grips.back.rotation.z = Math.PI - 0.62;
  grips.back.position.set(0.16, 0.24, 0.125);
  // The other way round: butt by the right hip, tip over the left shoulder.
  grips.sling.rotation.z = 0.5;
  grips.sling.position.set(0.19, -0.3, 0.155);
  (body.humanoid.getRawBoneNode('upperChest') ?? body.humanoid.getRawBoneNode('chest')!).add(
    grips.back,
    grips.spine,
    grips.sling,
  );
  // Behind the shoulder blades, upright: long and paired weapons find their own way across it.
  grips.spine.position.set(0, 0, 0.13);

  /** How far behind the chest each of them hangs when nothing is worn on the back. */
  const slung = new Map([grips.back, grips.spine, grips.sling].map((grip) => [grip, grip.position.z]));

  // Hair that goes into a hat is drawn in to where the hat has room for it, worked out the first time it is needed.
  let locks: { mesh: THREE.Mesh; loose: THREE.BufferAttribute; tucked: THREE.BufferAttribute }[] | null =
    null;
  let strands: { mesh: THREE.Mesh; toHat: THREE.Matrix4 }[] = [];
  let isTucked = false;
  const tuck = (into: boolean) => {
    if (into === isTucked) return;
    isTucked = into;
    locks ??= tuckedHair(strands);
    for (const { mesh, loose, tucked } of locks)
      mesh.geometry.setAttribute('position', into ? tucked : loose);
  };

  let clock = 0;
  let nextBlink = 2;
  advance(0);
  root.updateMatrixWorld(true);
  const skull = bodyHead.getWorldPosition(new THREE.Vector3());
  const eyeLevel = skull.y + spots.eye[1] * HEAD_SIZE;
  // Both look ahead, whichever way the head bone of an older file is turned.
  const ahead = new THREE.Group();
  ahead.quaternion.copy(bodyHead.getWorldQuaternion(new THREE.Quaternion())).invert();
  bodyHead.add(ahead.add(grips.hat, grips.hair, grips.face));
  // What hangs on the body looks ahead as well, from the foot of the neck, the shoulder blades and the hips.
  const bone = (name: VRMHumanBoneName) => body.humanoid.getRawBoneNode(name);
  const trunk = bone('upperChest') ?? bone('chest')!;
  for (const [grip, on] of [
    [grips.neck, trunk],
    [grips.behind, trunk],
    [grips.waist, bone('hips')!],
  ] as const) {
    grip.quaternion.copy(on.getWorldQuaternion(new THREE.Quaternion())).invert();
    on.add(grip);
  }
  const foot = trunk.worldToLocal(bone('neck')!.getWorldPosition(new THREE.Vector3()));
  grips.neck.position.copy(foot);
  grips.behind.position.copy(foot).y -= 0.09;
  grips.face.position.set(0, spots.eye[1], spots.eye[2]);
  const crown = hairCrown(hair, skull);
  grips.hat.position.set(0, HAT_BRIM, crown.middle);
  grips.hat.scale.set(crown.wide, crown.high, crown.deep);
  grips.hair.position.copy(grips.hat.position);
  grips.hair.scale.copy(grips.hat.scale);
  bodyHead.updateMatrixWorld(true);
  // Where every lock is before anything moves, in the hat's own measure.
  strands = meshesOf(hair).map((mesh) => ({
    mesh,
    toHat: grips.hat.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
  }));
  return {
    root,
    hands: [grips.hand, grips.off],
    eyeLevel,
    play(clip, fade = clip === 'sit' || current === actions.get('sit') ? 0.55 : 0.2, hang = true) {
      // What only a soul can do is none of a person's clips.
      const name = clip as AnimeClip;
      let next = actions.get(name);
      if (!next) {
        next = mixer.clipAction(buildClip(body, name, clipFor(clips, name, build)));
        actions.set(name, next);
      }
      if (next === current) return;
      next.reset().play();
      if (current && fade) next.crossFadeFrom(current, fade, false);
      else current?.stop();
      const first = !current;
      current = next;
      apart = handsApart(name);
      playing = clipFor(clips, name, build);
      // Coming out of the T-pose flings hair and skirt about; let them hang before anyone looks.
      if (first && hang) for (let i = 0; i < HANG_STEPS; i++) advance(i ? 1 / 60 : 0);
    },
    length: (name) => clipFor(clips, name as AnimeClip, build).seconds,
    step: advance,
    carry(things) {
      for (const grip of Object.values(grips)) grip.clear();
      // Leave both hands free for actions requiring a weapon, oar or fishing pole.
      hold = undefined;
      const busy = things.some(
        ({ where, thing }) => where === 'hand' || (where === 'off' && !thing.userData.handheld),
      );
      for (const { thing, where } of things) {
        const style = thing.userData.handheld as HandPose | undefined;
        if (style) {
          if (busy || hold) continue;
          hold = holdAccessory(body, build, root, thing, style);
          grips.palm.add(thing);
        } else grips[where].add(thing);
      }
      const covered = things.some(({ thing }) => thing.userData.covers);
      tuck(covered);
      // Under a hat a hair clip is worn below the brim.
      grips.hair.position.y = grips.hat.position.y - (covered ? 0.62 * crown.high : 0);
      const deep = Math.max(0, ...things.map(({ thing }) => Number(thing.userData.deep) || 0));
      for (const grip of [grips.back, grips.spine, grips.sling]) grip.position.z = slung.get(grip)! + deep;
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
    outline: (share, cut) => inkFigure(layers, share, cut),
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
    dispose() {
      mixer.stopAllAction();
      for (const t of painted) t.dispose();
      for (const vrm of layers) VRMUtils.deepDispose(vrm.scene);
    },
  };
}

const CAMERA_AWAY = 10;
/** Sixtieths of a second hair and skirt take to hang still after the T-pose. */
export const HANG_STEPS = 90;
/** The little opacity a cut leaves behind, to tell it from the air beside the figure. */
export const CUT_TRACE = 0.06;
/** The camera every sprite of the game is seen through: straight on, very slightly from above. Heights in metres. */
export function animeCamera(aspect: number, height = 2, middle = height * 0.45): THREE.OrthographicCamera {
  const w = (height * aspect) / 2;
  const cam = new THREE.OrthographicCamera(-w, w, height / 2, -height / 2, 0.1, 50);
  cam.position.set(0, middle + Math.sin(0.12) * CAMERA_AWAY, Math.cos(0.12) * CAMERA_AWAY);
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
