import Phaser from 'phaser';
import {
  FARM_BRIDGES,
  FARM_HEIGHT,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_WIDTH,
  FARM_WATER_RECTS,
  FARM_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  OCEAN_HEIGHT,
  OCEAN_WIDTH,
  RIVER_BRIDGE,
  pointInRect,
} from '@cozy/game-data';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';

/**
 * Checks whether coordinates lie in water bodies:
 * - Song Dong Nai (x: 1120..1536, y: 640..1024, excluding wooden pier deck)
 * - Central Plaza Fountain pool (x: 736..800, y: 480..544)
 */
function isPointInWater(x: number, y: number): boolean {
  if (x >= 1120 && x <= 1536 && y >= 640 && y <= 1024) {
    const onPier = x >= 1216 && x <= 1280 && y >= 640 && y <= 960;
    return !onPier;
  }
  if (x >= 736 && x <= 800 && y >= 480 && y <= 544) {
    return true;
  }
  return false;
}

function isPointInFarmPond(x: number, y: number): boolean {
  const inWater = FARM_WATER_RECTS.some((r) => pointInRect(x, y, r));
  if (!inWater) return false;
  return !FARM_BRIDGES.some((b) => pointInRect(x, y, b));
}

interface SplashParticle {
  img: Phaser.GameObjects.Image;
  kind: 'ripple' | 'bead' | 'bubble' | 'land';
  active: boolean;
  elapsed: number;
  duration: number;
  startY: number;
  endY: number;
  peakY: number;
  startScaleX: number;
  startScaleY: number;
  endScaleX: number;
  endScaleY: number;
  startAlpha: number;
}

export class PrecipitationSystem {
  private scene: Phaser.Scene;
  private rainStreaks: Phaser.GameObjects.Graphics | null = null;
  private wetGroundOverlay: Phaser.GameObjects.Rectangle | null = null;
  private lightningFlash: Phaser.GameObjects.Rectangle | null = null;
  private drops: { x: number; y: number; length: number; speed: number }[] = [];
  private splashTimer: Phaser.Time.TimerEvent | null = null;
  private autoLightningTimer: Phaser.Time.TimerEvent | null = null;
  private lastLightningAt = 0;
  private isFlashing = false;
  private ripplePool: SplashParticle[] = [];
  private beadPool: SplashParticle[] = [];
  private bubblePool: SplashParticle[] = [];
  private landSplashPool: SplashParticle[] = [];
  private rainCleared = true;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  init() {
    this.ensureTextures();

    const isOcean = this.scene.scene.key === 'ocean';
    const isFarm = this.scene.scene.key === 'farm';
    const isFarmValley = this.scene.scene.key === 'farm_valley';
    const mapW = isOcean ? OCEAN_WIDTH : isFarmValley ? FARM_VALLEY_WIDTH : isFarm ? FARM_WIDTH : MAP_WIDTH;
    const mapH = isOcean
      ? OCEAN_HEIGHT
      : isFarmValley
        ? FARM_VALLEY_HEIGHT
        : isFarm
          ? FARM_HEIGHT
          : MAP_HEIGHT;

    // 1. Wet ground reflection sheen overlay (NORMAL blend avoids MULTIPLY WebGL pipeline flush)
    this.wetGroundOverlay = this.scene.add
      .rectangle(0, 0, mapW, mapH, 0x0f172a)
      .setOrigin(0, 0)
      .setDepth(-4)
      .setAlpha(0)
      .setVisible(false);

    // 2. High-performance Canvas/Graphics Rain Streaks Batcher
    this.rainStreaks = this.scene.add.graphics();
    this.rainStreaks.setName('weather:rain');
    this.rainStreaks.setDepth(2900); // above props and players, below UI

    // 3. Lightning flash screen overlay (hidden when idle)
    this.lightningFlash = this.scene.add
      .rectangle(0, 0, mapW, mapH, 0xf0fdf4)
      .setOrigin(0, 0)
      .setDepth(3500)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);

