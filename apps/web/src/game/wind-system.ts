import Phaser from 'phaser';
import { TILE } from '@cozy/game-data';
import {
  CAFE_SIGN_FINE,
  ensureCafeSignTextures,
  ensureFlagDntuTextures,
  ensureFlagVietnamTextures,
  ensureFountainWaterTextures,
  ensurePinwheelTextures,
  ensureWindParticleTextures,
} from '../art/town-wind-props';
import { useUi } from '../lib/store';

function isReducedMotionInit(): boolean {
  return (
    useUi.getState().reducedMotion ||
    (typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
}

const COMGA_AWNING_X = 384; // Cơm Gà 68 rect.x = 12 * 32 = 384
const COMGA_AWNING_BOTTOM_Y = 458; // world top (384 - 30) + awning bottom (93 + 11) = 458
const COMGA_AWNING_W = 160;

interface SwayingTree {
  image: Phaser.GameObjects.Image;
  baseScaleX: number;
  baseScaleY: number;
  phase: number;
  flexibility: number;
}

interface SwayingFlag {
  sprite: Phaser.GameObjects.Sprite;
  baseAngle: number;
}

interface SwayingCurtain {
  image: Phaser.GameObjects.Image;
  baseX: number;
  phase: number;
}

interface SpinningPinwheel {
  sprite: Phaser.GameObjects.Image;
  baseSpeed: number;
}

export class WindSystem {
  private scene: Phaser.Scene;
  private trees: SwayingTree[] = [];
  private flags: SwayingFlag[] = [];
  private curtains: SwayingCurtain[] = [];
  private pinwheels: SpinningPinwheel[] = [];
  private pinwheelSticks: Phaser.GameObjects.Image[] = [];
  private fountainSpout: Phaser.GameObjects.Sprite | null = null;
  private fountainCascades: Phaser.GameObjects.Sprite | null = null;
  private awningFringe: Phaser.GameObjects.Graphics | null = null;
  private cafeSign: Phaser.GameObjects.Image | null = null;
  private particleTimer: Phaser.Time.TimerEvent | null = null;
  private petalPool: Phaser.GameObjects.Image[] = [];
  private lastAwningRedrawAt = 0;
  private lastGustTriggerAt = 0;
  private lastPerfSwayAt = -Infinity;
  private perfDeltaAcc = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  init() {
    this.lastPerfSwayAt = -Infinity;
    this.perfDeltaAcc = 0;
    ensureFlagVietnamTextures(this.scene);
    ensureFlagDntuTextures(this.scene);
    ensureWindParticleTextures(this.scene);
    ensurePinwheelTextures(this.scene);
    ensureCafeSignTextures(this.scene);
    ensureFountainWaterTextures(this.scene);

    this.registerTrees();
    this.setupFlags();
    this.setupCurtains();
    this.setupAwningFringe();
    this.setupCafeSign();
    this.setupPinwheels();
    this.setupFountainAnimation();
    this.setupPetalParticles();
  }

  /**
   * Discovers all trees in the scene (TOWN_TREES, border trees, palms)
   * and stores their baseline transform for wind sway physics.
   */
  private registerTrees() {
    this.trees = [];
    const allChildren = this.scene.children.getAll();

    for (const obj of allChildren) {
      if (!(obj instanceof Phaser.GameObjects.Image)) continue;
      const name = obj.name || '';
      if (
        name.startsWith('tree:') ||
        name.startsWith('border:north') ||
        name.startsWith('border:south') ||
        name.startsWith('border:west') ||
        name.startsWith('border:east') ||
        name.startsWith('border:palm') ||
        name === 'scenery:garden-palm' ||
        name === 'scenery:garden-palm-east' ||
        name === 'scenery:west-palm'
      ) {
        const isPalm = name.includes('palm');
        // Ensure origin is firmly rooted at bottom center
        obj.setOrigin(0.5, 1.0);
        this.trees.push({
          image: obj,
          baseScaleX: obj.scaleX,
          baseScaleY: obj.scaleY,
          phase: (obj.x * 0.05 + obj.y * 0.02) % (Math.PI * 2),
          flexibility: isPalm ? 1.3 : 1.0,
        });
      }
    }
  }

  /**
   * Sets up dynamic fluttering flag sprites (6-frame procedural ripple wave):
   * 1. Vietnam National Flag on Quán Cơm Gà 68 Floor 2 balcony
   * 2. 3 Flagpoles in front of DNTU Grand Entrance (Center Vietnam, flanking DNTU flags)
   */
  private setupFlags() {
    this.flags = [];

    // 1. Quán Cơm Gà 68 (Cờ Tổ Quốc trên ban công tầng 2)
    // Com Ga 68 building: x = 12 * 32 = 384, y = 12 * 32 = 384. Top-left: x = 380, y = 352.
    // Flagpole mount on Floor 2 left railing: pole tip at x = 383, y = 390.
    // Building depth: 384 + 128 - 4 = 508. Flag depth: 515 (renders in front of building).
    const comGaFlag = this.scene.add
      .sprite(383, 390, 'flag:vn:0')
      .setOrigin(0.05, 0.25)
      .setDepth(515)
      .setScale(1.15)
      .play('anim:flag:vn');
    this.flags.push({ sprite: comGaFlag, baseAngle: -6 });

    // 2. DNTU Grand Entrance 3 Flagpoles
    // DNTU building: x = 21 * 32 = 672, w = 352. Center pedX = 668 + 176 = 844.
    // Building depth: 252. Flag depth: 260.
    const pedX = 844;
    const depth = 260;

    // Left Flag: DNTU Flag (waving eastward with the wind)
    const dntuLeft = this.scene.add
      .sprite(pedX - 16, 160, 'flag:dntu:0')
      .setOrigin(0.05, 0.25)
      .setDepth(depth)
      .setScale(1.05)
      .play('anim:flag:dntu');
    this.flags.push({ sprite: dntuLeft, baseAngle: -2 });

    // Center Flag: Vietnam National Flag
    const dntuCenter = this.scene.add
      .sprite(pedX + 1, 154, 'flag:vn:0')
      .setOrigin(0.05, 0.25)
      .setDepth(depth + 2)
      .setScale(1.2)
      .play('anim:flag:vn');
    this.flags.push({ sprite: dntuCenter, baseAngle: -3 });

    // Right Flag: DNTU Flag
    const dntuRight = this.scene.add
      .sprite(pedX + 16, 160, 'flag:dntu:0')
      .setOrigin(0.05, 0.25)
      .setDepth(depth)
      .setScale(1.05)
      .play('anim:flag:dntu');
    this.flags.push({ sprite: dntuRight, baseAngle: -2 });
  }

  /**
   * Sets up fluttering sheer window curtains inside apartment balcony windows.
   * Apartment building world top-left: x = 1180, y = 64. Building depth: 316.
   * Floor 3 windows: y = 118. Floor 2 windows: y = 164.
   * Curtain depth: 330 (renders clearly in front of window glass).
   */
  private setupCurtains() {
    this.curtains = [];

    const windowCoords = [
      // Floor 3 open balcony doors
      { x: 1199, y: 118 }, // Bay 1 left
      { x: 1347, y: 118 }, // Bay 4 left
      // Floor 2 open balcony doors
      { x: 1253, y: 164 }, // Bay 2 left
      { x: 1399, y: 164 }, // Bay 5 left
    ];

    windowCoords.forEach((pt, i) => {
      const c = this.scene.add
        .image(pt.x, pt.y, 'prop:curtain:sheer')
        .setOrigin(0.5, 0.0) // Anchored firmly to top curtain rod
        .setDepth(330)
        .setScale(0.75);
      this.curtains.push({ image: c, baseX: pt.x, phase: i * 1.1 });
    });
  }

  /**
   * Sets up colorful spinning pinwheels on street food vendor carts:
   * Depth: 580 (strictly GREATER than cart depth 563.2 so pinwheels are 100% IN FRONT of cart & signboard!)
   * - Xe Bún Riêu: x = 550, y = 502
   * - Xe Nước Mía: x = 822, y = 502
   */
  private setupPinwheels() {
    this.pinwheels = [];
    this.pinwheelSticks = [];

    // 1. Xe Bún Riêu (x: 576, y: 563, depth: 580)
    const stick1 = this.scene.add.image(550, 520, 'prop:pinwheel:stick').setOrigin(0.5, 1).setDepth(580);
    const pinwheel1 = this.scene.add
      .image(550, 502, 'prop:pinwheel')
      .setOrigin(0.5, 0.5)
      .setDepth(581)
      .setScale(0.95);
    this.pinwheelSticks.push(stick1);
    this.pinwheels.push({ sprite: pinwheel1, baseSpeed: 1.0 });

    // 2. Xe Nước Mía (x: 848, y: 563, depth: 580)
    const stick2 = this.scene.add.image(822, 520, 'prop:pinwheel:stick').setOrigin(0.5, 1).setDepth(580);
    const pinwheel2 = this.scene.add
      .image(822, 502, 'prop:pinwheel')
      .setOrigin(0.5, 0.5)
      .setDepth(581)
      .setScale(0.95);
    this.pinwheelSticks.push(stick2);
    this.pinwheels.push({ sprite: pinwheel2, baseSpeed: 1.15 });
  }

  /**
   * Sets up dynamic animated geyser spray and cascading waterfalls on the Plaza Fountain
   * Fountain center: x = 24 * TILE = 768, y = 17 * TILE = 544
   */
  private setupFountainAnimation() {
    const fx = 24 * TILE; // 768
    const fy = 17 * TILE; // 544

    // 1. Spouting geyser water jet at top finial
    this.fountainSpout = this.scene.add
      .sprite(fx, fy - 66, 'fountain:spout:0')
      .setOrigin(0.5, 1)
      .setDepth(fy + 12)
      .setScale(1.1)
      .play('anim:fountain:spout');

    // 2. Cascading waterfall streams falling into lower basin
    this.fountainCascades = this.scene.add
      .sprite(fx, fy - 36, 'fountain:cascades:0')
      .setOrigin(0.5, 0.5)
      .setDepth(fy + 11)
      .setScale(1.05)
      .play('anim:fountain:cascades');
  }

  /**
   * Creates animated wavy scalloped fringe aligned cleanly under Cơm Gà 68's awning.
   * Cơm Gà 68: rect.x = 12 * 32 = 384, rect.y = 12 * 32 = 384, awning bottom world Y = 458.
   */
  private setupAwningFringe() {
    const g = this.scene.add.graphics();
    // Building depth is 384 + 128 - 4 = 508; render cleanly in front of facade (512).
    g.setDepth(512);
    this.awningFringe = g;

    // Draw initial wavy fringe
    this.drawAwningFringe(COMGA_AWNING_X, COMGA_AWNING_BOTTOM_Y, COMGA_AWNING_W, 0);
  }

  /**
   * Hangs a gently swaying wooden café signboard beneath Café Bean There's canopy.
   * Café Bean There: rect = t(4, 3, 7, 5) -> x = 128..352, world top = 66, canopy bottom = 186, depth = 252.
   */
  private setupCafeSign() {
    this.cafeSign = this.scene.add
      .image(328, 185, 'prop:sign:cafe')
      .setOrigin(0.5, 0)
      .setDepth(256)
      .setScale(0.95 / CAFE_SIGN_FINE);
  }

  private drawAwningFringe(x: number, y: number, w: number, offset: number) {
    if (!this.awningFringe) return;
    this.awningFringe.clear();

    const scallopW = 10;
    for (let bx = 0; bx < w; bx += scallopW) {
      const isYellow = Math.floor(bx / scallopW) % 2 === 0;
      const sway = Math.sin(offset + (bx / w) * Math.PI * 4) * 1.5;

      this.awningFringe.fillStyle(isYellow ? 0xfacc15 : 0xdc2626, 0.95);
      this.awningFringe.fillRect(x + bx + sway, y, scallopW, 3);

      this.awningFringe.fillStyle(0xffffff, 0.9);
      this.awningFringe.fillRect(x + bx + 3 + sway, y + 2, 4, 2);
    }
  }

  /**
   * Environmental wind particles: Bougainvillea red petals and golden leaves.
   */
  private setupPetalParticles() {
    if (isReducedMotionInit()) return;

    this.particleTimer = this.scene.time.addEvent({
      delay: 750,
      loop: true,
      callback: () => {
        if (!this.scene.sys || !this.scene.scene.isActive()) return;
        const ui = useUi.getState();
        if (ui.reducedMotion) return;
        const weather = ui.weather;
        const windKmh = weather.windSpeedKmh;

        // Higher wind -> spawn more particles (capped under performance mode)
        const spawnCount = ui.graphicsQuality === 'performance' ? 1 : windKmh > 30 ? 3 : windKmh > 15 ? 2 : 1;

        for (let i = 0; i < spawnCount; i++) {
          this.spawnWindPetal(windKmh);
        }
      },
    });
  }

  private spawnWindPetal(windKmh: number) {
    const isPerf = useUi.getState().graphicsQuality === 'performance';
    let p: Phaser.GameObjects.Image | undefined;
    let activeCount = 0;
    for (let i = 0; i < this.petalPool.length; i++) {
      const item = this.petalPool[i]!;
      if (item.active) {
        activeCount++;
      } else if (!p) {
        p = item;
      }
    }
    if (isPerf && activeCount >= 6) {
      return;
    }
    const isLeaf = Math.random() < 0.25;
    const isMagenta = Math.random() < 0.35;
    const tex = isLeaf ? 'particle:leaf:gold' : isMagenta ? 'particle:petal:magenta' : 'particle:petal:red';

    const cam = this.scene.cameras.main;
    const startX = cam.worldView.x - 20 + Math.random() * (cam.worldView.width * 0.7);
    const startY = cam.worldView.y + Math.random() * cam.worldView.height;

    if (!p) {
      if (this.petalPool.length >= 24) return;
      p = this.scene.add.image(startX, startY, tex).setOrigin(0.5, 0.5).setDepth(3000);
      this.petalPool.push(p);
    }
    p.setTexture(tex)
      .setActive(true)
      .setVisible(true)
      .setPosition(startX, startY)
      .setAngle(0)
      .setScale(0.8 + Math.random() * 0.4)
      .setAlpha(0.85);

    const speedMultiplier = Math.max(0.6, windKmh / 15);
    const duration = (2600 + Math.random() * 1400) / speedMultiplier;
    const driftX = (180 + Math.random() * 160) * speedMultiplier;
    const driftY = 40 + Math.random() * 80;

    const petal = p;
    this.scene.tweens.add({
      targets: petal,
      x: startX + driftX,
      y: startY + driftY,
      angle: 180 + Math.random() * 360,
      alpha: 0,
      duration,
      ease: 'Sine.easeOut',
      onComplete: () => {
        petal.setActive(false).setVisible(false);
      },
    });
  }

  update(time: number, _delta: number) {
    const ui = useUi.getState();
    const weather = ui.weather;
    const reducedMotion = ui.reducedMotion;
    const isPerf = ui.graphicsQuality === 'performance';

    let effDelta = _delta;
    if (isPerf) {
      this.perfDeltaAcc += _delta;
      if (time - this.lastPerfSwayAt < 50) return;
      effDelta = this.perfDeltaAcc;
      this.perfDeltaAcc = 0;
      this.lastPerfSwayAt = time;
    } else {
      this.perfDeltaAcc = 0;
    }

    const windKmh = weather.windSpeedKmh;
    const gustTriggered = weather.windGustTriggeredAt ?? 0;

    // Check if admin triggered a sudden wind gust
    let gustBoost = 0;
    if (gustTriggered > this.lastGustTriggerAt) {
      this.lastGustTriggerAt = gustTriggered;
    }
    const elapsedSinceGust = Date.now() - this.lastGustTriggerAt;
    if (elapsedSinceGust < 5000) {
      gustBoost = (1 - elapsedSinceGust / 5000) * 2.2;
    }

    // Natural oscillating gust wave
    const naturalGust = 1.0 + Math.sin(time * 0.001) * 0.25 + gustBoost;

    // Camera frustum bounds (padded) to skip off-screen tree/flag/curtain/awning/pinwheel math.
    const cam = this.scene.cameras?.main;
    const vw = cam && cam.worldView.width > 0 ? cam.worldView : null;
    const vpLeft = vw ? vw.x - 100 : -Infinity;
    const vpRight = vw ? vw.x + vw.width + 100 : Infinity;
    const vpTop = vw ? vw.y - 100 : -Infinity;
    const vpBottom = vw ? vw.y + vw.height + 100 : Infinity;

    // 1. Update Trees (only within camera viewport)
    if (!reducedMotion) {
      const isStormOrRain =
        weather.condition === 'thunderstorm' ||
        weather.condition === 'heavy_rain' ||
        weather.condition === 'rain';
      const isHighWind = windKmh > 26 || gustBoost > 0;

      let maxAngle = 0.3; // Default calm weather: resting/breathing
      if (isStormOrRain || isHighWind) {
        maxAngle = Math.min(2.4, 0.4 + (windKmh / 22) * 1.0 * naturalGust);
      }

      for (let i = 0; i < this.trees.length; i++) {
        const t = this.trees[i]!;
        const img = t.image;
        if (img.x < vpLeft || img.x > vpRight || img.y < vpTop || img.y > vpBottom) continue;
        img.angle = Math.sin(time * 0.0018 + t.phase) * maxAngle * t.flexibility;
      }
    }

    // 2. Update Fluttering Flags (only within camera viewport)
    const flagFps = Math.min(20, Math.max(6, Math.round(windKmh * 0.65 * naturalGust)));
    const lift = Math.min(6, (windKmh / 24) * 3 * naturalGust);
    const flagWave = reducedMotion ? 0 : Math.sin(time * 0.004) * 1.5 - lift;
    for (let i = 0; i < this.flags.length; i++) {
      const f = this.flags[i]!;
      const sp = f.sprite;
      if (sp.x < vpLeft || sp.x > vpRight || sp.y < vpTop || sp.y > vpBottom) continue;
      const anim = sp.anims.currentAnim;
      if (anim) {
        sp.anims.timeScale = reducedMotion ? 0 : flagFps / 10;
      }
      sp.angle = f.baseAngle + flagWave;
    }

    // 3. Update Swaying Apartment Curtains (only when visible)
    if (!reducedMotion) {
      for (let i = 0; i < this.curtains.length; i++) {
        const c = this.curtains[i]!;
        if (c.baseX < vpLeft || c.baseX > vpRight || c.image.y < vpTop || c.image.y > vpBottom) continue;
        const sway = Math.sin(time * 0.0025 + c.phase) * (1.2 + windKmh * 0.04);
        c.image.x = c.baseX + sway;
        c.image.angle = sway * 1.0;
      }
    }

    // 4. Update Com Ga 68 Awning Fringe (throttled to ~15 FPS, or 10 FPS in performance mode, culled off-screen)
    const awningCadence = isPerf ? 100 : 66;
    if (!reducedMotion && this.awningFringe && time - this.lastAwningRedrawAt >= awningCadence) {
      if (
        COMGA_AWNING_X + COMGA_AWNING_W >= vpLeft &&
        COMGA_AWNING_X <= vpRight &&
        COMGA_AWNING_BOTTOM_Y >= vpTop &&
        COMGA_AWNING_BOTTOM_Y <= vpBottom
      ) {
        this.lastAwningRedrawAt = time;
        this.drawAwningFringe(COMGA_AWNING_X, COMGA_AWNING_BOTTOM_Y, COMGA_AWNING_W, time * 0.0035);
      }
    }

    // 4b. Gentle pendulum breeze sway for Café Bean There hanging wooden signboard
    if (this.cafeSign) {
      if (reducedMotion) {
        this.cafeSign.angle = 0;
      } else if (
        this.cafeSign.x >= vpLeft &&
        this.cafeSign.x <= vpRight &&
        this.cafeSign.y >= vpTop &&
        this.cafeSign.y <= vpBottom
      ) {
        const swayAmp = Math.min(7, 1.8 + windKmh * 0.1 * naturalGust);
        this.cafeSign.angle = Math.sin(time * 0.0024) * swayAmp;
      }
    }

    // 5. Update Spinning Pinwheels on Vendor Carts (frustum-culled)
    if (!reducedMotion && this.pinwheels.length > 0) {
      const dtScale = effDelta / 16.6;
      const spinSpeed = (windKmh * 0.45 + 3.0) * dtScale;
      for (let i = 0; i < this.pinwheels.length; i++) {
        const p = this.pinwheels[i]!;
        if (p.sprite.x < vpLeft || p.sprite.x > vpRight || p.sprite.y < vpTop || p.sprite.y > vpBottom) {
          continue;
        }
        p.sprite.angle += spinSpeed * p.baseSpeed;
      }
    }
  }

  cleanup() {
    this.lastPerfSwayAt = -Infinity;
    this.perfDeltaAcc = 0;
    this.particleTimer?.destroy();
    this.particleTimer = null;
    this.petalPool.forEach((p) => p.destroy());
    this.petalPool = [];
    this.awningFringe?.destroy();
    this.awningFringe = null;
    this.cafeSign?.destroy();
    this.cafeSign = null;
    this.flags.forEach((f) => f.sprite.destroy());
    this.flags = [];
    this.curtains.forEach((c) => c.image.destroy());
    this.curtains = [];
    this.pinwheels.forEach((p) => p.sprite.destroy());
    this.pinwheels = [];
    this.pinwheelSticks.forEach((s) => s.destroy());
    this.pinwheelSticks = [];
    this.fountainSpout?.destroy();
    this.fountainSpout = null;
    this.fountainCascades?.destroy();
    this.fountainCascades = null;
    this.trees = [];
  }
}
