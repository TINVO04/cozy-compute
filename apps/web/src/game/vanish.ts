/**
 * The shadows that go about cutting while their master is nowhere to be seen. They are pictures of that very person, from the
 * sheet of the blow, dark all over. Where they go and when is worked out in `arm-secrets.ts`, together with the cuts they leave.
 */
import type Phaser from 'phaser';
import { GONE, shadowAt, SHADOWS, shadowWay } from './arm-secrets';
import type { Spot } from './sword-fx';

/** One shadow and what it leaves behind on its way. */
const ECHOES = 5;

export interface VanishFrom {
  /** The sheet that shows the blow, and the picture of a lunge in it for a facing. */
  key: string;
  lunge: (dir: number, i: number) => number;
  scale: number;
  /** From the feet to the anchor of the picture. */
  lift: Spot;
}

export class Vanish {
  private readonly images: Phaser.GameObjects.Image[];

  constructor(
    scene: Phaser.Scene,
    private readonly from: VanishFrom,
    private readonly start: number,
    private readonly feet: () => Spot,
    /** Shows the master, or does not. */
    private readonly show: (seen: number) => void,
    private readonly calm: boolean,
  ) {
    this.images = calm
      ? []
      : Array.from({ length: ECHOES }, (_, k) =>
          scene.add
            .image(0, 0, from.key, 0)
            .setScale(from.scale)
            .setTintFill(k ? 0xfb3f6c : 0x240a18)
            .setVisible(false),
        );
  }

  /** Draws the moment `now`; false once everybody is back. */
  update(now: number): boolean {
    const t = now - this.start;
    if (t >= GONE.to) {
      this.destroy();
      return false;
    }
    // With motion kept low nobody flits about; the master only grows faint.
    this.show(t < GONE.from ? 1 : this.calm ? 0.35 : 0);
    const i = SHADOWS.findIndex((_, k) => {
      const way = shadowWay(k, t);
      return way > 0 && way < 1;
    });
    const feet = this.feet();
    this.images.forEach((image, k) => {
      const way = i < 0 ? 0 : shadowWay(i, t) - k * 0.1;
      image.setVisible(i >= 0 && way > 0);
      if (i < 0 || way <= 0) return;
      const at = shadowAt(feet, i, way);
      const right = shadowAt(feet, i, 1).x > shadowAt(feet, i, 0).x;
      image
        .setFrame(this.from.lunge(right ? 2 : 1, i))
        .setPosition(at.x + this.from.lift.x, at.y + 20 + this.from.lift.y)
        .setAlpha(k ? 0.42 - 0.08 * k : 0.95)
        .setDepth(at.y + 66 - k);
    });
    return true;
  }

  destroy(): void {
    this.show(1);
    for (const image of this.images) image.destroy();
  }
}
