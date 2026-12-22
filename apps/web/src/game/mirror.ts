import type { Appearance } from '@cozy/game-data';
import Phaser from 'phaser';
import { appearanceKey } from '../art/avatar';
import { whenLpcTexturePainted } from '../art/lpc-avatar';
import { ensureAvatarTexture } from './avatars';
import { Avatar } from './players';

/**
 * The wardrobe mirror IS the street avatar.
 *
 * Panels used to paint their own portrait with a second copy of every effect, so an orb, a pair of
 * wings or a sword could look right in the wardrobe and wrong outside. This tiny scene runs the very
 * same {@link Avatar} the town does: fix the avatar once and every preview follows.
 */

/** World pixels that must fit: bare look, look with gear or effects, spread wings or a raised fish. */
const ROWS = { plain: 64, dressed: 78, wide: 104 } as const;

export function mirrorRows(a: Appearance): number {
  if (a.heldFish || a.back?.startsWith('wings_')) return ROWS.wide;
  const dressed = a.back || a.lpc?.back || a.lpc?.weapon || a.lpc?.tool || a.lpc?.shield || a.sword || a.rod;
  return dressed ? ROWS.dressed : ROWS.plain;
}

/** Whole-number zoom, so one art pixel is always a clean square of screen pixels. */
export function mirrorZoom(a: Appearance, heightPx: number): number {
  return Math.max(1, Math.floor(heightPx / mirrorRows(a)));
}

/** Baked looks kept while trying clothes on; older ones are dropped so a long session stays small. */
const MAX_LOOKS = 8;

class MirrorScene extends Phaser.Scene {
  private avatar: Avatar | null = null;
  private wanted: { look: Appearance; dir: number } | null = null;
  private looks: string[] = [];
  /** Phaser only reports a scene active after `create` returns, so the mirror tracks it itself. */
  private ready = false;

  constructor() {
    super('mirror');
  }

  create() {
    this.ready = true;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (this.ready = false));
    this.events.once(Phaser.Scenes.Events.DESTROY, () => (this.ready = false));
    if (this.wanted) void this.show(this.wanted.look, this.wanted.dir);
  }

  /** Shows a look once its art is painted; the previous look stays up meanwhile, so no blank flash. */
  async show(look: Appearance, dir: number) {
    const request = { look: { ...look, isFishing: false, heldFish: look.heldFish ?? null }, dir };
    this.wanted = request;
    if (!this.ready) return;
    this.avatar?.setFacing(dir);
    const key = ensureAvatarTexture(this, request.look);
    await whenLpcTexturePainted(this, key);
    if (this.wanted !== request || !this.ready) return;

    this.cameras.main.setZoom(mirrorZoom(look, this.scale.height));
    this.cameras.main.centerOn(0, 4 - this.scale.height / this.cameras.main.zoom / 2);
    if (this.avatar) this.avatar.setAppearance(request.look);
    else {
      this.avatar = new Avatar(this, 'mirror', '', request.look, 0, 0, true);
      this.avatar.label.setVisible(false);
      this.avatar.sprite.disableInteractive();
    }
    this.avatar.setFacing(dir);
    this.forgetOldLooks(key);
  }

  private forgetOldLooks(current: string) {
    this.looks = [...this.looks.filter((key) => key !== current), current];
    while (this.looks.length > MAX_LOOKS) {
      const old = this.looks.shift()!;
      for (const key of this.textures.getTextureKeys().filter((k) => k === old || k.startsWith(`${old}#`))) {
        for (const name of [...this.anims['anims'].keys()])
          if (name.startsWith(`${key}:`)) this.anims.remove(name);
        this.textures.remove(key);
      }
    }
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
    show: (look, dir) => void scene.show(look, dir),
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
