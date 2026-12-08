import Phaser from 'phaser';
import { useUi } from '../lib/store';

export interface PixelFxMeta {
  readonly id: string;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly columns: number;
}

/**
 * Synchronized metadata for all pre-rendered `/vfx/<name>.webp` pixelfx sprite sheets
 * (matches `apps/web/public/vfx/manifest.json` frame dimensions & pivots).
 */
export const PIXEL_FX_MANIFEST = {
  splash: {
    id: 'water/splash',
    fps: 30,
    loop: false,
    frames: 76,
    frameWidth: 176,
    frameHeight: 100,
    pivotX: 88,
    pivotY: 78,
    columns: 7,
  },
  geyser: {
    id: 'water/geyser',
    fps: 30,
    loop: false,
    frames: 151,
    frameWidth: 184,
    frameHeight: 168,
    pivotX: 92,
    pivotY: 146,
    columns: 12,
  },
  'collect-burst': {
    id: 'pickups/collect-burst',
    fps: 30,
    loop: false,
    frames: 42,
    frameWidth: 112,
    frameHeight: 108,
    pivotX: 56,
    pivotY: 94,
    columns: 7,
  },
  'chest-open': {
    id: 'pickups/chest-open',
    fps: 30,
    loop: false,
    frames: 139,
    frameWidth: 176,
    frameHeight: 112,
    pivotX: 88,
    pivotY: 96,
    columns: 10,
  },
  'coin-spin': {
    id: 'pickups/coin-spin',
    fps: 30,
    loop: true,
    frames: 48,
    frameWidth: 56,
    frameHeight: 56,
    pivotX: 28,
    pivotY: 48,
    columns: 7,
  },
  confetti: {
    id: 'ui/confetti',
    fps: 30,
    loop: false,
    frames: 103,
    frameWidth: 200,
    frameHeight: 140,
    pivotX: 100,
    pivotY: 126,
    columns: 9,
  },
  'firework-burst': {
    id: 'explosions/firework-burst',
    fps: 30,
    loop: false,
    frames: 109,
    frameWidth: 240,
    frameHeight: 248,
    pivotX: 120,
    pivotY: 100,
    columns: 11,
  },
  'healing-bloom': {
    id: 'nature/healing-bloom',
    fps: 30,
    loop: false,
    frames: 100,
    frameWidth: 124,
    frameHeight: 120,
    pivotX: 62,
    pivotY: 108,
    columns: 10,
  },
  fireflies: {
    id: 'weather/fireflies',
    fps: 30,
    loop: true,
    frames: 360,
    frameWidth: 320,
    frameHeight: 180,
    pivotX: 160,
    pivotY: 170,
    columns: 15,
  },
  'cherry-blossoms': {
    id: 'weather/cherry-blossoms',
    fps: 30,
    loop: true,
    frames: 300,
    frameWidth: 320,
    frameHeight: 180,
    pivotX: 160,
    pivotY: 170,
    columns: 13,
  },
  butterfly: {
    id: 'critters/butterfly',
    fps: 30,
    loop: true,
    frames: 96,
    frameWidth: 128,
    frameHeight: 88,
    pivotX: 64,
    pivotY: 44,
    columns: 9,
  },
  'sword-slash': {
    id: 'melee/sword-slash',
    fps: 30,
    loop: false,
    frames: 24,
    frameWidth: 136,
    frameHeight: 104,
    pivotX: 44,
    pivotY: 92,
    columns: 5,
  },
  'hit-spark': {
    id: 'impacts/hit-spark',
    fps: 30,
    loop: false,
    frames: 16,
    frameWidth: 136,
    frameHeight: 80,
    pivotX: 44,
    pivotY: 64,
    columns: 4,
  },
  'heavy-landing': {
    id: 'impacts/heavy-landing',
    fps: 30,
    loop: false,
    frames: 49,
    frameWidth: 176,
    frameHeight: 80,
    pivotX: 88,
    pivotY: 60,
    columns: 5,
  },
  poof: {
    id: 'spawn/poof',
    fps: 30,
    loop: false,
    frames: 49,
    frameWidth: 112,
    frameHeight: 92,
    pivotX: 56,
    pivotY: 80,
    columns: 7,
  },
  sunburst: {
    id: 'holy/sunburst',
    fps: 30,
    loop: true,
    frames: 120,
    frameWidth: 128,
    frameHeight: 128,
    pivotX: 64,
    pivotY: 64,
    columns: 11,
  },
  'double-slash': {
    id: 'melee/double-slash',
    fps: 24,
    loop: false,
    frames: 20,
    frameWidth: 164,
    frameHeight: 108,
    pivotX: 44,
    pivotY: 92,
    columns: 4,
  },
  'heavy-cleave': {
    id: 'melee/heavy-cleave',
    fps: 22,
    loop: false,
    frames: 43,
    frameWidth: 208,
    frameHeight: 116,
    pivotX: 68,
    pivotY: 96,
    columns: 5,
  },
  'thrust-wave': {
    id: 'melee/thrust',
    fps: 24,
    loop: false,
    frames: 19,
    frameWidth: 196,
    frameHeight: 76,
    pivotX: 34,
    pivotY: 62,
    columns: 3,
  },
  'spin-slash': {
    id: 'melee/spin-slash',
    fps: 24,
    loop: false,
    frames: 20,
    frameWidth: 208,
    frameHeight: 104,
    pivotX: 104,
    pivotY: 84,
    columns: 4,
  },
  'divine-shield': {
    id: 'holy/divine-shield',
    fps: 18,
    loop: true,
    frames: 43,
    frameWidth: 88,
    frameHeight: 84,
    pivotX: 44,
    pivotY: 68,
    columns: 7,
  },
  'shield-block': {
    id: 'impacts/shield-block',
    fps: 24,
    loop: false,
    frames: 27,
    frameWidth: 148,
    frameHeight: 104,
    pivotX: 40,
    pivotY: 88,
    columns: 5,
  },
  'chain-lightning': {
    id: 'lightning/chain-lightning',
    fps: 24,
    loop: false,
    frames: 44,
    frameWidth: 248,
    frameHeight: 104,
    pivotX: 40,
    pivotY: 82,
    columns: 5,
  },
  'lightning-strike': {
    id: 'lightning/lightning-strike',
    fps: 20,
    loop: false,
    frames: 61,
    frameWidth: 240,
    frameHeight: 264,
    pivotX: 120,
    pivotY: 228,
    columns: 9,
  },
  'star-fall': {
    id: 'arcane/star-fall',
    fps: 20,
    loop: false,
    frames: 51,
    frameWidth: 232,
    frameHeight: 172,
    pivotX: 124,
    pivotY: 150,
    columns: 7,
  },
  'magic-circle': {
    id: 'arcane/magic-circle-cast',
    fps: 16,
    loop: false,
    frames: 63,
    frameWidth: 200,
    frameHeight: 220,
    pivotX: 100,
    pivotY: 192,
    columns: 9,
  },
  'shadow-rift': {
    id: 'spawn/spawn-portal',
    fps: 16,
    loop: false,
    frames: 62,
    frameWidth: 208,
    frameHeight: 150,
    pivotX: 104,
    pivotY: 122,
    columns: 7,
  },
  'dark-explosion': {
    id: 'shadow/dark-explosion',
    fps: 14,
    loop: false,
    frames: 54,
    frameWidth: 280,
    frameHeight: 248,
    pivotX: 140,
    pivotY: 206,
    columns: 7,
  },
  'holy-heal': {
    id: 'holy/heal-aoe',
    fps: 18,
    loop: false,
    frames: 53,
    frameWidth: 256,
    frameHeight: 136,
    pivotX: 128,
    pivotY: 104,
    columns: 6,
  },
  'claw-swipe': {
    id: 'melee/claw-swipe',
    fps: 24,
    loop: false,
    frames: 23,
    frameWidth: 128,
    frameHeight: 96,
    pivotX: 36,
    pivotY: 84,
    columns: 5,
  },
  'hammer-smash': {
    id: 'melee/hammer-smash',
    fps: 20,
    loop: false,
    frames: 41,
    frameWidth: 208,
    frameHeight: 112,
    pivotX: 80,
    pivotY: 92,
    columns: 5,
  },
  'acid-splash': {
    id: 'nature/acid-splash',
    fps: 18,
    loop: false,
    frames: 51,
    frameWidth: 184,
    frameHeight: 116,
    pivotX: 92,
    pivotY: 100,
    columns: 6,
  },
  'frost-nova': {
    id: 'ice/frost-nova',
    fps: 18,
    loop: false,
    frames: 62,
    frameWidth: 288,
    frameHeight: 192,
    pivotX: 144,
    pivotY: 150,
    columns: 7,
  },
  'fire-ring': {
    id: 'fire/fire-ring',
    fps: 18,
    loop: false,
    frames: 71,
    frameWidth: 224,
    frameHeight: 128,
    pivotX: 112,
    pivotY: 92,
    columns: 7,
  },
  'arcane-beam': {
    id: 'arcane/arcane-beam',
    fps: 22,
    loop: true,
    frames: 26,
    frameWidth: 264,
    frameHeight: 100,
    pivotX: 26,
    pivotY: 84,
    columns: 4,
  },
  'void-orb': {
    id: 'shadow/void-orb',
    fps: 16,
    loop: true,
    frames: 51,
    frameWidth: 168,
    frameHeight: 160,
    pivotX: 84,
    pivotY: 150,
    columns: 7,
  },
} as const satisfies Record<string, PixelFxMeta>;

