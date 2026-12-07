import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useUi } from '../lib/store';

export interface PixelFxMeta {
  readonly id: string;
  readonly name: string;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: number;
  readonly frameSize: readonly [number, number];
  readonly pivot: readonly [number, number];
  readonly columns: number;
}

export const PIXEL_FX_MANIFEST = {
  splash: {
    id: 'water/splash',
    name: 'Splash',
    fps: 30,
    loop: false,
    frames: 76,
    frameSize: [176, 100],
    pivot: [88, 78],
    columns: 7,
  },
  geyser: {
    id: 'water/geyser',
    name: 'Geyser',
    fps: 30,
    loop: false,
    frames: 151,
    frameSize: [184, 168],
    pivot: [92, 146],
    columns: 12,
  },
  'collect-burst': {
    id: 'pickups/collect-burst',
    name: 'Collect burst',
    fps: 30,
    loop: false,
    frames: 42,
    frameSize: [112, 108],
    pivot: [56, 94],
    columns: 7,
  },
  'chest-open': {
    id: 'pickups/chest-open',
    name: 'Chest open',
    fps: 30,
    loop: false,
    frames: 139,
    frameSize: [176, 112],
    pivot: [88, 96],
    columns: 10,
  },
  'coin-spin': {
    id: 'pickups/coin-spin',
    name: 'Coin spin',
    fps: 30,
    loop: true,
    frames: 48,
    frameSize: [56, 56],
    pivot: [28, 48],
    columns: 7,
  },
  confetti: {
    id: 'ui/confetti',
    name: 'Confetti',
    fps: 30,
    loop: false,
    frames: 103,
    frameSize: [200, 140],
    pivot: [100, 126],
    columns: 9,
  },
  'firework-burst': {
    id: 'explosions/firework-burst',
    name: 'Firework burst',
    fps: 30,
    loop: false,
    frames: 109,
    frameSize: [240, 248],
    pivot: [120, 100],
    columns: 11,
  },
  'healing-bloom': {
    id: 'nature/healing-bloom',
    name: 'Healing bloom',
    fps: 30,
    loop: false,
    frames: 100,
    frameSize: [124, 120],
    pivot: [62, 108],
    columns: 10,
  },
  fireflies: {
    id: 'weather/fireflies',
    name: 'Fireflies',
    fps: 30,
    loop: true,
    frames: 360,
    frameSize: [320, 180],
    pivot: [160, 170],
    columns: 15,
  },
  'cherry-blossoms': {
    id: 'weather/cherry-blossoms',
    name: 'Cherry blossoms',
    fps: 30,
    loop: true,
    frames: 300,
    frameSize: [320, 180],
    pivot: [160, 170],
    columns: 13,
  },
  butterfly: {
    id: 'critters/butterfly',
    name: 'Butterfly',
    fps: 30,
    loop: true,
    frames: 96,
    frameSize: [128, 88],
    pivot: [64, 44],
    columns: 9,
  },
  'sword-slash': {
    id: 'melee/sword-slash',
    name: 'Sword slash',
    fps: 30,
    loop: false,
    frames: 24,
    frameSize: [136, 104],
    pivot: [44, 92],
    columns: 5,
  },
  'hit-spark': {
    id: 'impacts/hit-spark',
    name: 'Hit spark',
    fps: 30,
    loop: false,
    frames: 16,
    frameSize: [136, 80],
    pivot: [44, 64],
    columns: 4,
  },
  'heavy-landing': {
    id: 'impacts/heavy-landing',
    name: 'Heavy landing',
    fps: 30,
    loop: false,
    frames: 49,
    frameSize: [176, 80],
    pivot: [88, 60],
    columns: 5,
  },
  poof: {
    id: 'spawn/poof',
    name: 'Poof',
    fps: 30,
    loop: false,
    frames: 49,
    frameSize: [112, 92],
    pivot: [56, 80],
    columns: 7,
  },
  sunburst: {
    id: 'holy/sunburst',
    name: 'Sunburst',
    fps: 30,
    loop: true,
    frames: 120,
    frameSize: [128, 128],
    pivot: [64, 64],
    columns: 11,
  },
} as const satisfies Record<string, PixelFxMeta>;

export type PixelFxName = keyof typeof PIXEL_FX_MANIFEST;

