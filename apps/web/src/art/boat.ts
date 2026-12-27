import { normalizeBoatId } from '@cozy/game-data';
import type Phaser from 'phaser';
import BOATS from './boats.json';

/**
 * The boats, drawn from 3D models by `tools/props/boats.mjs`. A sheet holds the four facings side by side; under
 * each is the part of it that lies in front of the passenger, to be laid over their legs.
 */
export type BoatModel = keyof typeof BOATS;
/** Dots per world pixel in the sheets, as for people. */
const DOTS = 2;
const FALLBACK: BoatModel = 'boat_coracle';

export const boatModel = (boatId?: string | null): BoatModel => {
  const id = normalizeBoatId(boatId);
  return id && Object.hasOwn(BOATS, id) ? (id as BoatModel) : FALLBACK;
};
const facing = (dir: number) => (dir >= 0 && dir <= 3 ? Math.floor(dir) : 0);

/** Size of one picture in world pixels, and how to hang it so the passenger's feet are at the origin. */
export function boatFrame(boatId: string) {
  const { frame, feet } = BOATS[boatModel(boatId)];
  const [w, h] = frame as [number, number];
  return { w, h, originX: 0.5 + feet[0]! / w, originY: 0.5 + feet[1]! / h, scale: 1 / DOTS };
}

/** Lanterns and headlights, from the passenger's feet, in world pixels. */
export function boatLamps(boatId: string, dir: number): { x: number; y: number }[] {
  const { lamps, feet } = BOATS[boatModel(boatId)];
  const own = (lamps as number[][][])[facing(dir)] ?? [];
  return own.map(([x, y]) => ({ x: x! - feet[0]!, y: y! - feet[1]! }));
}

/** Paddled boats are rowed; the others have a wheel. */
export const isPaddled = (boatId?: string | null): boolean =>
  ['boat_coracle', 'boat_sampan', 'boat_noel', 'boat_old_kayak', 'boat_old_wood'].includes(boatModel(boatId));

/** Which paddle goes with a boat; a kayak has one with a blade at both ends. */
export const paddleOf = (boatId?: string | null): string =>
  boatModel(boatId) === 'boat_old_kayak' ? 'twin' : '';

/** Seats are this much higher or lower than the floor the pictures were lined up on, in world pixels. */
const SEAT_Y: Record<BoatModel, number> = {
  boat_coracle: 3,
  boat_sampan: 3,
  boat_noel: 3,
  boat_cutter: 2,
  boat_trawler: 2,
  boat_manta: 2,
  boat_luna: 2,
  boat_old_kayak: 5,
  boat_old_wood: 3,
  boat_old_speed: 2,
  boat_old_steam: 2,
};
/** From behind, the seat is seen lower than from the front, since boats are looked down upon and people are not. */
export const boatSeatY = (boatId: string, dir = 0): number => SEAT_Y[boatModel(boatId)] + (dir === 3 ? 4 : 0);

export function preloadBoatTextures(scene: Phaser.Scene) {
  for (const id of Object.keys(BOATS)) {
    const key = `boat-sheet:${id}`;
    if (!scene.textures.exists(key)) scene.load.image(key, `/boats/hulls/${id}.png`);
  }
}

/** One picture of a boat; `front` is the part that hides the passenger's legs. */
export function ensureBoatTexture(scene: Phaser.Scene, boatId: string, dir: number, front = false): string {
  const id = boatModel(boatId);
  const at = facing(dir);
  const key = `boat-tex:${id}:${at}:${front ? 'front' : 'all'}`;
  if (scene.textures.exists(key)) return key;
  const sheetKey = `boat-sheet:${id}`;
  if (!scene.textures.exists(sheetKey))
    throw new Error(`Boat art sheet ${sheetKey} was not loaded; call preloadBoatTextures in the scene.`);
  const [w, h] = BOATS[id].frame.map((v) => v * DOTS) as [number, number];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create a canvas for boat art.');
  const source = scene.textures.get(sheetKey).getSourceImage() as CanvasImageSource;
  context.drawImage(source, at * w, front ? h : 0, w, h, 0, 0, w, h);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/** The boat's card picture, taken from the same model. */
export function boatIcon(boatId: string): string {
  return `/boats/icons/${boatModel(boatId)}.png`;
}
