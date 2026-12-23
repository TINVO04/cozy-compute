import type Phaser from 'phaser';

/** Length of one stroke, in step with the `row` clip. */
export const STROKE_MS = 1150;

/** Whether the paddle goes into the water between two moments of the stroke. */
export function catchesWater(before: number, now: number): boolean {
  return Math.floor(now / STROKE_MS) !== Math.floor(before / STROKE_MS);
}

/** Drops and a ring on the water where the paddle goes in: on the rower's right. */
export function splashPaddle(scene: Phaser.Scene, x: number, y: number, dir: number, few: boolean): void {
  const [dx, dy] = [
    [-34, 12],
    [-14, -12],
    [14, 14],
    [34, -4],
  ][dir] ?? [0, 0];
  const at = { x: x + dx!, y: y + dy! };
  const ring = scene.add.ellipse(at.x, at.y, 8, 4).setStrokeStyle(1.2, 0xe6f7ff, 0.8).setDepth(-8);
  scene.tweens.add({
    targets: ring,
    scaleX: 3.2,
    scaleY: 2.8,
    alpha: 0,
    duration: 620,
    ease: 'Quad.easeOut',
    onComplete: () => ring.destroy(),
  });
  for (let i = 0; i < (few ? 2 : 5); i++) {
    const drop = scene.add
      .rectangle(at.x + (Math.random() * 10 - 5), at.y - 1, 2, 2, 0xd8f3ff, 0.9)
      .setDepth(y + 1);
    scene.tweens.add({
      targets: drop,
      x: drop.x + (Math.random() * 18 - 9),
      y: { value: drop.y - 9 - Math.random() * 7, ease: 'Quad.easeOut', yoyo: true, duration: 190 },
      alpha: { value: 0, delay: 240, duration: 140 },
      onComplete: () => drop.destroy(),
    });
  }
}