export const COMBAT_PIXEL_FX: readonly PixelFxName[] = [
  'sword-slash',
  'double-slash',
  'heavy-cleave',
  'thrust-wave',
  'spin-slash',
  'divine-shield',
  'shield-block',
  'chain-lightning',
  'lightning-strike',
  'star-fall',
  'magic-circle',
  'shadow-rift',
  'dark-explosion',
  'holy-heal',
  'healing-bloom',
  'hit-spark',
  'heavy-landing',
  'poof',
  'claw-swipe',
  'hammer-smash',
  'acid-splash',
  'frost-nova',
  'fire-ring',
  'arcane-beam',
  'void-orb',
];

export type PixelFxName = keyof typeof PIXEL_FX_MANIFEST;

export interface SpawnPixelFxOptions {
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  depth?: number;
  tint?: number;
  flipX?: boolean;
  rotation?: number;
  alpha?: number;
  durationMs?: number;
  blendMode?: Phaser.BlendModes | number;
  onSpawn?: (sprite: Phaser.GameObjects.Sprite) => void;
}

const decodedImages = new Map<PixelFxName, HTMLImageElement>();
const inFlightImages = new Map<PixelFxName, Promise<HTMLImageElement | null>>();

function getNearestFilterMode(): Phaser.Textures.FilterMode {
  const runtimePhaser = Phaser as unknown as {
    Textures?: { FilterMode?: { NEAREST?: Phaser.Textures.FilterMode } };
  };
  return runtimePhaser?.Textures?.FilterMode?.NEAREST ?? (1 as Phaser.Textures.FilterMode);
}

