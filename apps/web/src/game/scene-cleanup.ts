export interface SceneEventEmitterLike {
  events: {
    once: (event: string, fn: () => void) => unknown;
    off?: (event: string, fn: () => void) => unknown;
  };
}

/**
 * Binds an idempotent teardown callback to BOTH Phaser `'shutdown'` (scene switch)
 * and `'destroy'` (`game.destroy(true)` on route changes like `/` -> `/admin`).
 * Phaser's `Game.destroy(true)` only emits `'destroy'`, never `'shutdown'`.
 */
export function bindSceneCleanup(scene: SceneEventEmitterLike, fn: () => void): void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    scene.events.off?.('shutdown', run);
    scene.events.off?.('destroy', run);
    fn();
  };
  scene.events.once('shutdown', run);
  scene.events.once('destroy', run);
}