export interface PixelFxSpriteProps {
  effect: PixelFxName;
  scale?: number;
  loop?: boolean;
  fps?: number;
  startFrame?: number;
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
  onComplete?: () => void;
}

const imageCache = new Map<PixelFxName, HTMLImageElement>();
const pendingCache = new Map<PixelFxName, Promise<HTMLImageElement>>();

function loadEffectSheet(effect: PixelFxName): Promise<HTMLImageElement> {
  const ready = imageCache.get(effect);
  if (ready) return Promise.resolve(ready);

  const existing = pendingCache.get(effect);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imageCache.set(effect, img);
      pendingCache.delete(effect);
      resolve(img);
    };
    img.onerror = (err) => {
      pendingCache.delete(effect);
      reject(err);
    };
    img.src = `/vfx/${effect}.webp`;
  });

  pendingCache.set(effect, promise);
  return promise;
}

function getSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PixelFxSprite({
  effect,
  scale = 1,
  loop,
  fps,
  startFrame = 0,
  paused = false,
  className,
  style,
  onComplete,
}: PixelFxSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const uiReducedMotion = useUi((s) => s.reducedMotion);
  const [mediaReducedMotion, setMediaReducedMotion] = useState<boolean>(getSystemReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setMediaReducedMotion(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMediaReducedMotion(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const meta = PIXEL_FX_MANIFEST[effect];
  const [frameW, frameH] = meta.frameSize;
  const shouldLoop = loop ?? meta.loop;
  const targetFps = Math.max(1, fps ?? meta.fps);
  const isReducedMotion = uiReducedMotion || mediaReducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    let rafId = 0;

    const drawFrame = (img: HTMLImageElement, frameIdx: number) => {
      const safeFrame = Math.max(0, Math.min(meta.frames - 1, frameIdx));
      const col = safeFrame % meta.columns;
      const row = Math.floor(safeFrame / meta.columns);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, frameW, frameH);
      ctx.drawImage(img, col * frameW, row * frameH, frameW, frameH, 0, 0, frameW, frameH);
    };

    void loadEffectSheet(effect)
      .then((img) => {
        if (cancelled) return;

        if (isReducedMotion || paused) {
          const representativeFrame = Math.min(meta.frames - 1, Math.floor(meta.frames * 0.35));
          drawFrame(img, representativeFrame);
          return;
        }

        const frameDurationMs = 1000 / targetFps;
        let currentFrame = ((startFrame % meta.frames) + meta.frames) % meta.frames;
        let accumulator = 0;
        let lastTime = performance.now();

        drawFrame(img, currentFrame);

        const tick = (now: number) => {
          if (cancelled) return;
          if (document.hidden) {
            lastTime = now;
            rafId = window.requestAnimationFrame(tick);
            return;
          }

          const delta = Math.min(100, Math.max(0, now - lastTime));
          lastTime = now;
          accumulator += delta;

          if (accumulator >= frameDurationMs) {
            const steps = Math.floor(accumulator / frameDurationMs);
            accumulator -= steps * frameDurationMs;
            const nextFrame = currentFrame + steps;

            if (nextFrame >= meta.frames) {
              if (shouldLoop) {
                currentFrame = nextFrame % meta.frames;
                drawFrame(img, currentFrame);
              } else {
                currentFrame = meta.frames - 1;
                drawFrame(img, currentFrame);
                onCompleteRef.current?.();
                return;
              }
            } else {
              currentFrame = nextFrame;
              drawFrame(img, currentFrame);
            }
          }

          rafId = window.requestAnimationFrame(tick);
        };

        rafId = window.requestAnimationFrame(tick);
      })
      .catch(() => {
        // Gracefully ignore missing or aborted sprite sheets in test/offline environments
      });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    effect,
    frameH,
    frameW,
    isReducedMotion,
    meta.columns,
    meta.frames,
    paused,
    shouldLoop,
    startFrame,
    targetFps,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={frameW}
      height={frameH}
      aria-hidden="true"
      className={className ? `pixel ${className}` : 'pixel'}
      style={{
        width: frameW * scale,
        height: frameH * scale,
        imageRendering: 'pixelated',
        pointerEvents: 'none',
        ...style,
      }}
    />
  );
}