function isScenePlayable(scene: Phaser.Scene | null | undefined): scene is Phaser.Scene {
  if (!scene) return false;
  if (
    !scene.textures ||
    typeof scene.textures.exists !== 'function' ||
    typeof scene.textures.addSpriteSheet !== 'function'
  ) {
    return false;
  }
  if (!scene.anims || typeof scene.anims.exists !== 'function' || typeof scene.anims.create !== 'function') {
    return false;
  }
  if (!scene.add || typeof scene.add.sprite !== 'function') {
    return false;
  }
  if (typeof scene.scene?.isActive === 'function' && !scene.scene.isActive()) {
    return false;
  }
  return true;
}

/**
 * Lazily decodes `/vfx/<effectName>.webp` once and caches the HTMLImageElement across scenes.
 * Safely resolves `null` in headless / Vitest environments where `Image` is unavailable.
 */
export function loadPixelFxImage(effectName: PixelFxName): Promise<HTMLImageElement | null> {
  if (!Object.hasOwn(PIXEL_FX_MANIFEST, effectName)) {
    return Promise.resolve(null);
  }
  const cached = decodedImages.get(effectName);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightImages.get(effectName);
  if (existing) return existing;

  if (typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        decodedImages.set(effectName, img);
        inFlightImages.delete(effectName);
        resolve(img);
      };
      img.onerror = () => {
        inFlightImages.delete(effectName);
        resolve(null);
      };
      img.src = `/vfx/${effectName}.webp`;
    } catch {
      inFlightImages.delete(effectName);
      resolve(null);
    }
  });

  inFlightImages.set(effectName, promise);
  return promise;
}

