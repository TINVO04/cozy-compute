import { vehicleById } from '@cozy/game-data';
import type Phaser from 'phaser';
import RIDES from './rides.json';

/**
 * Vehicles drawn from 3D models by `tools/props/rides.mjs`, finer than the older pictures of 48 by 40 dots. A sheet has the
 * four moments of a step side by side and the four facings below each other; under those of an open vehicle comes what
 * lies in front of its rider.
 */
type Spot = readonly [x: number, y: number];
export interface Ride {
  /** Size of one picture in world pixels, and the row of the ground from its middle. */
  frame: number[];
  ground: number;
  /** Lamps per facing, from the ground point. */
  head: number[][][];
  tail: number[][][];
  /** Where the rider's sprite goes, per facing; closed vehicles have none. */
  seat?: number[][];
}
/** Dots per world pixel. */
export const RIDE_DOTS = 2;
const rides: Readonly<Record<string, Ride>> = RIDES;

export function rideOf(id: string | null | undefined): Ride | null {
  const known = vehicleById(id)?.id;
  return known && Object.hasOwn(rides, known) ? rides[known]! : null;
}
const wrap = (v: number) => (Number.isFinite(v) ? ((Math.trunc(v) % 4) + 4) % 4 : 0);

const sheets = new Map<string, Promise<HTMLImageElement>>();
export const rideSheet = (id: string): Promise<HTMLImageElement> => {
  let sheet = sheets.get(id);
  if (!sheet) {
    sheet = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        // The next one to ask tries again.
        sheets.delete(id);
        reject(new Error(`no picture of ${id}`));
      };
      image.src = `/vehicles/${vehicleById(id)!.assetPath}/spritesheet.png`;
    });
    sheets.set(id, sheet);
  }
  return sheet;
};

/** One picture on a canvas, which fills as soon as the sheet has come; `done` says when. */
export function ridePicture(
  id: string,
  dir: number,
  frame = 0,
  front = false,
  done?: () => void,
): HTMLCanvasElement {
  const { frame: size } = rideOf(id)!;
  const canvas = document.createElement('canvas');
  const [w, h] = [size[0]! * RIDE_DOTS, size[1]! * RIDE_DOTS];
  canvas.width = w;
  canvas.height = h;
  const paint = (left: number): Promise<void> =>
    rideSheet(id)
      .then(
        (image) => {
          canvas
            .getContext('2d')
            ?.drawImage(image, wrap(frame) * w, (wrap(dir) + (front ? 4 : 0)) * h, w, h, 0, 0, w, h);
          done?.();
        },
        // A dropped connection must not leave somebody riding on nothing.
        () => {
          if (left) setTimeout(() => void paint(left - 1), 6000 / left);
        },
      )
      .catch(() => undefined);
  void paint(4);
  return canvas;
}

export function ensureRideTexture(
  scene: Phaser.Scene,
  id: string,
  dir: number,
  frame = 0,
  front = false,
): string {
  const key = `ride:${id}:${wrap(dir)}:${wrap(frame)}:${front ? 'front' : 'all'}`;
  if (scene.textures.exists(key)) return key;
  const canvas = ridePicture(id, dir, frame, front, () => {
    if (scene.textures?.exists(key)) (scene.textures.get(key) as Phaser.Textures.CanvasTexture).refresh?.();
  });
  scene.textures.addCanvas(key, canvas);
  return key;
}

const spots = (list: number[][] | undefined): Spot[] => (list ?? []).map(([x, y]) => [x!, y!]);
export const rideLamps = (ride: Ride, dir: number) => ({
  head: spots(ride.head[dir]),
  tail: spots(ride.tail[dir]),
});
