import type Phaser from 'phaser';

/**
 * Shop signs are painted together with their buildings at one dot per world pixel, far too coarse for
 * letters. Here the words are taken out while a picture is painted and drawn again, finer, on a sheet of
 * their own that lies right over it.
 */
const FINE = 5;

/** What signs are written in. The heavy system faces miss Vietnamese letters and borrow them from others. */
export const SIGN_FONT = "'Inter Variable', Inter, system-ui, sans-serif";
/** Paints now, and once more with `again` if the letters were still on their way. */
export function withSignFont(paint: () => void, again: () => void): void {
  paint();
  const [face, sample] = [`800 12px ${SIGN_FONT}`, 'aƯệ'];
  if (typeof document === 'undefined' || !document.fonts || document.fonts.check(face, sample)) return;
  void document.fonts.load(face, sample).then(() => {
    paint();
    again();
  });
}

interface Word {
  text: string;
  x: number;
  y: number;
  maxWidth: number;
  from: CanvasRenderingContext2D;
  at: DOMMatrix;
  font: string;
  color: CanvasRenderingContext2D['fillStyle'];
  align: CanvasTextAlign;
  base: CanvasTextBaseline;
  alpha: number;
}

function paintApart(paint: () => HTMLCanvasElement): {
  picture: HTMLCanvasElement;
  letters: HTMLCanvasElement | null;
  write?: () => void;
} {
  if (typeof CanvasRenderingContext2D === 'undefined') return { picture: paint(), letters: null };
  const pen = CanvasRenderingContext2D.prototype;
  const plain = pen.fillText;
  const words: Word[] = [];
  let picture: HTMLCanvasElement;
  pen.fillText = function (text, x, y, maxWidth) {
    words.push({
      text,
      x,
      y,
      // The sign was laid out for the width these words had in the old face.
      maxWidth: Math.min(maxWidth ?? Infinity, this.measureText(text).width),
      from: this,
      at: this.getTransform(),
      font: this.font,
      color: this.fillStyle,
      align: this.textAlign,
      base: this.textBaseline,
      alpha: this.globalAlpha,
    });
  };
  try {
    picture = paint();
  } finally {
    pen.fillText = plain;
  }
  if (!words.length) return { picture, letters: null };
  // Words that went onto some helper picture first cannot be lifted off; paint as before.
  if (words.some((w) => w.from.canvas !== picture)) return { picture: paint(), letters: null };
  const letters = document.createElement('canvas');
  letters.width = picture.width * FINE;
  letters.height = picture.height * FINE;
  const ctx = letters.getContext('2d')!;
  const write = () => {
    ctx.resetTransform();
    ctx.clearRect(0, 0, letters.width, letters.height);
    for (const w of words) {
      ctx.setTransform(
        w.at.a * FINE,
        w.at.b * FINE,
        w.at.c * FINE,
        w.at.d * FINE,
        w.at.e * FINE,
        w.at.f * FINE,
      );
      ctx.font = w.font.replace(/(\d(?:\.\d+)?px)\s.*$/, `$1 ${SIGN_FONT}`);
      ctx.fillStyle = w.color;
      ctx.textAlign = w.align;
      ctx.textBaseline = w.base;
      ctx.globalAlpha = w.alpha;
      ctx.fillText(w.text, w.x, w.y, w.maxWidth);
    }
  };
  return { picture, letters, write };
}

const lettersOf = (key: string) => `${key}:letters`;

/** Adds the picture as texture `key`, once, with its words beside it. */
export function letteredTexture(scene: Phaser.Scene, key: string, paint: () => HTMLCanvasElement): string {
  if (scene.textures.exists(key)) return key;
  const { picture, letters, write } = paintApart(paint);
  scene.textures.addCanvas(key, picture);
  // Letters are not pixel art: let them scale smoothly (0 is Phaser's LINEAR).
  if (letters && write) {
    withSignFont(write, () => {
      if (scene.textures.exists(lettersOf(key)))
        (scene.textures.get(lettersOf(key)) as Phaser.Textures.CanvasTexture).refresh();
    });
    scene.textures.addCanvas(lettersOf(key), letters)?.setFilter(0);
  }
  return key;
}

/** Lays the words of `key` over an image that shows it, `lift` deeper so decorations stay beneath them. */
export function addLetters(
  image: Phaser.GameObjects.Image,
  key: string,
  lift: number,
): Phaser.GameObjects.Image | null {
  const { scene } = image;
  if (!scene.textures.exists(lettersOf(key))) return null;
  return scene.add
    .image(image.x, image.y, lettersOf(key))
    .setName(lettersOf(key))
    .setOrigin(image.originX, image.originY)
    .setScale(1 / FINE)
    .setDepth(image.depth + lift);
}