export async function preloadPixelFx(names?: readonly PixelFxName[]): Promise<void> {
  const list = names ?? (Object.keys(PIXEL_FX_MANIFEST) as PixelFxName[]);
  await Promise.all(list.map((name) => loadPixelFxImage(name)));
}

function ensurePixelFxRegistered(
  scene: Phaser.Scene,
  effectName: PixelFxName,
  img?: HTMLImageElement | null,
): { texKey: string; animKey: string; meta: PixelFxMeta } | null {
  const meta = PIXEL_FX_MANIFEST[effectName];
  const texKey = `vfx:${effectName}`;
  const animKey = `vfx:anim:${effectName}`;

  if (!scene.textures.exists(texKey)) {
    const source = img ?? decodedImages.get(effectName);
    if (!source) return null;
    const sheetTex = scene.textures.addSpriteSheet(texKey, source, {
      frameWidth: meta.frameWidth,
      frameHeight: meta.frameHeight,
      endFrame: meta.frames - 1,
    });
    sheetTex?.setFilter?.(getNearestFilterMode());
  }

  if (!scene.anims.exists(animKey)) {
    scene.anims.create({
      key: animKey,
      frames: scene.anims.generateFrameNumbers(texKey, {
        start: 0,
        end: meta.frames - 1,
      }),
      frameRate: meta.fps,
      repeat: meta.loop ? -1 : 0,
    });
  }

  return { texKey, animKey, meta };
}

