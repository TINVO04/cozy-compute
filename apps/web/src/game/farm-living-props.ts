import {
  FARM_BEEHIVE_SLOTS,
  FARM_GARDEN,
  FARM_POIS,
  FARM_VALLEY_BOAT_BERTHS,
  FARM_VALLEY_SCENERY,
  FARM_VALLEY_WATER_RECTS,
  FARM_WATER_RECTS,
  TILE,
  type FarmMapKind,
} from '@cozy/game-data';
import Phaser from 'phaser';
import { useUi } from '../lib/store';

export interface WaterPondConfig {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ChimneyConfig {
  x: number;
  y: number;
  kind?: 'home' | 'shop' | 'artisan';
}

interface AmbientButterfly {
  baseX: number;
  baseY: number;
  phase: number;
  sprite: Phaser.GameObjects.Image;
}

interface AmbientFirefly {
  baseX: number;
  baseY: number;
  phase: number;
  radius: number;
  sprite: Phaser.GameObjects.Image;
}

export class FarmLivingPropsSystem {
  private scene: Phaser.Scene;
  private mapKind: FarmMapKind = 'farm';
  private waterGraphics: Phaser.GameObjects.Graphics | null = null;
  private swimmingFish: Phaser.GameObjects.Graphics | null = null;
  private smokeTimer: Phaser.Time.TimerEvent | null = null;
  private leafTimer: Phaser.Time.TimerEvent | null = null;
  private sunMoteTimer: Phaser.Time.TimerEvent | null = null;
  private sparkleTimer: Phaser.Time.TimerEvent | null = null;
  private ambientMotes = new Set<Phaser.GameObjects.Image>();
  private fishProgress = 0;
  private waterRedrawAccMs = 50;
  private flightTime = 0;
  private trees: Phaser.GameObjects.Sprite[] = [];
  private treeTweens: Phaser.Tweens.Tween[] = [];
  private lastPerfTreesPaused: boolean | null = null;
  private butterflies: AmbientButterfly[] = [];
  private fireflies: AmbientFirefly[] = [];
  private beeSwarms: Phaser.GameObjects.Sprite[] = [];
  private waterwheel: Phaser.GameObjects.Sprite | null = null;
  private windmillSails: Phaser.GameObjects.Image | null = null;
  private aeratorTier = 0;
  private artisanActive = false;
  private pond: WaterPondConfig = FARM_WATER_RECTS[0] ?? FARM_POIS.aquaculture_pond;
  private chimneys: ChimneyConfig[] = [
    // Farmhouse right brick chimney
    { x: 9.7 * TILE, y: 2.8 * TILE, kind: 'home' },
    // Bác Sáu Shop chimney
    { x: 23.8 * TILE, y: 4.1 * TILE, kind: 'shop' },
    // Artisan Workshop brick kiln chimney
    { x: 42.3 * TILE, y: 4.2 * TILE, kind: 'artisan' },
  ];

  constructor(scene: Phaser.Scene, mapKind: FarmMapKind = 'farm') {
    this.scene = scene;
    this.mapKind = mapKind;
    if (mapKind === 'farm_valley') {
      this.pond = FARM_VALLEY_WATER_RECTS[0] ?? { x: 40 * TILE, y: 0, w: 16 * TILE, h: 40 * TILE };
      this.chimneys = [
        // Helper Lodge (NHÀ NHÂN CÔNG) right brick chimney
        { x: 22.3 * TILE, y: 3.1 * TILE, kind: 'home' },
      ];
    }
  }

