/** Anime characters drawn by artists (VRoid samples, CC0), moved by Quaternius motion clips (CC0). */
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const ANIME_AVATARS = [
  { id: 'vita', name: 'Vita', build: 'nu' },
  { id: 'victoria', name: 'Victoria', build: 'nu' },
  { id: 'shino', name: 'Shino', build: 'nu' },
  { id: 'shibu', name: 'Shibu', build: 'nu' },
  { id: 'vivi', name: 'Vivi', build: 'nu' },
  { id: 'fumiriya', name: 'Fumiriya', build: 'nam' },
  { id: 'haru', name: 'Haru', build: 'nam' },
] as const;
export type AnimeId = (typeof ANIME_AVATARS)[number]['id'];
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
type Motions = Record<AnimeClip, MotionClip>;

const fileOf = (id: AnimeId) => `/anime3d/${id}.vrm`;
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

/** The clips were acted by a broad-shouldered dummy with clenched fists; this softens the calm ones. */
const CALM: Partial<Record<AnimeClip, { legs: number; arms: number; fingers: number }>> = {
  idle: { legs: 0.17, arms: 0.1, fingers: 0.35 },
  talk: { legs: 0.17, arms: 0, fingers: 0.6 },
  walk: { legs: 0, arms: 0.06, fingers: 0.35 },
  sit: { legs: 0.06, arms: 0, fingers: 0.4 },
  cheer: { legs: 0.08, arms: 0, fingers: 0.5 },
};
const FINGER = /Thumb|Index|Middle|Ring|Little/;
/** Adjusts one bone's turns in place; `x y z w` per frame. */
export function soften(bone: string, turns: number[], clip: AnimeClip): number[] {
  const calm = CALM[clip];
  if (!calm) return turns;
  const side = bone.startsWith('left') ? 1 : -1;
  const lean = bone.endsWith('UpperLeg')
    ? -side * calm.legs
    : bone.endsWith('Foot')
      ? side * calm.legs
      : bone.endsWith('UpperArm')
        ? -side * calm.arms
        : 0;
  if (!lean && !FINGER.test(bone)) return turns;
  const q = new THREE.Quaternion();
  const extra = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean);
  const rest = new THREE.Quaternion();
  const out: number[] = [];
  for (let i = 0; i < turns.length; i += 4) {
    q.fromArray(turns, i).normalize();
    if (lean) q.premultiply(extra);
    else q.slerpQuaternions(rest, q.clone(), calm.fingers);
    out.push(q.x, q.y, q.z, q.w);
  }
  return out;
}

function buildClip(vrm: VRM, name: AnimeClip, m: MotionClip): THREE.AnimationClip {
  const old = vrm.meta.metaVersion === '0';
  const times = Array.from({ length: m.frames }, (_, i) => (m.seconds * i) / (m.frames - 1));
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [bone, raw] of Object.entries(m.bones)) {
    const node = vrm.humanoid.getNormalizedBoneNode(bone as VRMHumanBoneName);
    if (!node) continue;
    const turns = soften(
      bone,
      raw.map((v) => v / 1e4),
      name,
    );
    tracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${node.name}.quaternion`,
        times,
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

async function loadVrm(id: AnimeId): Promise<VRM> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(fileOf(id));
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => void (o.frustumCulled = false));
  // The rim glow was meant for close-ups; at street size it breaks the outline into white specks.
  for (const mesh of meshesOf(vrm))
    for (const m of [mesh.material].flat() as Toon[]) {
      m.matcapFactor?.multiplyScalar(0.25);
      m.parametricRimColorFactor?.multiplyScalar(0.25);
    }
  return vrm;
}

type Part = 'head' | 'body';
/** Face and hair belong to the character; the rest, clothes included, to the outfit. */
function partOf(mesh: THREE.Mesh): Part {
  const names = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.name).join(' ');
  if (/HAIR|_EYE\b|FACE\b/.test(names) || /_Face_/.test(names)) return 'head';
  return 'body';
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

/** A character wearing an outfit; pass another character's id as `outfit` to swap clothes. */
export async function loadAnime3D(id: AnimeId, outfit: AnimeId = id): Promise<Anime3D> {
  const [clips, body, own] = await Promise.all([
    loadMotions(),
    loadVrm(outfit),
    outfit === id ? null : loadVrm(id),
  ]);
  const head = own ?? body;
  const root = new THREE.Group();
  root.add(body.scene);
  if (own) {
    root.add(own.scene);
    for (const m of meshesOf(body)) m.visible = partOf(m) === 'body';
    for (const m of meshesOf(own)) m.visible = partOf(m) === 'head';
    own.scene.matrixAutoUpdate = false;
  }
  const mixer = new THREE.AnimationMixer(body.scene);
  const actions = new Map<AnimeClip, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  const bodyHead = body.humanoid.getRawBoneNode('head')!;
  const ownHead = own?.humanoid.getRawBoneNode('head') ?? null;
  const toHead = new THREE.Matrix4();
  if (own && ownHead) {
    own.scene.updateMatrix();
    own.scene.updateMatrixWorld(true);
    toHead.copy(own.scene.matrixWorld).invert().multiply(ownHead.matrixWorld).invert();
  }
  /** Carries the character's head along on the neck of the body that wears the outfit. */
  const followNeck = () => {
    if (!own) return;
    root.updateMatrixWorld(true);
    own.scene.matrix.copy(root.matrixWorld).invert().multiply(bodyHead.matrixWorld).multiply(toHead);
    own.scene.updateMatrixWorld(true);
  };

  const originals = new Map<Toon, Original>();
  const painted: THREE.Texture[] = [];
  const materials = (what: AnimeTint) => {
    const found = new Set<Toon>();
    for (const vrm of new Set([body, head]))
      for (const mesh of meshesOf(vrm))
        for (const m of [mesh.material].flat() as Toon[])
          if (what === 'hair' ? /HAIR/.test(m.name) : /SKIN/.test(m.name)) found.add(m);
    return found;
  };

  const advance = (seconds: number) => {
    mixer.update(seconds);
    body.update(seconds);
    followNeck();
    own?.update(seconds);
  };
  let clock = 0;
  let nextBlink = 2;
  return {
    root,
    play(name) {
      let next = actions.get(name);
      if (!next) {
        next = mixer.clipAction(buildClip(body, name, clips[name]));
        actions.set(name, next);
      }
      if (next === current) return;
      next.reset().play();
      if (current) next.crossFadeFrom(current, 0.2, false);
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
      for (const vrm of new Set([body, head])) VRMUtils.deepDispose(vrm.scene);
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