function isReducedMotion(): boolean {
  return (
    useUi.getState().reducedMotion ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

function instantiatePixelFxSprite(
  scene: Phaser.Scene,
  effectName: PixelFxName,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
  img?: HTMLImageElement | null,
): void {
  if (isReducedMotion()) return;
  if (!isScenePlayable(scene)) return;

  const ready = ensurePixelFxRegistered(scene, effectName, img);
  if (!ready) return;

  const { texKey, animKey, meta } = ready;
  const flipX = Boolean(opts?.flipX);
  const rawOriginX = meta.pivotX / meta.frameWidth;
  const originX = flipX ? 1 - rawOriginX : rawOriginX;
  const originY = meta.pivotY / meta.frameHeight;

  const sprite = scene.add.sprite(Math.round(x), Math.round(y), texKey, 0);
  sprite.setOrigin(originX, originY);
  sprite.setDepth(opts?.depth ?? Math.round(y) + 10);

  if (opts?.scale !== undefined) {
    sprite.setScale(opts.scale);
  }
  if (opts?.scaleX !== undefined || opts?.scaleY !== undefined) {
    sprite.setScale(opts.scaleX ?? opts.scale ?? 1, opts.scaleY ?? opts.scale ?? 1);
  }
  if (opts?.flipX !== undefined) {
    sprite.setFlipX(flipX);
  }
  if (opts?.tint !== undefined) {
    sprite.setTint(opts.tint);
  }
  if (opts?.rotation !== undefined) {
    sprite.setRotation(opts.rotation);
  }
  if (opts?.alpha !== undefined) {
    sprite.setAlpha(opts.alpha);
  }
  if (opts?.blendMode !== undefined && typeof sprite.setBlendMode === 'function') {
    sprite.setBlendMode(opts.blendMode);
  }

  const cleanup = () => {
    scene.events?.off?.('shutdown', cleanup);
    if (sprite.active) {
      sprite.destroy();
    }
  };

  scene.events?.once?.('shutdown', cleanup);

  if (!meta.loop) {
    sprite.once('animationcomplete', cleanup);
    if (opts?.durationMs && opts.durationMs > 0) {
      scene.time?.delayedCall?.(opts.durationMs, cleanup);
    }
  } else if (opts?.durationMs && opts.durationMs > 0) {
    scene.time?.delayedCall?.(opts.durationMs, cleanup);
  }

  opts?.onSpawn?.(sprite);
  sprite.play(animKey);
}

/**
 * Spawns a crisp nearest-neighbor `pixelfx` sprite-sheet effect at `(x, y)` in world space.
 * Respects `useUi.getState().reducedMotion` (clean no-op) and guards headless/mock scenes safely.
 */
export function spawnPixelFx(
  scene: Phaser.Scene,
  effectName: PixelFxName,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  if (!Object.hasOwn(PIXEL_FX_MANIFEST, effectName)) return;
  if (isReducedMotion()) return;
  if (!isScenePlayable(scene)) return;

  if (scene.textures.exists(`vfx:${effectName}`) || decodedImages.has(effectName)) {
    instantiatePixelFxSprite(scene, effectName, x, y, opts);
    return;
  }

  void loadPixelFxImage(effectName).then((img) => {
    if (!img) return;
    instantiatePixelFxSprite(scene, effectName, x, y, opts, img);
  });
}

export function playWaterSplashVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  spawnPixelFx(scene, 'splash', x, y, { scale: 0.65, depth: y + 4, ...opts });
}

export function playWaterGeyserVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  spawnPixelFx(scene, 'geyser', x, y, { scale: 0.68, depth: y + 6, ...opts });
}

export function playCatchBurstVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  spawnPixelFx(scene, 'collect-burst', x, y, { scale: 0.85, depth: y + 22, ...opts });
}

export function playSwordSlashVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  spawnPixelFx(scene, 'sword-slash', x, y, { scale: 0.85, depth: y + 102, ...opts });
}

export function playHitSparkVfx(scene: Phaser.Scene, x: number, y: number, opts?: SpawnPixelFxOptions): void {
  spawnPixelFx(scene, 'hit-spark', x, y, { scale: 0.85, depth: 1450, ...opts });
}

export function playPoofVfx(scene: Phaser.Scene, x: number, y: number, opts?: SpawnPixelFxOptions): void {
  spawnPixelFx(scene, 'poof', x, y, { scale: 0.85, depth: y + 90, ...opts });
}

export function playHealingBloomVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts?: SpawnPixelFxOptions,
): void {
  spawnPixelFx(scene, 'healing-bloom', x, y, { scale: 0.85, depth: y + 95, ...opts });
}

export function playConfettiVfx(scene: Phaser.Scene, x: number, y: number, opts?: SpawnPixelFxOptions): void {
  spawnPixelFx(scene, 'confetti', x, y, { scale: 0.85, depth: y + 120, ...opts });
}

export function playFireworkVfx(scene: Phaser.Scene, x: number, y: number, opts?: SpawnPixelFxOptions): void {
  spawnPixelFx(scene, 'firework-burst', x, y, { scale: 0.8, depth: y + 150, ...opts });
}
