import type { Appearance } from '@cozy/game-data';
import Phaser from 'phaser';
import { appearanceKey } from '../art/avatar';
import { Avatar } from './players';

/**
 * The wardrobe mirror IS the street avatar.
 *
 * Panels used to paint their own portrait with a second copy of every effect, so an orb, a pair of
 * wings or a sword could look right in the wardrobe and wrong outside. This tiny scene runs the very
 * same {@link Avatar} the town does: fix the avatar once and every preview follows.
 */

/** World pixels that must fit: bare look, look with gear or effects, spread wings or a raised fish. */
const ROWS = { plain: 77, dressed: 92, wide: 120 } as const;

export function mirrorRows(a: Appearance): number {
  if (a.heldFish || a.back?.startsWith('wings_')) return ROWS.wide;
  const dressed = a.back || a.sword || a.rod || a.extras?.length;
  return dressed ? ROWS.dressed : ROWS.plain;
}

/** Whole-number zoom, so one art pixel is always a clean square of screen pixels; smaller only where it would not fit. */
export function mirrorZoom(a: Appearance, heightPx: number): number {
  const fits = heightPx / mirrorRows(a);
  return fits < 1 ? fits : Math.floor(fits);
}

class MirrorScene extends Phaser.Scene {
  private avatar: Avatar | null = null;
  private wanted: { look: Appearance; dir: number } | null = null;
  /** Phaser only reports a scene active after `create` returns, so the mirror tracks it itself. */
  private ready = false;

  constructor() {
    super('mirror');
  }

  create() {
    this.ready = true;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (this.ready = false));
    this.events.once(Phaser.Scenes.Events.DESTROY, () => (this.ready = false));
    if (this.wanted) this.show(this.wanted.look, this.wanted.dir);
  }

  /** The avatar keeps its last picture until the new one is drawn, so changing clothes never blanks it. */
  show(look: Appearance, dir: number) {
    const request = { look: { ...look, isFishing: false, heldFish: look.heldFish ?? null }, dir };
    this.wanted = request;
    if (!this.ready) return;
    this.cameras.main.setZoom(mirrorZoom(look, this.scale.height));
    this.cameras.main.centerOn(0, 4 - this.scale.height / this.cameras.main.zoom / 2);
    if (this.avatar) this.avatar.setAppearance(request.look);
    else {
      this.avatar = new Avatar(this, 'mirror', '', request.look, 0, 0, true);
      this.avatar.label.setVisible(false);
      this.avatar.sprite.disableInteractive();
    }
    this.avatar.setFacing(dir);
  }

  override update(time: number, delta: number) {
    this.avatar?.update(delta, time);
  }
}

export interface Mirror {
  show(look: Appearance, dir: number): void;
  destroy(): void;
}

/** Mounts a mirror canvas inside `parent`. Sizes are CSS pixels; the canvas uses device pixels. */
export function createMirror(parent: HTMLElement, width: number, height: number): Mirror {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  const scene = new MirrorScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: Math.round(width * ratio),
    height: Math.round(height * ratio),
    transparent: true,
    pixelArt: true,
    roundPixels: true,
    banner: false,
    audio: { noAudio: true },
    // Display only: the game behind the panel keeps every key and click.
    input: { keyboard: false, mouse: false, touch: false, gamepad: false, windowEvents: false },
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / ratio },
    scene,
  });
  return {
    show: (look, dir) => scene.show(look, dir),
    destroy: () => {
      const gl = (game.renderer as Phaser.Renderer.WebGL.WebGLRenderer | null)?.gl;
      // Browsers cap live WebGL contexts; release this one now instead of waiting for the GC.
      game.events.once(Phaser.Core.Events.DESTROY, () =>
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext(),
      );
      game.destroy(true);
    },
  };
}

/** Identity of a look for effect dependencies. */
export const mirrorKey = (a: Appearance) =>
  `${appearanceKey(a)}|${a.back ?? ''}|${a.rod ?? ''}|${a.sword ?? ''}|${a.heldFish ? `${a.heldFish.speciesId}:${a.heldFish.sizeCm}` : ''}`;
