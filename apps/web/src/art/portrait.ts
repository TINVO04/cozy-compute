import * as THREE from 'three';
import type { Anime3D } from './anime3d';

/** Output is always the live stage's aspect ratio and camera. No generative step. */
export const SIZES = { standard: 0, '2K': 2048, '4K': 4096, '8K': 8192 };
export const DETAILS = {
  face: 'Khuôn mặt',
  hair: 'Tóc',
  skin: 'Bề mặt da',
  cloth: 'Chất liệu vải',
  hands: 'Bàn tay & ngón tay',
  body: 'Toàn thân',
  denoise: 'Giảm nhiễu',
  sharp: 'Làm nét',
};
export type Details = Record<keyof typeof DETAILS, boolean>;
export type Size = keyof typeof SIZES;
export type Capture = (size: Size, options: Details) => Promise<Blob>;
export function dimensions(width: number, height: number, size: Size) {
  const ratio = (SIZES[size] || Math.max(width, height)) / Math.max(width, height);
  return [Math.round(width * ratio), Math.round(height * ratio)] as const;
}
export function supports8k() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (memory === undefined || memory >= 8) && window.screen.width >= 1024;
}

/** The part map is rendered once, using the very same skinned meshes, depth and pose. */
const layers = ['body', 'skin', 'face', 'hair', 'cloth'] as const;
function partMap(
  person: Anime3D,
  renderer: THREE.WebGLRenderer,
  stage: THREE.Scene,
  camera: THREE.OrthographicCamera,
  ctx: CanvasRenderingContext2D,
) {
  const previous = new Map<THREE.Mesh, THREE.Mesh['material']>();
  const inks = layers.map(
    (_, i) => new THREE.MeshBasicMaterial({ color: (i + 1) * 0x303030, side: THREE.DoubleSide }),
  );
  try {
    person.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      previous.set(o, o.material);
      o.material = inks[layers.findIndex((k) => k === o.userData.portraitLayer)] ?? inks[0]!;
    });
    renderer.render(stage, camera);
    const { width, height } = renderer.domElement;
    ctx.drawImage(renderer.domElement, 0, 0);
    const map = ctx.getImageData(0, 0, width, height);
    // A hand may be raised, rotated, gloved or hidden. Only refine visible skin/cloth there.
    const hands = person.hands.map((b) => b.getWorldPosition(new THREE.Vector3()).project(camera));
    const radius = (0.16 * height) / (camera.top - camera.bottom);
    return (u: number, v: number) => {
      const value = map.data[(Math.floor(v * height) * width + Math.floor(u * width)) * 4]!;
      const layer = layers[Math.round(value / 48) - 1] ?? 'body';
      if (
        (layer === 'skin' || layer === 'cloth') &&
        hands.some(
          (h) => ((u - (h.x + 1) / 2) * width) ** 2 + ((v - (1 - h.y) / 2) * height) ** 2 < radius ** 2,
        )
      )
        return 'hands' as const;
      return layer;
    };
  } finally {
    previous.forEach((m, o) => {
      o.material = m;
    });
    inks.forEach((m) => m.dispose());
  }
}

/** Edge-limited local contrast: never move an outline, affect transparency or change a flat colour. */
export function refine(
  data: Uint8ClampedArray,
  width: number,
  options: Details,
  part: (x: number, y: number) => keyof Details,
) {
  const source = data.slice(),
    stride = width * 4;
  const global = (options.sharp ? 0.38 : 0) + (options.body ? 0.16 : 0);
  for (let i = stride + 4; i < source.length - stride - 4; i += 4) {
    if (
      source[i + 3] !== 255 ||
      i % stride === 0 ||
      i % stride === stride - 4 ||
      source[i - 1] !== 255 ||
      source[i + 7] !== 255 ||
      source[i + 3 - stride] !== 255 ||
      source[i + 3 + stride] !== 255
    )
      continue;
    const area = part((i % stride) / 4, Math.floor(i / stride));
    const amount = global + (area !== 'body' && options[area] ? (area === 'skin' ? 0.18 : 0.48) : 0);
    for (let c = i; c < i + 3; c++) {
      const center = source[c]!;
      const diff =
        center - (source[c - 4]! + source[c + 4]! + source[c - stride]! + source[c + stride]!) * 0.25;
      const gain = options.denoise && Math.abs(diff) < 6 ? -0.58 : amount;
      data[c] = center + Math.max(-12, Math.min(12, diff * gain));
    }
  }
}

/** Render fixed-size tiles with a one-pixel overlap for the filter. Synchronous until the
 * PNG snapshot so animation, asynchronous outfit changes and user input cannot split a frame. */
export function portrait(
  renderer: THREE.WebGLRenderer,
  stage: THREE.Scene,
  camera: THREE.OrthographicCamera,
  person: Anime3D,
  size: Size,
  options: Details,
): Promise<Blob> {
  const fail = new Error('Thiết bị không xuất được ảnh này. Hãy chọn độ phân giải thấp hơn.');
  if (size === '8K' && !supports8k()) throw fail;
  const live = renderer.domElement;
  const [width, height] = dimensions(live.width, live.height, size);
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const dest = output.getContext('2d', { willReadFrequently: true });
  if (!dest) throw fail;
  const scale = renderer.getPixelRatio(),
    before = renderer.getSize(new THREE.Vector2());
  const tile = 1024,
    side = tile + 2;
  const scratch = document.createElement('canvas');
  scratch.width = scratch.height = side;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw fail;
  const lens = camera.clone();
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(side, side, false);
    const at = partMap(person, renderer, stage, lens, ctx);
    // Ink is specified as a fraction of the viewport, not the complete poster.
    person.outline(((0.8 / before.y) * height) / side);
    for (let y = 0; y < height; y += tile)
      for (let x = 0; x < width; x += tile) {
        lens.setViewOffset(width, height, x - 1, y - 1, side, side);
        renderer.render(stage, lens);
        if (renderer.getContext().isContextLost()) throw fail;
        const w = Math.min(tile, width - x),
          h = Math.min(tile, height - y);
        ctx.clearRect(0, 0, side, side);
        ctx.drawImage(live, 0, 0);
        const pixels = ctx.getImageData(0, 0, w + 2, h + 2);
        refine(pixels.data, w + 2, options, (i, j) => at((x + i - 0.5) / width, (y + j - 0.5) / height));
        dest.putImageData(pixels, x - 1, y - 1, 1, 1, w, h);
      }
  } finally {
    person.outline(0.8 / before.y);
    renderer.setSize(before.x, before.y, false);
    renderer.setPixelRatio(scale);
    renderer.render(stage, camera);
  }
  return new Promise((resolve, reject) =>
    output.toBlob((blob) => {
      output.width = output.height = 0;
      if (blob) resolve(blob);
      else reject(fail);
    }, 'image/png'),
  );
}
