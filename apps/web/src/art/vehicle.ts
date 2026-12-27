import { vehicleById } from '@cozy/game-data';
import { rideOf, ridePicture } from './rides';
import pixels from './vehicle-pixels.json';

export { ensureVehicleTexture } from './vehicle-loader';

type PixelPack = { palette: string[]; frames: string[]; front?: PixelPack };
const packs: Readonly<Record<string, PixelPack>> = pixels;
const decoded = new Map<string, Uint8Array>();

/** Generated from the same artwork as the PNGs; requires no network or image decode. */
export function vehicleCanvas(id: string, dir = 2, frame = 0, density = 1, front = false): HTMLCanvasElement {
  if (rideOf(id)) return ridePicture(id, dir, frame, front);
  const canvas = document.createElement('canvas');
  canvas.width = 48 * density;
  canvas.height = 40 * density;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  const path = vehicleById(id)?.assetPath ?? id;
  const base = Object.hasOwn(packs, path) ? packs[path] : undefined;
  const pack = front ? base?.front : base;
  if (!pack) return canvas;
  const wrap = (value: number) => (Number.isFinite(value) ? ((Math.trunc(value) % 4) + 4) % 4 : 0);
  const index = wrap(dir) * 4 + wrap(frame);
  const key = `${path}:${index}` + (front ? ':front' : '');
  let runs = decoded.get(key);
  if (!runs) {
    runs = Uint8Array.from(atob(pack.frames[index]!), (character) => character.charCodeAt(0));
    decoded.set(key, runs);
  }
  // Frames are authored in their final orientation. No canvas transform is applied,
  // so a subsequent async PNG upgrade cannot inherit a reflection.
  let position = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const length = runs[i]!;
    const color = runs[i + 1]!;
    if (color !== 0) {
      ctx.fillStyle = pack.palette[color]!;
      ctx.fillRect((position % 48) * density, Math.floor(position / 48) * density, length * density, density);
    }
    position += length;
  }
  return canvas;
}