  private ensureMicroTextures(): void {
    if (!this.scene.textures.exists('farm:px:smoke')) {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 12;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = 'rgba(244, 240, 232, 0.72)';
      ctx.fillRect(2, 2, 8, 8);
      ctx.fillRect(4, 0, 4, 12);
      ctx.fillRect(0, 4, 12, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(4, 2, 4, 4);
      this.scene.textures.addCanvas('farm:px:smoke', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:glint')) {
      const c = document.createElement('canvas');
      c.width = 10;
      c.height = 10;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#a9e8e0';
      ctx.fillRect(4, 0, 2, 10);
      ctx.fillRect(0, 4, 10, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 4, 2, 2);
      this.scene.textures.addCanvas('farm:px:glint', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:leaf')) {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 6;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#8ec263';
      ctx.fillRect(2, 0, 4, 4);
      ctx.fillRect(0, 2, 8, 2);
      ctx.fillStyle = '#b8d97c';
      ctx.fillRect(2, 0, 2, 2);
      this.scene.textures.addCanvas('farm:px:leaf', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:petal')) {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 6;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#f7c1ce';
      ctx.fillRect(2, 0, 4, 4);
      ctx.fillRect(0, 2, 8, 2);
      ctx.fillStyle = '#ffe8ec';
      ctx.fillRect(2, 0, 2, 2);
      this.scene.textures.addCanvas('farm:px:petal', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:butterfly')) {
      const c = document.createElement('canvas');
      c.width = 14;
      c.height = 10;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#d48261';
      ctx.fillRect(0, 2, 6, 6);
      ctx.fillRect(8, 2, 6, 6);
      ctx.fillStyle = '#fce083';
      ctx.fillRect(2, 2, 4, 4);
      ctx.fillRect(8, 2, 4, 4);
      ctx.fillStyle = '#473328';
      ctx.fillRect(6, 2, 2, 6);
      this.scene.textures.addCanvas('farm:px:butterfly', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:firefly')) {
      const c = document.createElement('canvas');
      c.width = 10;
      c.height = 10;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = 'rgba(252, 224, 131, 0.35)';
      ctx.fillRect(0, 2, 10, 6);
      ctx.fillRect(2, 0, 6, 10);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(2, 2, 6, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 4, 2, 2);
      this.scene.textures.addCanvas('farm:px:firefly', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    if (!this.scene.textures.exists('farm:px:sunmote')) {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 8;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.32)';
      ctx.fillRect(2, 0, 4, 8);
      ctx.fillRect(0, 2, 8, 4);
      ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
      ctx.fillRect(2, 2, 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 3, 2, 2);
      this.scene.textures.addCanvas('farm:px:sunmote', c)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }
  }

  init(pondConfig?: WaterPondConfig): void {
    if (pondConfig) this.pond = pondConfig;
    this.ensureMicroTextures();
    this.initWaterSurface();
    if (this.mapKind === 'farm') {
      this.initWaterwheel();
    }
    this.initChimneySmoke();
    this.initDriftingLeaves();
    this.initDaylightSunMotes();
    this.initAmbientCritters();
  }

  setWindmillSails(sails: Phaser.GameObjects.Image | null): void {
    this.windmillSails = sails;
  }

  setAeratorTier(tier: number): void {
    this.aeratorTier = Math.max(0, tier);
    if (!this.waterwheel || !this.waterwheel.active) return;
    // Authentic state: hide waterwheel aerator when tier 0 (not yet built!)
    const built = this.aeratorTier > 0;
    this.waterwheel.setVisible(built);
    if (!built) {
      this.waterwheel.stop();
      return;
    }
    if (useUi.getState().reducedMotion) return;
    const rate = tier >= 2 ? 12 : 8;
    if (this.scene.anims.exists('farm:waterwheel:spin')) {
      if (!this.waterwheel.anims.isPlaying) this.waterwheel.play('farm:waterwheel:spin');
      this.waterwheel.anims.timeScale = rate / 6;
    }
  }

  setArtisanActive(active: boolean): void {
    this.artisanActive = active;
  }

  syncBeeSwarms(activeSlotIndices: number[]): void {
    for (const s of this.beeSwarms) s.destroy();
    this.beeSwarms = [];
    if (this.mapKind !== 'farm' || !this.scene.textures.exists('farm:livestock:bees')) return;
    const reduced = useUi.getState().reducedMotion;

    for (const idx of activeSlotIndices) {
      const slot = FARM_BEEHIVE_SLOTS[idx];
      if (!slot) continue;
      const swarm = this.scene.add
        .sprite(Math.round(slot.x), Math.round(slot.y - 34), 'farm:livestock:bees', 0)
        .setOrigin(0.5)
        .setScale(0.55)
        .setDepth(slot.y + 18);
      if (!reduced && this.scene.anims.exists('farm:bees:loop')) {
        swarm.play('farm:bees:loop');
      }
      this.beeSwarms.push(swarm);
    }
  }

  private initWaterSurface(): void {
    this.waterGraphics = this.scene.add.graphics().setDepth(-14);
    this.swimmingFish = this.scene.add.graphics().setDepth(-13);
    this.sparkleTimer = this.scene.time.addEvent({
      delay: this.mapKind === 'farm_valley' ? 360 : 520,
      loop: true,
      callback: () => this.spawnWaterSparkle(),
    });
  }

  private initWaterwheel(): void {
    if (!this.scene.textures.exists('farm:waterwheel_aerator')) return;
    if (!this.scene.anims.exists('farm:waterwheel:spin')) {
      this.scene.anims.create({
        key: 'farm:waterwheel:spin',
        frames: this.scene.anims.generateFrameNumbers('farm:waterwheel_aerator', { start: 0, end: 3 }),
        frameRate: 6,
        repeat: -1,
      });
    }
    const wx = Math.round(this.pond.x + this.pond.w * 0.24);
    const wy = Math.round(this.pond.y + this.pond.h * 0.64);
    this.waterwheel = this.scene.add
      .sprite(wx, wy, 'farm:waterwheel_aerator', 0)
      .setOrigin(0.5, 0.5)
      .setDepth(-7)
      .setVisible(this.aeratorTier > 0)
      .setName('farm:estate:waterwheel');
    this.setAeratorTier(this.aeratorTier);
  }

  private spawnWaterSparkle(): void {
    const ui = useUi.getState();
    if (!this.scene.sys?.isActive() || ui.reducedMotion) return;
    if (ui.graphicsQuality === 'performance' && Math.random() < 0.7) return;
    const onBrook = this.mapKind === 'farm' && Math.random() < 0.25 && FARM_WATER_RECTS.length > 1;
    const rect = onBrook ? FARM_WATER_RECTS[1]! : this.pond;
    const padX = Math.min(28, rect.w * 0.15);
    const padY = Math.min(24, rect.h * 0.1);
    const px = rect.x + padX + Math.random() * Math.max(4, rect.w - padX * 2);
    const py = rect.y + padY + Math.random() * Math.max(4, rect.h - padY * 2);

    const glint = this.scene.add
      .image(Math.round(px), Math.round(py), 'farm:px:glint')
      .setOrigin(0.5)
      .setAlpha(0)
      .setScale(0.5)
      .setDepth(-11);

    this.scene.tweens.add({
      targets: glint,
      alpha: { from: 0, to: 0.9 },
      scale: { from: 0.5, to: 1.0 },
      duration: 540,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        if (glint.active) glint.destroy();
      },
    });
  }

  private initChimneySmoke(): void {
    this.smokeTimer = this.scene.time.addEvent({
      delay: 1150,
      loop: true,
      callback: () => {
        for (const ch of this.chimneys) {
          this.spawnSmokePuff(ch.x, ch.y, ch.kind === 'artisan' && this.artisanActive);
        }
      },
    });
  }

  private spawnSmokePuff(x: number, y: number, warmBoost = false): void {
    const ui = useUi.getState();
    if (!this.scene.sys?.isActive() || ui.reducedMotion) return;
    if (ui.graphicsQuality === 'performance' && Math.random() < 0.7) return;
    const weather = ui.weather;
    const windKmh = weather?.windSpeedKmh ?? 12;
    const windDir = ((weather?.windDirectionDeg ?? 190) * Math.PI) / 180;
    const driftX = Math.cos(windDir) * Math.min(54, windKmh * 1.6);

    const puff = this.scene.add
      .image(Math.round(x), Math.round(y), 'farm:px:smoke')
      .setOrigin(0.5)
      .setDepth(2320)
      .setAlpha(warmBoost ? 0.72 : 0.48)
      .setScale(0.75);
    if (warmBoost) puff.setTint(0xfef3c7);

    this.scene.tweens.add({
      targets: puff,
      x: puff.x + driftX,
      y: puff.y - (38 + Math.random() * 18),
      scale: { from: 0.75, to: 2.1 },
      alpha: { from: warmBoost ? 0.7 : 0.45, to: 0 },
      duration: 2100 + Math.random() * 450,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (puff.active) puff.destroy();
      },
    });
  }

  private initDriftingLeaves(): void {
    this.leafTimer = this.scene.time.addEvent({
      delay: this.mapKind === 'farm_valley' ? 1400 : 2600,
      loop: true,
      callback: () => this.spawnDriftingLeaf(),
    });
  }

  private spawnDriftingLeaf(): void {
    const ui = useUi.getState();
    if (!this.scene.sys?.isActive() || ui.reducedMotion) return;
    if (ui.graphicsQuality === 'performance' && Math.random() < 0.7) return;
    const trees = this.mapKind === 'farm_valley' ? FARM_VALLEY_SCENERY.trees : FARM_GARDEN.trees;
    const tree = trees[Math.floor(Math.random() * trees.length)];
    if (!tree) return;
    const startX = tree[0] * TILE + (Math.random() - 0.5) * 32;
    const startY = tree[1] * TILE - 56;
    const weather = ui.weather;
    const windKmh = weather?.windSpeedKmh ?? 12;

    const isValley = this.mapKind === 'farm_valley';
    const texKey = isValley ? 'farm:px:petal' : 'farm:px:leaf';
    const tints = isValley
      ? [0xf7c1ce, 0xffe8ec, 0xe2d0f7, 0xfce083]
      : [0x8ec263, 0xb8d97c, 0xf7c1ce, 0xfce083];
    const leaf = this.scene.add
      .image(Math.round(startX), Math.round(startY), texKey)
      .setDepth(2310)
      .setTint(tints[Math.floor(Math.random() * tints.length)]!)
      .setAlpha(0.9);

    this.scene.tweens.add({
      targets: leaf,
      x: startX + windKmh * 4.2 + (isValley ? 26 : 0),
      y: startY + 52 + Math.random() * 28,
      angle: 220,
      alpha: { from: 0.9, to: 0 },
      duration: 3200,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        if (leaf.active) leaf.destroy();
      },
    });
  }

  private initDaylightSunMotes(): void {
    this.sunMoteTimer = this.scene.time.addEvent({
      delay: this.mapKind === 'farm_valley' ? 980 : 1320,
      loop: true,
      callback: () => this.spawnDaylightSunMote(),
    });
  }

  private spawnDaylightSunMote(): void {
    const ui = useUi.getState();
    if (!this.scene.sys?.isActive() || ui.reducedMotion) return;
    if (ui.graphicsQuality === 'performance' && Math.random() < 0.7) return;
    if (this.ambientMotes.size >= 14) return;
    const weather = ui.weather;
    const solarHour = weather?.solarHour ?? 10;
    const isClearDaylight =
      solarHour >= 6.5 &&
      solarHour < 17.5 &&
      (weather?.precipitationMm ?? 0) < 0.5 &&
      weather?.condition !== 'rain' &&
      weather?.condition !== 'thunderstorm';
    if (!isClearDaylight) return;

    const cam = this.scene.cameras?.main;
    const vw = cam && cam.worldView.width > 0 ? cam.worldView : null;
    const baseW = this.mapKind === 'farm_valley' ? 56 * TILE : 64 * TILE;
    const baseH = this.mapKind === 'farm_valley' ? 40 * TILE : 44 * TILE;
    const startX = vw ? vw.x + 24 + Math.random() * Math.max(64, vw.width - 48) : Math.random() * baseW;
    const startY = vw ? vw.y + 24 + Math.random() * Math.max(64, vw.height - 48) : Math.random() * baseH;

    const isValley = this.mapKind === 'farm_valley';
    const isPetal = Math.random() < (isValley ? 0.55 : 0.28);
    const windKmh = weather?.windSpeedKmh ?? 10;
    const mote = this.scene.add
      .image(Math.round(startX), Math.round(startY), isPetal ? 'farm:px:petal' : 'farm:px:sunmote')
      .setOrigin(0.5)
      .setDepth(isPetal ? 2315 : 2318)
      .setAlpha(0)
      .setScale(isPetal ? 0.85 : 0.72 + Math.random() * 0.45);

    if (isPetal) {
      const petalTints = isValley ? [0xf9a8d4, 0xfde68a, 0xddd6fe, 0xffedd5] : [0xfbcfe8, 0xfef3c7, 0xd9f99d];
      mote.setTint(petalTints[Math.floor(Math.random() * petalTints.length)]!);
    } else {
      mote.setBlendMode(Phaser.BlendModes.ADD);
    }

    this.ambientMotes.add(mote);
    const driftX = (isPetal ? 28 + windKmh * 2.4 : 14 + windKmh * 1.2) * (Math.random() > 0.2 ? 1 : -1);
    const driftY = isPetal ? 26 + Math.random() * 24 : -(14 + Math.random() * 18);
    const duration = 3200 + Math.random() * 1100;

    this.scene.tweens.add({
      targets: mote,
      x: startX + driftX,
      y: startY + driftY,
      angle: isPetal ? 140 + Math.random() * 120 : 0,
      duration,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.ambientMotes.delete(mote);
        if (mote.active) mote.destroy();
      },
    });
    this.scene.tweens.add({
      targets: mote,
      alpha: isPetal ? 0.78 : 0.52,
      duration: Math.round(duration * 0.42),
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }

  private initAmbientCritters(): void {
    const butterflySpots: [number, number][] =
      this.mapKind === 'farm_valley'
        ? [
            [8 * TILE, 23 * TILE],
            [11 * TILE, 25 * TILE],
            [25 * TILE, 23 * TILE],
            [28 * TILE, 25 * TILE],
            [17.5 * TILE, 32 * TILE],
            [30 * TILE, 7 * TILE],
            [17.5 * TILE, 17 * TILE],
          ]
        : [
            [13 * TILE, 8 * TILE],
            [21 * TILE, 14 * TILE],
            [47 * TILE, 21 * TILE],
            [40 * TILE, 32 * TILE],
            [57 * TILE, 25 * TILE],
            [58 * TILE, 37 * TILE],
            [10 * TILE, 19 * TILE],
          ];
    this.butterflies = butterflySpots.map(([x, y], i) => ({
      baseX: x,
      baseY: y,
      phase: i * 1.7,
      sprite: this.scene.add
        .image(x, y, 'farm:px:butterfly')
        .setDepth(y + 40)
        .setName(`${this.mapKind}:estate:butterfly:${i}`),
    }));

    const fireflySpots: [number, number, number][] =
      this.mapKind === 'farm_valley'
        ? [
            [9 * TILE, 23 * TILE, 38],
            [26 * TILE, 23 * TILE, 38],
            [17.5 * TILE, 33 * TILE, 42],
            [38 * TILE, 12 * TILE, 34],
            [38 * TILE, 20 * TILE, 34],
            [38 * TILE, 28 * TILE, 34],
            [43 * TILE, 16 * TILE, 40],
            [43 * TILE, 24 * TILE, 40],
            [30 * TILE, 8 * TILE, 30],
          ]
        : [
            [52 * TILE, 8 * TILE, 42],
            [56 * TILE, 10 * TILE, 36],
            [52 * TILE, 24 * TILE, 30],
            [58 * TILE, 28 * TILE, 38],
            [58 * TILE, 38 * TILE, 34],
            [37 * TILE, 29 * TILE, 40],
            [47 * TILE, 21 * TILE, 28],
            [9 * TILE, 11 * TILE, 30],
          ];
    this.fireflies = fireflySpots.map(([x, y, radius], i) => ({
      baseX: x,
      baseY: y,
      radius,
      phase: i * 2.1,
      sprite: this.scene.add
        .image(x, y, 'farm:px:firefly')
        .setDepth(2720)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0),
    }));
  }

  registerTree(treeSprite: Phaser.GameObjects.Sprite): void {
    this.trees.push(treeSprite);
    const ui = useUi.getState();
    if (ui.reducedMotion) return;
    treeSprite.setOrigin(0.5, 1.0);
    const tw = this.scene.tweens.add({
      targets: treeSprite,
      angle: { from: -1.1, to: 1.1 },
      duration: 2800 + Math.random() * 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    if (ui.graphicsQuality === 'performance') {
      tw.pause();
    }
    this.treeTweens.push(tw);
  }

  update(time: number, delta: number): void {
    if (!this.scene.sys?.isActive()) return;
    const { reducedMotion, weather, graphicsQuality } = useUi.getState();
    const isPerf = graphicsQuality === 'performance';
    const step = Math.min(delta, 50);

    // Pause tree sway tweens in performance mode or reducedMotion
    const pauseTrees = isPerf || reducedMotion;
    if (this.lastPerfTreesPaused !== pauseTrees) {
      this.lastPerfTreesPaused = pauseTrees;
      for (let i = 0; i < this.treeTweens.length; i++) {
        const tw = this.treeTweens[i]!;
        if (pauseTrees) {
          if (!tw.isPaused()) tw.pause();
        } else if (tw.isPaused()) {
          tw.resume();
        }
      }
    }

    // Windmill sails rotation (modulated by live wind speed; pauses on reducedMotion)
    if (this.windmillSails && this.windmillSails.active && !reducedMotion) {
      const windFactor = Math.max(0.5, (weather?.windSpeedKmh ?? 12) / 14);
      this.windmillSails.angle += step * 0.012 * windFactor;
    }

    // Daylight butterflies vs dusk/night fireflies
    const solarHour = weather?.solarHour ?? 10;
    const daylight = solarHour >= 6 && solarHour < 18 && (weather?.precipitationMm ?? 0) < 1;
    const nightGlow = solarHour < 6 || solarHour >= 18;

    if (!reducedMotion) {
      this.flightTime += step * 0.001;
    }

    for (const b of this.butterflies) {
      b.sprite.setVisible(daylight);
      if (daylight && !reducedMotion) {
        const p = this.flightTime + b.phase;
        b.sprite.setPosition(
          Math.round(b.baseX + Math.sin(p * 0.85) * 26),
          Math.round(b.baseY + Math.cos(p * 1.35) * 12),
        );
        b.sprite.setScale(0.55 + Math.abs(Math.sin(p * 9.5)) * 0.45, 1);
      }
    }

    for (const f of this.fireflies) {
      f.sprite.setVisible(nightGlow);
      if (nightGlow) {
        const p = this.flightTime + f.phase;
        if (!reducedMotion) {
          f.sprite.setPosition(
            Math.round(f.baseX + Math.sin(p * 0.6) * f.radius),
            Math.round(f.baseY + Math.cos(p * 0.9) * (f.radius * 0.6)),
          );
        }
        f.sprite.setAlpha(0.35 + 0.55 * (0.5 + 0.5 * Math.sin(p * 3.1)));
      }
    }

    if (reducedMotion || !this.waterGraphics) return;

    // Throttle water ripple & swimming fish Graphics redraws to 20Hz (11Hz in performance) + skip off-screen.
    this.waterRedrawAccMs += step;
    if (this.waterRedrawAccMs < (isPerf ? 90 : 50)) return;
    const waterStep = this.waterRedrawAccMs;
    this.waterRedrawAccMs = 0;

    const cam = this.scene.cameras?.main;
    const { x, y, w, h } = this.pond;
    if (cam && cam.worldView.width > 0) {
      const vw = cam.worldView;
      const visible =
        x + w >= vw.x - 48 && x <= vw.x + vw.width + 48 && y + h >= vw.y - 48 && y <= vw.y + vw.height + 48;
      if (!visible) {
        if (this.waterGraphics.visible) this.waterGraphics.setVisible(false);
        if (this.swimmingFish?.visible) this.swimmingFish.setVisible(false);
        return;
      }
    }
    if (!this.waterGraphics.visible) this.waterGraphics.setVisible(true);
    if (this.swimmingFish && !this.swimmingFish.visible) this.swimmingFish.setVisible(true);

    // Gentle pond/river ripple highlights & swimming koi/river fish shadows
    this.waterGraphics.clear();
    const t = time * 0.002;
    const rowStep = this.mapKind === 'farm_valley' ? 76 : 56;
    const rowCount = this.mapKind === 'farm_valley' ? 15 : 4;
    for (let row = 0; row < rowCount; row++) {
      const lineY = y + 36 + row * rowStep;
      if (lineY > y + h - 24) continue;
      this.waterGraphics.lineStyle(2, 0xe8faf5, 0.22);
      this.waterGraphics.beginPath();
      const startX = x + 36;
      const endX = x + w - 28;
      for (let px = startX; px <= endX; px += 12) {
        const offset = Math.sin(t * 1.4 + px * 0.03 + row * 1.2) * 2;
        if (Math.floor((px - startX) / 12) % 5 < 2) {
          this.waterGraphics.moveTo(px, lineY + offset);
          this.waterGraphics.lineTo(px + 8, lineY + offset);
        }
      }
      this.waterGraphics.strokePath();
    }

    // Soft animated water-lily wake ripples around the 3 Floating Market boats in Flower Valley
    if (this.mapKind === 'farm_valley') {
      const rippleTime = time * 0.00038;
      for (const berth of FARM_VALLEY_BOAT_BERTHS) {
        const bx = berth.boatAnchor.x;
        const by = berth.boatAnchor.y + 16;
        if (
          cam &&
          cam.worldView.width > 0 &&
          (bx + 110 < cam.worldView.x ||
            bx - 110 > cam.worldView.x + cam.worldView.width ||
            by + 48 < cam.worldView.y ||
            by - 48 > cam.worldView.y + cam.worldView.height)
        ) {
          continue;
        }
        const berthSeed = berth.berthIndex * 0.34;
        for (let ring = 0; ring < 2; ring++) {
          const phase = (rippleTime + berthSeed + ring * 0.5) % 1;
          const alpha = (1 - phase) * 0.28;
          this.waterGraphics.lineStyle(1.4, ring === 0 ? 0xcffafe : 0xa7f3d0, alpha);
          this.waterGraphics.strokeEllipse(bx, by, 134 + phase * 58, 22 + phase * 18);
        }
        // Subtle water-lily pad wake eddies bobbing near bow & stern
        const bowPhase = (rippleTime * 1.25 + berthSeed + 0.18) % 1;
        this.waterGraphics.lineStyle(1.1, 0xd1fae5, (1 - bowPhase) * 0.24);
        this.waterGraphics.strokeEllipse(bx - 56, by + 6, 18 + bowPhase * 24, 7 + bowPhase * 9);
        const sternPhase = (rippleTime * 1.15 + berthSeed + 0.62) % 1;
        this.waterGraphics.lineStyle(1.1, 0xa9e8e0, (1 - sternPhase) * 0.22);
        this.waterGraphics.strokeEllipse(bx + 54, by - 4, 16 + sternPhase * 22, 6 + sternPhase * 8);
      }
    }

    if (this.swimmingFish) {
      this.swimmingFish.clear();
      this.fishProgress += waterStep * 0.000055;
      const fishes =
        this.mapKind === 'farm_valley'
          ? [
              {
                cx: x + w * 0.52,
                cy: y + h * 0.22,
                rx: w * 0.22,
                ry: 72,
                speed: 1.9,
                phase: 0,
                col: 0x1e5c70,
              },
              {
                cx: x + w * 0.62,
                cy: y + h * 0.58,
                rx: w * 0.18,
                ry: 90,
                speed: -1.6,
                phase: 1.9,
                col: 0x1e5c70,
              },
              {
                cx: x + w * 0.48,
                cy: y + h * 0.82,
                rx: w * 0.2,
                ry: 60,
                speed: 2.1,
                phase: 3.4,
                col: 0xd97706,
              },
            ]
          : [
              {
                cx: x + w * 0.58,
                cy: y + h * 0.52,
                rx: w * 0.26,
                ry: h * 0.24,
                speed: 2.2,
                phase: 0,
                col: 0x1e5c70,
              },
              {
                cx: x + w * 0.45,
                cy: y + h * 0.45,
                rx: w * 0.22,
                ry: h * 0.2,
                speed: -1.7,
                phase: 2.1,
                col: 0xd97706,
              },
            ];
      for (const fish of fishes) {
        const ang = this.fishProgress * fish.speed + fish.phase;
        const fx = fish.cx + Math.cos(ang) * fish.rx;
        const fy = fish.cy + Math.sin(ang * 0.85) * fish.ry;
        this.swimmingFish.fillStyle(fish.col, 0.38);
        this.swimmingFish.fillEllipse(fx, fy, 12, 4.5);
        const dirX = -Math.sin(ang) * Math.sign(fish.speed);
        const tailX = fx - dirX * 7;
        this.swimmingFish.fillTriangle(tailX, fy, tailX - dirX * 4, fy - 3, tailX - dirX * 4, fy + 3);
      }
    }
  }

  cleanup(): void {
    this.waterGraphics?.destroy();
    this.waterGraphics = null;
    this.swimmingFish?.destroy();
    this.swimmingFish = null;
    this.smokeTimer?.destroy();
    this.smokeTimer = null;
    this.leafTimer?.destroy();
    this.leafTimer = null;
    this.sunMoteTimer?.destroy();
    this.sunMoteTimer = null;
    this.sparkleTimer?.destroy();
    this.sparkleTimer = null;
    for (const mote of this.ambientMotes) {
      if (mote.active) mote.destroy();
    }
    this.ambientMotes.clear();
    this.waterwheel?.destroy();
    this.waterwheel = null;
    for (const b of this.butterflies) b.sprite.destroy();
    this.butterflies = [];
    for (const f of this.fireflies) f.sprite.destroy();
    this.fireflies = [];
    for (const s of this.beeSwarms) s.destroy();
    this.beeSwarms = [];
    this.trees = [];
    this.treeTweens = [];
    this.lastPerfTreesPaused = null;
    this.windmillSails = null;
  }

  destroy(): void {
    this.cleanup();
  }
}
