import Phaser from 'phaser';
import { useUi } from '../lib/store';

/** Screen dots per page pixel the world is drawn with, so nothing is stretched on dense displays. */
export function screenDensity(): number {
  if (typeof window === 'undefined') return 1;
  const most = useUi.getState().graphicsQuality === 'performance' ? 1 : 3;
  return Math.min(most, Math.max(1, window.devicePixelRatio || 1));
}

/** Size of the game in page pixels; camera zooms worked out from it are multiplied by `density`. */
export function viewOf(scene: Phaser.Scene): { width: number; height: number; density: number } {
  const density = 1 / (scene.scale.zoom || 1);
  return { width: scene.scale.width / density, height: scene.scale.height / density, density };
}

/**
 * Where page pixel (x, y) lies for something with scroll factor 0, and how large to draw it there: the
 * camera zooms such things about the middle of the picture, so that has to be undone.
 */
export function onPage(scene: Phaser.Scene, x: number, y: number): { x: number; y: number; scale: number } {
  const { width, height, zoom = 1 } = scene.cameras.main;
  const scale = 1 / (scene.scale?.zoom || 1) / zoom;
  return { x: (width / 2) * (1 - 1 / zoom) + x * scale, y: (height / 2) * (1 - 1 / zoom) + y * scale, scale };
}

/** Keeps the drawing surface at one dot per screen dot while its box or the display changes. */
export function followSize(game: Phaser.Game, box: HTMLElement): () => void {
  const fit = () => {
    const density = screenDensity();
    const width = Math.max(1, Math.round(box.clientWidth * density));
    const height = Math.max(1, Math.round(box.clientHeight * density));
    const { scale } = game;
    if (scale.zoom !== 1 / density) scale.setZoom(1 / density);
    if (scale.width !== width || scale.height !== height) scale.resize(width, height);
  };
  const watch = new ResizeObserver(fit);
  watch.observe(box);
  // Moving the window to another display changes the density but not the box.
  window.addEventListener('resize', fit);
  const quality = useUi.subscribe((now, before) => {
    if (now.graphicsQuality !== before.graphicsQuality) fit();
  });
  if (game.isBooted) fit();
  else game.events.once(Phaser.Core.Events.READY, fit);
  return () => {
    watch.disconnect();
    window.removeEventListener('resize', fit);
    quality();
  };
}

let sharpened = false;
/**
 * Every scene writes its signs and prompts with Phaser's text at a fixed fineness, drawn blocky. Letters
 * are not pixel art: draw them as fine as the camera shows them, with smooth edges.
 */
export function sharpenText(): void {
  if (sharpened) return;
  sharpened = true;
  const factory = Phaser.GameObjects.GameObjectFactory.prototype;
  const plain = factory.text;
  factory.text = function (x, y, text, style) {
    const fine = Math.max(style?.resolution ?? 1, Math.min(6, Math.ceil(2 * screenDensity())));
    const made = plain.call(this, x, y, text, { ...style, resolution: fine });
    made.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    return made;
  };
}

let lightened = false;
/**
 * Phaser copies every painted picture back out of the graphics card when it is registered, for per-pixel
 * editing nobody here does. A large painting can hold the game up for a second that way, so hand it a dot.
 */
export function skipPixelCopies(): void {
  if (lightened) return;
  lightened = true;
  const manager = Phaser.Textures.TextureManager.prototype;
  const plain = manager.addCanvas;
  manager.addCanvas = function (key, source, skipCache) {
    const pen = source.getContext('2d');
    if (!pen) return plain.call(this, key, source, skipCache);
    pen.getImageData = () => new ImageData(1, 1);
    try {
      return plain.call(this, key, source, skipCache);
    } finally {
      // Uncovers the browser's own again.
      delete (pen as Partial<CanvasRenderingContext2D>).getImageData;
    }
  };
}