    // Initialize drop pool
    const POOL_SIZE = 350;
    this.drops = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      this.drops.push({
        x: Math.random() * (mapW + 400) - 200,
        y: Math.random() * (mapH + 200) - 100,
        length: 12 + Math.random() * 10,
        speed: 480 + Math.random() * 220,
      });
    }

    // Splash ripples & water droplets during rain
    this.setupSplashes();

    // Occasional automatic lightning during thunderstorms
    this.setupAutoLightning();
  }

  private ensureTextures() {
    // 1. Expanding water ripple ring for raindrops striking river/fountain surface
    if (!this.scene.textures.exists('particle:water_ripple')) {
      const c = document.createElement('canvas');
      c.width = 28;
      c.height = 16;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(14, 8, 12, 6, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Soft inner ring
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(14, 8, 8, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      this.scene.textures.addCanvas('particle:water_ripple', c);
    }

    // 2. Water bead that splashes upward when a raindrop strikes water
    if (!this.scene.textures.exists('particle:water_bead')) {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 4;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(1, 0, 2, 1);
      ctx.fillRect(0, 1, 4, 2);
      ctx.fillRect(1, 3, 2, 1);
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(1, 1, 2, 2);
      this.scene.textures.addCanvas('particle:water_bead', c);
    }

    // 3. Floating rain bubble on water ("bong bóng mưa phập phồng")
    if (!this.scene.textures.exists('particle:rain_bubble')) {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 8;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(4, 4, 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 2, 1, 1);
      this.scene.textures.addCanvas('particle:rain_bubble', c);
    }

    // 4. Ground splash on pavement/stone
    if (!this.scene.textures.exists('particle:land_splash')) {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 8;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(6, 4, 5, 2.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      this.scene.textures.addCanvas('particle:land_splash', c);
    }
  }

  private setupSplashes() {
    this.splashTimer = this.scene.time.addEvent({
      delay: 110,
      loop: true,
      callback: () => {
        if (!this.scene.sys || !this.scene.scene.isActive()) return;
        const ui = useUi.getState();
        const weather = ui.weather;
        if (weather.precipitationMm <= 0 || ui.reducedMotion) return;

        const perfScale = ui.graphicsQuality === 'performance' ? 0.5 : 1;
        const isHeavy = weather.condition === 'thunderstorm' || weather.condition === 'heavy_rain';
        const isRain = weather.condition === 'rain';

        // 1. Water impacts on Song Dong Nai & Fountain (zero-tween numeric animation!)
        const waterCount = Math.max(1, Math.round((isHeavy ? 10 : isRain ? 6 : 2) * perfScale));
        for (let i = 0; i < waterCount; i++) {
          this.spawnWaterRainImpact(isHeavy, isRain);
        }

        // 2. Land impacts on streets & sidewalks
        const landCount = Math.max(1, Math.round((isHeavy ? 4 : isRain ? 2 : 1) * perfScale));
        const cam = this.scene.cameras.main;
        for (let i = 0; i < landCount; i++) {
          const sx = cam.worldView.x + Math.random() * cam.worldView.width;
          const sy = cam.worldView.y + Math.random() * cam.worldView.height;
          const isFarmScene = this.scene.scene.key === 'farm';
          const isValleyScene = this.scene.scene.key === 'farm_valley';
          const land =
            this.scene.scene.key === 'ocean'
              ? sy >= RIVER_BRIDGE.top && sy <= RIVER_BRIDGE.bottom
              : isValleyScene
                ? sx < FARM_VALLEY_WIDTH - 460
                : isFarmScene
                  ? !isPointInFarmPond(sx, sy)
                  : !isPointInWater(sx, sy);
          if (land) {
            this.spawnLandSplash(sx, sy);
          }
        }
      },
    });
  }

  private acquireParticle(
    pool: SplashParticle[],
    cap: number,
    key: string,
    kind: SplashParticle['kind'],
    fixedDepth: number,
  ): SplashParticle | null {
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i]!.active) return pool[i]!;
    }
    if (pool.length >= cap) return null;
    const img = this.scene.add.image(0, 0, key).setOrigin(0.5, 0.5).setDepth(fixedDepth).setVisible(false);
    const p: SplashParticle = {
      img,
      kind,
      active: false,
      elapsed: 0,
      duration: 250,
      startY: 0,
      endY: 0,
      peakY: 0,
      startScaleX: 1,
      startScaleY: 1,
      endScaleX: 1,
      endScaleY: 1,
      startAlpha: 1,
    };
    pool.push(p);
    return p;
  }

  /**
   * Spawns zero-tween rain ripples, upward water droplet beads, and floating rain bubbles
   * directly into pre-allocated pools (0 Phaser Tween allocations, 0 scene depthSort calls).
   */
  private spawnWaterRainImpact(isHeavy: boolean, isRain: boolean) {
    const cam = this.scene.cameras.main;

    let wx: number;
    let wy: number;

    if (this.scene.scene.key === 'ocean') {
      wx = cam.worldView.x + Math.random() * cam.worldView.width;
      wy = cam.worldView.y + Math.random() * cam.worldView.height;
      if (wy >= RIVER_BRIDGE.top && wy <= RIVER_BRIDGE.bottom) return;
    } else if (this.scene.scene.key === 'farm') {
      const useBrook = FARM_WATER_RECTS.length > 1 && Math.random() < 0.22;
      const waterRect = useBrook ? FARM_WATER_RECTS[1]! : FARM_WATER_RECTS[0]!;
      const padX = Math.min(20, waterRect.w * 0.15);
      const padY = Math.min(20, waterRect.h * 0.15);
      wx = waterRect.x + padX + Math.random() * Math.max(8, waterRect.w - padX * 2);
      wy = waterRect.y + padY + Math.random() * Math.max(8, waterRect.h - padY * 2);
      if (FARM_BRIDGES.some((b) => pointInRect(wx, wy, b))) return;
    } else {
      const inFountain = Math.random() < 0.2;
      if (inFountain) {
        wx = 740 + Math.random() * 56;
        wy = 484 + Math.random() * 54;
      } else {
        wx = 1124 + Math.random() * 406;
        wy = 644 + Math.random() * 372;
        if (wx >= 1216 && wx <= 1280 && wy >= 640 && wy <= 960) return;
      }
    }

    if (
      wx < cam.worldView.x - 40 ||
      wx > cam.worldView.x + cam.worldView.width + 40 ||
      wy < cam.worldView.y - 40 ||
      wy > cam.worldView.y + cam.worldView.height + 40
    ) {
      return;
    }

    // 1. Expanding water ripple
    const ripple = this.acquireParticle(this.ripplePool, 36, 'particle:water_ripple', 'ripple', -7);
    if (ripple) {
      ripple.active = true;
      ripple.elapsed = 0;
      ripple.duration = 340 + Math.random() * 120;
      ripple.startScaleX = 0.2;
      ripple.startScaleY = 0.2;
      ripple.endScaleX = 1.25 + Math.random() * 0.35;
      ripple.endScaleY = 0.75 + Math.random() * 0.25;
      ripple.startAlpha = 0.85;
      ripple.img.setPosition(wx, wy).setScale(0.2, 0.2).setAlpha(0.85).setVisible(true);
    }

    // 2. Bouncing water droplet bead
    if (isRain || isHeavy) {
      const bead = this.acquireParticle(this.beadPool, 28, 'particle:water_bead', 'bead', -6);
      if (bead) {
        const bx = wx + (Math.random() * 4 - 2);
        bead.active = true;
        bead.elapsed = 0;
        bead.duration = 190;
        bead.startY = wy;
        bead.peakY = wy - (4 + Math.random() * 6);
        bead.endY = wy + 1;
        bead.startAlpha = 0.9;
        bead.img.setPosition(bx, wy).setScale(0.85).setAlpha(0.9).setVisible(true);
      }
    }

    // 3. Floating rain bubble
    if (isHeavy && Math.random() < 0.28) {
      const bubble = this.acquireParticle(this.bubblePool, 16, 'particle:rain_bubble', 'bubble', -6);
      if (bubble) {
        const bx = wx + (Math.random() * 6 - 3);
        const by = wy + (Math.random() * 4 - 2);
        const sc = 0.75 + Math.random() * 0.35;
        bubble.active = true;
        bubble.elapsed = 0;
        bubble.duration = 400 + Math.random() * 250;
        bubble.startY = by;
        bubble.endY = by + 2;
        bubble.startAlpha = 0.8;
        bubble.img.setPosition(bx, by).setScale(sc).setAlpha(0.8).setVisible(true);
      }
    }
  }

  private spawnLandSplash(sx: number, sy: number) {
    // Fixed ground-splash depth avoids triggering full-scene DisplayList.depthSort() on every raindrop!
    const fixedDepth = this.scene.scene.key === 'ocean' ? 1130 : -3;
    const splash = this.acquireParticle(this.landSplashPool, 24, 'particle:land_splash', 'land', fixedDepth);
    if (!splash) return;
    splash.active = true;
    splash.elapsed = 0;
    splash.duration = 200;
    splash.startScaleX = 0.35;
    splash.startScaleY = 0.35;
    splash.endScaleX = 1.15;
    splash.endScaleY = 0.95;
    splash.startAlpha = 0.65;
    splash.img.setPosition(sx, sy).setScale(0.35, 0.35).setAlpha(0.65).setVisible(true);
  }

  private stepSplashPool(pool: SplashParticle[], dtMs: number) {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]!;
      if (!p.active) continue;
      p.elapsed += dtMs;
      const t = p.elapsed / p.duration;
      if (t >= 1) {
        p.active = false;
        p.img.setVisible(false);
        continue;
      }
      if (p.kind === 'ripple' || p.kind === 'land') {
        const inv = 1 - t;
        const ease = 1 - inv * inv * (p.kind === 'ripple' ? inv : 1);
        p.img.setScale(
          p.startScaleX + (p.endScaleX - p.startScaleX) * ease,
          p.startScaleY + (p.endScaleY - p.startScaleY) * ease,
        );
        p.img.alpha = p.startAlpha * (1 - ease);
      } else if (p.kind === 'bead') {
        if (t < 0.48) {
          const u = t / 0.48;
          const ease = 1 - (1 - u) * (1 - u);
          p.img.y = p.startY + (p.peakY - p.startY) * ease;
        } else {
          const u = (t - 0.48) / 0.52;
          const ease = u * u;
          p.img.y = p.peakY + (p.endY - p.peakY) * ease;
          p.img.alpha = p.startAlpha * (1 - ease);
        }
      } else {
        p.img.y = p.startY + (p.endY - p.startY) * t;
        p.img.alpha = p.startAlpha * (1 - t);
      }
    }
  }

  private setupAutoLightning() {
    this.autoLightningTimer = this.scene.time.addEvent({
      delay: 11000 + Math.random() * 8000,
      loop: true,
      callback: () => {
        if (!this.scene.sys || !this.scene.scene.isActive()) return;
        const weather = useUi.getState().weather;
        if (weather.condition === 'thunderstorm') {
          this.triggerLightningStrike();
        }
      },
    });
  }

  /**
   * Fires a dramatic lightning flash + rolling thunder sound.
   * Can be triggered automatically in thunderstorms or on-demand by Admin test button.
   */
  public triggerLightningStrike() {
    if (this.isFlashing || !this.lightningFlash) return;
    this.isFlashing = true;
    this.lightningFlash.setVisible(true);
    play('thunder');

    // Double flash sequence (classic atmospheric lightning strike)
    this.scene.tweens.chain({
      targets: this.lightningFlash,
      tweens: [
        {
          alpha: 0.95,
          duration: 40,
          ease: 'Linear',
        },
        {
          alpha: 0.15,
          duration: 50,
          ease: 'Linear',
        },
        {
          alpha: 0.85,
          duration: 35,
          ease: 'Linear',
        },
        {
          alpha: 0,
          duration: 380,
          ease: 'Quad.easeOut',
        },
      ],
      onComplete: () => {
        this.isFlashing = false;
        this.lightningFlash?.setVisible(false);
      },
    });
  }

  update(_time: number, delta: number) {
    const ui = useUi.getState();
    const weather = ui.weather;
    const reducedMotion = ui.reducedMotion;

    // Step zero-tween pooled splash particles
    this.stepSplashPool(this.ripplePool, delta);
    this.stepSplashPool(this.beadPool, delta);
    this.stepSplashPool(this.bubblePool, delta);
    this.stepSplashPool(this.landSplashPool, delta);

    // 1. Check for Admin manual lightning trigger
    const adminLightningAt = weather.lightningTriggeredAt ?? 0;
    if (adminLightningAt > this.lastLightningAt) {
      this.lastLightningAt = adminLightningAt;
      this.triggerLightningStrike();
    }

    // 2. Wet Ground Overlay (hide when dry to avoid full-map overdraw)
    if (this.wetGroundOverlay) {
      const targetWetAlpha =
        weather.precipitationMm > 10
          ? 0.24
          : weather.precipitationMm > 2
            ? 0.14
            : weather.precipitationMm > 0
              ? 0.08
              : 0;
      const curWet = this.wetGroundOverlay.alpha;
      const nextWet =
        Math.abs(targetWetAlpha - curWet) < 0.002
          ? targetWetAlpha
          : Phaser.Math.Linear(curWet, targetWetAlpha, 0.04);
      if (nextWet !== curWet) this.wetGroundOverlay.alpha = nextWet;
      const showWet = nextWet >= 0.004;
      if (this.wetGroundOverlay.visible !== showWet) this.wetGroundOverlay.setVisible(showWet);
    }

    // 3. Rain Streaks Single-Batch Rendering (1 beginPath + N segments + 1 strokePath)
    if (!this.rainStreaks) return;

    const precip = weather.precipitationMm;
    if (precip <= 0 || reducedMotion) {
      if (!this.rainCleared) {
        this.rainStreaks.clear();
        this.rainCleared = true;
      }
      return;
    }
    this.rainStreaks.clear();
    this.rainCleared = false;

    // Scale drop count smoothly under 'performance' graphics mode
    const qualityScale = useUi.getState().graphicsQuality === 'performance' ? 0.55 : 1;
    const baseCount =
      weather.condition === 'thunderstorm'
        ? 340
        : weather.condition === 'heavy_rain'
          ? 260
          : weather.condition === 'rain'
            ? 150
            : 50;
    const activeCount = Math.max(24, Math.round(baseCount * qualityScale));

    // Wind influence on slant angle
    const windKmh = weather.windSpeedKmh;
    const slantX = Math.min(18, Math.max(-18, (windKmh / 20) * 12));
    const slantOffset = slantX * 0.7;
    const dtSeconds = delta / 1000;

    this.rainStreaks.lineStyle(
      1.2,
      0xdbeafe,
      weather.condition === 'heavy_rain' || weather.condition === 'thunderstorm' ? 0.6 : 0.45,
    );

    const cam = this.scene.cameras.main;
    const viewLeft = cam.worldView.x - 100;
    const viewRight = cam.worldView.x + cam.worldView.width + 100;
    const viewTop = cam.worldView.y - 100;
    const viewBottom = cam.worldView.y + cam.worldView.height + 100;
    const viewW = viewRight - viewLeft;

    this.rainStreaks.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i]!;
      d.y += d.speed * dtSeconds;
      d.x += slantX * 35 * dtSeconds;

      // Wrap around viewport
      if (d.y > viewBottom) {
        d.y = viewTop;
        d.x = viewLeft + Math.random() * viewW;
      }
      if (d.x > viewRight) {
        d.x = viewLeft;
      } else if (d.x < viewLeft) {
        d.x = viewRight;
      }

      this.rainStreaks.moveTo(d.x, d.y);
      this.rainStreaks.lineTo(d.x - slantOffset, d.y - d.length);
    }
    this.rainStreaks.strokePath();
  }

  cleanup() {
    this.splashTimer?.destroy();
    this.splashTimer = null;
    this.autoLightningTimer?.destroy();
    this.autoLightningTimer = null;
    this.rainStreaks?.destroy();
    this.rainStreaks = null;
    this.wetGroundOverlay?.destroy();
    this.wetGroundOverlay = null;
    this.lightningFlash?.destroy();
    this.lightningFlash = null;
    this.ripplePool.forEach((p) => p.img.destroy());
    this.ripplePool = [];
    this.beadPool.forEach((p) => p.img.destroy());
    this.beadPool = [];
    this.bubblePool.forEach((p) => p.img.destroy());
    this.bubblePool = [];
    this.landSplashPool.forEach((p) => p.img.destroy());
    this.landSplashPool = [];
    this.drops = [];
  }
}
