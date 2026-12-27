import Phaser from 'phaser';
import { vehicleById, type VehicleKind } from '@cozy/game-data';
import { useUi } from '../lib/store';
import { ROAD_SCALE } from '../art/rider';
import { rideLamps, rideOf } from '../art/rides';
import { ensureGlow, GLOW_RADIUS, OVER_NIGHT } from './glow';
import { calculateBienHoaLighting } from './weather-engine';

type Spot = readonly [x: number, y: number];
interface Lamps {
  /** Lamps seen from this side, from the driver's ground point. */
  head: readonly Spot[];
  tail: readonly Spot[];
  /** Where the light starts to fall on the road, and which way it goes. */
  beam: Spot;
}

/**
 * Lamps sit where the pictures have them, so from the front only headlights show and from behind only the tail light.
 * One entry per facing: down, left, right, up.
 */
const CAR: readonly Lamps[] = [
  {
    head: [
      [-11, -9],
      [11, -9],
    ],
    tail: [],
    beam: [0, -2],
  },
  { head: [[-19, -11]], tail: [[19, -11]], beam: [-20, -8] },
  { head: [[19, -11]], tail: [[-19, -11]], beam: [20, -8] },
  {
    head: [],
    tail: [
      [-11, -9],
      [11, -9],
    ],
    beam: [0, -38],
  },
];
const BIKE: readonly Lamps[] = [
  { head: [[0, -11]], tail: [], beam: [0, -4] },
  { head: [[-16, -21]], tail: [[14, -18]], beam: [-20, -12] },
  { head: [[16, -21]], tail: [[-14, -18]], beam: [20, -12] },
  { head: [], tail: [[0, -12]], beam: [0, -44] },
];
export const lampsOf = (kind: VehicleKind, dir: number): Lamps =>
  (kind === 'car' ? CAR : BIKE)[dir >= 0 && dir <= 3 ? dir : 0]!;

const BEAM = 'vehicle:headlight-beam-soft';
/** Light on the road: widest and faintest far away, with no hard edge anywhere. */
function ensureBeam(scene: Phaser.Scene): string {
  if (scene.textures.exists(BEAM)) return BEAM;
  const [w, h] = [128, 96];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const spread = 5 + 34 * u;
      const across = (y - h / 2 + 0.5) / spread;
      const strength = Math.min(1, u * 9) * (1 - u) ** 1.5 * Math.exp(-across * across * 1.9);
      image.data.set([255, 238, 190, Math.round(210 * strength)], (y * w + x) * 4);
    }
  g.putImageData(image, 0, 0);
  scene.textures.addCanvas(BEAM, canvas);
  return BEAM;
}

export class VehicleLights {
  private readonly beam: Phaser.GameObjects.Image;
  private readonly bulbs: Phaser.GameObjects.Image[];
  private shown = '';

  constructor(scene: Phaser.Scene) {
    this.beam = scene.add
      .image(0, 0, ensureBeam(scene))
      .setOrigin(0, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(OVER_NIGHT)
      .setVisible(false);
    const glow = ensureGlow(scene);
    // The finer vehicles show up to two lamps at either end.
    this.bulbs = [0, 1, 2, 3].map(() =>
      scene.add
        .image(0, 0, glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(OVER_NIGHT + 1)
        .setVisible(false),
    );
  }

  hide() {
    if (!this.shown) return;
    this.shown = '';
    this.beam.setVisible(false);
    for (const bulb of this.bulbs) bulb.setVisible(false);
  }

  update(id: string, x: number, y: number, dir: number, precomputedBrightness?: number) {
    const vehicle = id ? vehicleById(id) : undefined;
    let brightness = precomputedBrightness;
    if (brightness === undefined) {
      const weather = useUi.getState().weather;
      brightness = calculateBienHoaLighting(weather.solarHour, weather).lampBrightness;
    }
    if (!vehicle || brightness <= 0.05) return this.hide();
    const now = `${id}:${Math.round(x)}:${Math.round(y)}:${dir}:${Math.round(brightness * 25)}`;
    if (now === this.shown) return;
    this.shown = now;

    const ride = rideOf(id);
    const onRoad = ([dx, dy]: Spot): Spot => [dx * ROAD_SCALE, dy * ROAD_SCALE];
    const lamps = lampsOf(vehicle.kind, dir);
    const { head, tail } = ride
      ? rideLamps(ride, dir)
      : { head: lamps.head.map(onRoad), tail: lamps.tail.map(onRoad) };
    // Where the lamps really are, for those whose picture says so.
    const beam =
      ride && head.length
        ? [0, 1].map((k) => head.reduce((sum, at) => sum + at[k]!, 0) / head.length)
        : onRoad(lamps.beam);
    const car = vehicle.kind === 'car';
    this.beam
      .setPosition(x + beam[0]!, y + beam[1]!)
      .setRotation([Math.PI / 2, Math.PI, 0, -Math.PI / 2][dir] ?? 0)
      .setAlpha(brightness * 0.8)
      .setScale(vehicle.kind === 'bicycle' ? 0.6 : 1, car ? 1.05 : 0.7)
      .setVisible(true);
    const lit = [
      ...head.map((at) => [at, 0xfff2c4, 11] as const),
      ...tail.map((at) => [at, 0xff4a3a, 7] as const),
    ];
    this.bulbs.forEach((bulb, i) => {
      const lamp = lit[i];
      bulb.setVisible(Boolean(lamp));
      if (!lamp) return;
      const [[dx, dy], tint, radius] = lamp;
      bulb
        .setPosition(x + dx, y + dy)
        .setTint(tint)
        .setScale(radius / GLOW_RADIUS)
        .setAlpha(brightness);
    });
  }

  destroy() {
    this.beam.destroy();
    for (const bulb of this.bulbs) bulb.destroy();
  }
}
