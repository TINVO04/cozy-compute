import type Phaser from 'phaser';

/** The bang on the map: a ring and a brown puff, drawn by one short tween. */
export function playBlast(scene: Phaser.Scene, x: number, y: number): void {
  const ring = scene.add.graphics().setDepth(y - 2);
  const cloud = scene.add.graphics().setDepth(y + 60);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: 620,
    ease: 'Quad.easeOut',
    onUpdate: (tween) => {
      const t = tween.getValue() ?? 0;
      ring.clear();
      ring.lineStyle(8 * (1 - t), 0x9d6533, 1 - t);
      ring.strokeEllipse(x, y, 170 * t, 98 * t);
      cloud.clear();
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const r = 46 * t ** 0.6;
        cloud.fillStyle(i % 3 ? 0x7c4a22 : 0x9d6533, 0.95 * (1 - t * 0.5));
        cloud.fillCircle(
          x + Math.cos(a) * r,
          y - 26 - 34 * t + Math.sin(a) * r * 0.7,
          (17 - (i % 4) * 3) * (1 - t),
        );
      }
    },
    onComplete: () => {
      ring.destroy();
      cloud.destroy();
    },
  });
}
