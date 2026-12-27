import {
  BUILDINGS,
  DEFAULT_TOWN_CONCEPT,
  MAP_HEIGHT,
  MAP_WIDTH,
  PIER,
  TILE,
  TOWN_FENCES,
  TOWN_LAMPS,
  TOWN_SCENERY,
  TOWN_TREES,
  type WeatherTelemetry,
} from '@cozy/game-data';
import Phaser from 'phaser';
import { addLetters, letteredTexture } from '../art/lettering';
import { BUILDING_ROOF } from '../art/town';
import {
  paintBuildingChristmasOverlay,
  paintCandyCane,
  paintChristmasArch,
  paintChristmasGroundOverlay,
  paintGiftCluster,
  paintHeroChristmasTree,
  paintLamppostBow,
  paintParachuteGift,
  paintReindeerSculpture,
  paintSantaSleighFrame,
  paintSnowman,
  paintTreeSnowOverlay,
} from '../art/town-christmas';
import { DUMMY_AT, DUMMY_NAME } from './training-dummy';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';

interface LightBulb {
  x: number;
  y: number;
  color: number;
  phase: number;
  size: number;
}

interface Snowflake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  layer: 0 | 1 | 2;
  phase: number;
  alpha: number;
}

interface SparkleMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bornAt: number;
  life: number;
  color: number;
  size: number;
}

interface ParachuteDrop {
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  targetY: number;
  vy: number;
  swayPhase: number;
}

interface SantaFlightState {
  active: boolean;
  dir: 1 | -1;
  startX: number;
  endX: number;
  baseY: number;
  arcAmp: number;
  startedAt: number;
  durationMs: number;
  nextDropProgress: number;
  lastTrailAt: number;
  calloutText: string;
}

const CHRISTMAS_WISHES = [
  'Giáng Sinh An Lành & Ấm Áp cùng cả thị trấn Biên Hòa! 🎄✨',
  'Chúc bạn năm mới vạn sự như ý, câu cá toàn Cá Thần! 🎅🐟',
  'Mùa đông không lạnh · Chill hết mình tại Quảng Trường Biên Hòa ❄️❤️',
  'Ông Già Noel vừa gửi lời chúc may mắn đến bạn! 🎁🔔',
];

const SANTA_CALLOUTS = [
  '🎅 Ho Ho Ho! Giáng Sinh An Lành!',
  '🦌 Ho Ho Ho! Quà Noel đến Biên Hòa đây!',
  '🎄 Merry Christmas! Chúc cả thị trấn vui vẻ!',
];

const FESTIVE_COLORS = [0xfef08a, 0xef4444, 0x22c55e, 0x38bdf8, 0xf472b6, 0xfbbf24] as const;

function isReducedMotion(): boolean {
  return (
    useUi.getState().reducedMotion ||
    (typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
}

/**
 * High-craft Full-Town Christmas Controller (`TownScene`).
 * - Instant live ON/OFF toggle via server-synced `weather.townConcept` (ZERO scene reload!)
 * - Pre-baked silhouette-aligned snow caps, icicles, garlands, wreaths, Giant Plaza Tree, Arch,
 *   Snowmen, Candy Canes, Gift Clusters, Illuminated Reindeer & Lamppost Bows
 * - Single-pass batched twinkling fairy lights + night bloom halo (locked 60 FPS!)
 * - 3-layer parallax snowfall + festive stardust
 * - Animated Santa Claus & 4 Galloping Reindeer Sleigh flying across the sky dropping parachute gifts!
 */
export class TownChristmasController {
  private scene: Phaser.Scene;
  private built = false;
  private enabled = false;
  private destroyed = false;

  // Static & interactive decorative Phaser objects managed as one toggleable set
  private staticObjs: Phaser.GameObjects.GameObject[] = [];
  private interactiveObjs: Phaser.GameObjects.Image[] = [];
  private originalTreeTints = new Map<Phaser.GameObjects.Image, number>();
  private fountainObjs: Phaser.GameObjects.GameObject[] = [];

  // Dynamic single-pass VFX renderers
  private lightsGfx: Phaser.GameObjects.Graphics | null = null;
  private snowGfx: Phaser.GameObjects.Graphics | null = null;
  private trailGfx: Phaser.GameObjects.Graphics | null = null;
  private treeAuraGlow: Phaser.GameObjects.Image | null = null;
  private starGlow: Phaser.GameObjects.Image | null = null;

  // Santa Claus & Reindeer Sleigh Showstopper
  private santaSprite: Phaser.GameObjects.Image | null = null;
  private santaShadow: Phaser.GameObjects.Ellipse | null = null;
  private rudolphGlow: Phaser.GameObjects.Image | null = null;
  private santaCallout: Phaser.GameObjects.Text | null = null;
  private santaFlight: SantaFlightState = {
    active: false,
    dir: 1,
    startX: -180,
    endX: MAP_WIDTH + 180,
    baseY: 290,
    arcAmp: 42,
    startedAt: 0,
    durationMs: 14_500,
    nextDropProgress: 0.2,
    lastTrailAt: 0,
    calloutText: SANTA_CALLOUTS[0]!,
  };
  private nextAutoSantaAt = 0;
  private santaFlightIndex = 0;
  private lastSyncedSantaTriggerAt = 0;
  private lastSantaFrameIdx = -1;
  private lastTreeClickAt = 0;

  // Pooled simulation buffers (zero per-frame GC churn!)
  private bulbs: LightBulb[] = [];
  private garlands: { x1: number; y1: number; x2: number; y2: number; sag: number }[] = [];
  private snowflakes: Snowflake[] = [];
  private sparkles: SparkleMote[] = [];
  private parachuteDrops: ParachuteDrop[] = [];
  private starWorldPos = { x: 24 * TILE, y: 540 - 156 };
  private lastLightDrawAt = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private ensureTexture(key: string, paint: () => HTMLCanvasElement): string {
    if (!this.scene.textures.exists(key)) {
      this.scene.textures.addCanvas(key, paint());
    }
    return key;
  }

  private ensureRadialGlow(key: string, radius: number, stops: [number, string][]): string {
    if (this.scene.textures.exists(key)) return key;
    const c = document.createElement('canvas');
    c.width = radius * 2;
    c.height = radius * 2;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    for (const [s, col] of stops) g.addColorStop(s, col);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(radius, radius, radius, 0, Math.PI * 2);
    ctx.fill();
    this.scene.textures.addCanvas(key, c);
    return key;
  }

  private buildIfNeeded() {
    if (this.built || this.destroyed) return;
    this.built = true;
    const s = this.scene;

    // 1. Full-Map Winter Snow & Festive Plaza Carpet Overlay (depth -9.5, above untouched town-ground)
    const groundKey = this.ensureTexture('xmas:ground', paintChristmasGroundOverlay);
    const groundImg = s.add.image(0, 0, groundKey).setName('xmas:ground').setOrigin(0).setDepth(-9.5);
    this.staticObjs.push(groundImg);

    // 2. All 11 Buildings — Silhouette-Aligned Snow Caps, Icicles, Pine Garlands, Wreaths & Gifts
    let phaseCursor = 0;
    for (let i = 0; i < BUILDINGS.length; i++) {
      const b = BUILDINGS[i]!;
      const bTex = s.textures.get(`bld:${b.id}`);
      const src = bTex?.getSourceImage() as HTMLCanvasElement | undefined;
      if (!src) continue;

      const key = `xmas:bld:${b.id}`;
      let overlayBulbs: { x: number; y: number; color: number }[] = [];
      const res = paintBuildingChristmasOverlay(src, { seed: 300 + i * 37, kind: 'building', building: b });
      overlayBulbs = res.bulbs;
      if (!s.textures.exists(key)) s.textures.addCanvas(key, res.canvas);

      const ox = b.rect.x - 4;
      const oy = b.rect.y - BUILDING_ROOF;
      const img = s.add
        .image(ox, oy, key)
        .setName(key)
        .setOrigin(0)
        .setDepth(b.rect.y + b.rect.h - 2);
      this.staticObjs.push(img);

      for (const blb of overlayBulbs) {
        this.bulbs.push({
          x: ox + blb.x,
          y: oy + blb.y,
          color: blb.color,
          phase: phaseCursor++ * 0.55,
          size: 2.2,
        });
      }
    }

    // 3. All Town Scenery Houses, Pagoda (Đại Hội Võ Thuật), Gara Bạc Hà & Carts
    for (let i = 0; i < TOWN_SCENERY.length; i++) {
      const sc = TOWN_SCENERY[i]!;
      if (sc.kind === 'scooter' || sc.kind === 'palm' || sc.kind === 'monument') continue;
      const scTex = s.textures.get(`scenery:${sc.id}`);
      const src = scTex?.getSourceImage() as HTMLCanvasElement | undefined;
      if (!src) continue;

      const key = `xmas:scenery:${sc.id}`;
      const res = paintBuildingChristmasOverlay(src, { seed: 900 + i * 53, kind: 'scenery' });
      if (!s.textures.exists(key)) s.textures.addCanvas(key, res.canvas);

      const cx = sc.rect.x + sc.rect.w / 2;
      const by = sc.rect.y + sc.rect.h;
      const img = s.add
        .image(cx, by, key)
        .setName(key)
        .setOrigin(0.5, 1)
        .setDepth(by + 1);
      this.staticObjs.push(img);

      const left = cx - src.width / 2;
      const top = by - src.height;
      for (const blb of res.bulbs) {
        this.bulbs.push({
          x: left + blb.x,
          y: top + blb.y,
          color: blb.color,
          phase: phaseCursor++ * 0.65,
          size: 2.0,
        });
      }
    }

    // 4. Võ Đường Temple Gate (`temple:gate`)
    const gateSrc = s.textures.get('temple:gate')?.getSourceImage() as HTMLCanvasElement | undefined;
    if (gateSrc) {
      const res = paintBuildingChristmasOverlay(gateSrc, { seed: 777, kind: 'gate' });
      if (!s.textures.exists('xmas:temple:gate')) s.textures.addCanvas('xmas:temple:gate', res.canvas);
      const gateImg = s.add
        .image(1398, 588, 'xmas:temple:gate')
        .setName('xmas:temple:gate')
        .setOrigin(0.5, 1)
        .setDepth(589);
      this.staticObjs.push(gateImg);
      const gl = 1398 - gateSrc.width / 2;
      const gt = 588 - gateSrc.height;
      for (const blb of res.bulbs) {
        this.bulbs.push({
          x: gl + blb.x,
          y: gt + blb.y,
          color: blb.color,
          phase: phaseCursor++ * 0.6,
          size: 2.2,
        });
      }
    }

    // 5. All 14 Town Trees — Snow Pillows & Jeweled Baubles on Canopy
    const treeFruitSrc = s.textures.get('tree:fruit')?.getSourceImage() as HTMLCanvasElement | undefined;
    const treeMangoSrc = s.textures.get('tree:temple-mango')?.getSourceImage() as
      HTMLCanvasElement | undefined;
    const treeWoodSrc = s.textures.get('tree:woodland:0')?.getSourceImage() as HTMLCanvasElement | undefined;
    const fruitSnowKey = treeFruitSrc
      ? this.ensureTexture('xmas:tree:fruit', () => paintTreeSnowOverlay(treeFruitSrc, 101))
      : null;
    const mangoSnowKey = treeMangoSrc
      ? this.ensureTexture('xmas:tree:mango', () => paintTreeSnowOverlay(treeMangoSrc, 202))
      : null;
    const woodSnowKey = treeWoodSrc
      ? this.ensureTexture('xmas:tree:wood', () => paintTreeSnowOverlay(treeWoodSrc, 303))
      : null;

    for (let i = 0; i < TOWN_TREES.length; i++) {
      const tp = TOWN_TREES[i]!;
      const tx = tp.x * TILE;
      const ty = tp.y * TILE;
      const key = i === 10 ? mangoSnowKey : i === 13 ? woodSnowKey : fruitSnowKey;
      if (!key) continue;
      const img = s.add
        .image(tx, ty, key)
        .setName(`xmas:tree:${i}`)
        .setOrigin(0.5, 1)
        .setDepth(ty + 1);
      if (i === 13) img.setScale(0.62);
      this.staticObjs.push(img);
    }

    // Capture original border woodland tree tints so we can apply crisp frost & restore 100% cleanly
    for (const child of s.children.list) {
      if (
        child instanceof Phaser.GameObjects.Image &&
        (child.name.startsWith('border:north:') ||
          child.name.startsWith('border:south:') ||
          child.name.startsWith('border:west:') ||
          child.name.startsWith('border:east:'))
      ) {
        this.originalTreeTints.set(child, child.tintTopLeft);
      }
    }

    // Keep references to central fountain + animated water spouts/cascades so Hero Tree crowns it cleanly
    this.fountainObjs.length = 0;
    for (const child of s.children.list) {
      if (child instanceof Phaser.GameObjects.Image || child instanceof Phaser.GameObjects.Sprite) {
        const texKey = child.texture?.key ?? '';
        if (
          child.name === 'prop:fountain:24:17' ||
          texKey.startsWith('fountain:spout') ||
          texKey.startsWith('fountain:cascades') ||
          texKey === 'glow:fountain'
        ) {
          this.fountainObjs.push(child);
        }
      }
    }

    // 6. CROWN JEWEL: Giant Animated Hero Christmas Tree at Quảng Trường Trung Tâm (24*32, 540)
    const heroAsset = paintHeroChristmasTree();
    if (!s.textures.exists('xmas:hero-tree')) {
      s.textures.addCanvas('xmas:hero-tree', heroAsset.canvas);
    }
    const treeX = 24 * TILE;
    const treeY = 542;
    this.starWorldPos = { x: treeX + heroAsset.starOffset.x, y: treeY + heroAsset.starOffset.y };

    const heroTree = s.add
      .image(treeX, treeY, 'xmas:hero-tree')
      .setName('xmas:hero-tree')
      .setOrigin(0.5, 1)
      .setDepth(548)
      .setInteractive({ useHandCursor: true });
    heroTree.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (ptr.button !== 0 || useUi.getState().openModalCount > 0) return;
      this.celebrateChristmasTree();
    });
    this.staticObjs.push(heroTree);
    this.interactiveObjs.push(heroTree);

    for (const blb of heroAsset.bulbs) {
      this.bulbs.push({
        x: treeX + blb.x,
        y: treeY + blb.y,
        color: blb.color,
        phase: phaseCursor++ * 0.42,
        size: 2.8,
      });
    }

    // Warm cozy golden ambient glow halo around the Giant Christmas Tree & Star Topper (refined, never blows out!)
    const auraKey = this.ensureRadialGlow('xmas:glow:tree', 84, [
      [0.0, 'rgba(255, 230, 145, 0.28)'],
      [0.4, 'rgba(251, 191, 36, 0.14)'],
      [0.75, 'rgba(239, 68, 68, 0.05)'],
      [1.0, 'rgba(251, 191, 36, 0)'],
    ]);
    this.treeAuraGlow = s.add
      .image(treeX, treeY - 76, auraKey)
      .setName('xmas:glow:tree')
      .setDepth(2640)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.32);
    this.staticObjs.push(this.treeAuraGlow);

    const starGlowKey = this.ensureRadialGlow('xmas:glow:star', 24, [
      [0.0, 'rgba(255, 252, 224, 0.72)'],
      [0.35, 'rgba(254, 240, 138, 0.34)'],
      [0.75, 'rgba(251, 191, 36, 0.10)'],
      [1.0, 'rgba(251, 191, 36, 0)'],
    ]);
    this.starGlow = s.add
      .image(this.starWorldPos.x, this.starWorldPos.y, starGlowKey)
      .setName('xmas:glow:star')
      .setDepth(2660)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.55);
    this.staticObjs.push(this.starGlow);

    // 7. Overhead North Plaza Welcome Archway (`"★ MERRY CHRISTMAS ★"`)
    const archKey = letteredTexture(s, 'xmas:arch', paintChristmasArch);
    const archImg = s.add
      .image(23.5 * TILE, 404, archKey)
      .setName('xmas:arch')
      .setOrigin(0.5, 1)
      .setDepth(560);
    this.staticObjs.push(archImg);
    const archWords = addLetters(archImg, archKey, 0.5);
    if (archWords) this.staticObjs.push(archWords);
    // Archway bulbs
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      this.bulbs.push({
        x: 23.5 * TILE - 54 + u * 108,
        y: 344 - Math.sin(u * Math.PI) * 14,
        color: FESTIVE_COLORS[i % FESTIVE_COLORS.length]!,
        phase: phaseCursor++ * 0.5,
        size: 2.4,
      });
    }

    // 8. Interactive Snowmen (8 scenic non-blocking corners across Town!)
    const snowKey0 = this.ensureTexture('xmas:snowman:0', () => paintSnowman(0));
    const snowKey1 = this.ensureTexture('xmas:snowman:1', () => paintSnowman(1));
    const snowmanSpots: [number, number, 0 | 1][] = [
      [18.2 * TILE, 14.3 * TILE, 0], // Plaza West lawn
      [DUMMY_AT.x, DUMMY_AT.y, 1], // Between the restroom and Tiệm Ngư Cụ Bác Ba: weapons may be tried on this one
      [3.3 * TILE, 9.6 * TILE, 1], // Café Bean There west terrace
      [20.5 * TILE, 9.5 * TILE, 0], // DNTU front lawn
      [36.5 * TILE, 9.7 * TILE, 1], // Bcons Apartments garden
      [8.7 * TILE, 19.6 * TILE, 0], // Delivery & West Avenue snowy corner
      [26.2 * TILE, 23.0 * TILE, 1], // Near Tiệm Ngư Cụ Bác Ba
      [42.4 * TILE, 16.6 * TILE, 0], // Đại Hội Võ Thuật courtyard
    ];
    snowmanSpots.forEach(([x, y, variant], idx) => {
      const sm = s.add
        .image(x, y, variant === 0 ? snowKey0 : snowKey1)
        .setName(x === DUMMY_AT.x ? DUMMY_NAME : `xmas:snowman:${idx}`)
        .setOrigin(0.5, 1)
        .setDepth(y)
        .setInteractive({ useHandCursor: true });
      sm.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        if (ptr.button !== 0 || useUi.getState().openModalCount > 0) return;
        play('pop');
        this.spawnSparkleBurst(x, y - 24, 14, [0xffffff, 0xbae6fd, 0xfef08a]);
        if (!isReducedMotion()) {
          s.tweens.add({
            targets: sm,
            scaleY: 1.18,
            scaleX: 0.88,
            duration: 120,
            yoyo: true,
            ease: 'Back.easeOut',
          });
        }
      });
      this.staticObjs.push(sm);
      this.interactiveObjs.push(sm);
    });

    // 9. Giant Peppermint Candy Canes flanking Plazas, Entrances & Cầu Hóa An Bridge
    const caneL = this.ensureTexture('xmas:cane:l', () => paintCandyCane(false));
    const caneR = this.ensureTexture('xmas:cane:r', () => paintCandyCane(true));
    const caneSpots: [number, number, boolean][] = [
      [21.3 * TILE, 12.6 * TILE, false],
      [25.7 * TILE, 12.6 * TILE, true],
      [21.5 * TILE, 20.1 * TILE, false],
      [24.8 * TILE, 20.6 * TILE, true],
      [24.2 * TILE, 8.2 * TILE, false],
      [28.8 * TILE, 8.2 * TILE, true],
      [5.1 * TILE, 8.2 * TILE, false],
      [8.9 * TILE, 8.2 * TILE, true],
      [3.2 * TILE, 26.1 * TILE, false],
      [7.8 * TILE, 26.1 * TILE, true],
      [12.2 * TILE, 16.1 * TILE, false],
      [16.8 * TILE, 16.1 * TILE, true],
      [12.2 * TILE, 22.1 * TILE, false],
      [16.8 * TILE, 22.1 * TILE, true],
      [37.5 * TILE, 20.3 * TILE, false],
      [40.5 * TILE, 20.3 * TILE, true],
    ];
    caneSpots.forEach(([x, y, flip], idx) => {
      const img = s.add
        .image(x, y, flip ? caneR : caneL)
        .setName(`xmas:cane:${idx}`)
        .setOrigin(0.5, 1)
        .setDepth(y);
      this.staticObjs.push(img);
    });

    // 10. Wrapped Gift Clusters & Twin Golden Illuminated Reindeer flanking the Giant Tree!
    const gift0 = this.ensureTexture('xmas:gift:0', () => paintGiftCluster(0));
    const gift1 = this.ensureTexture('xmas:gift:1', () => paintGiftCluster(1));
    const giftSpots: [number, number, 0 | 1][] = [
      [20.2 * TILE, 13.5 * TILE, 0],
      [27.8 * TILE, 13.5 * TILE, 1],
      [39.2 * TILE, 10.4 * TILE, 0],
      [16.6 * TILE, 7.6 * TILE, 1],
      [11.4 * TILE, 8.4 * TILE, 0],
      [17.6 * TILE, 24.6 * TILE, 1],
      [31.5 * TILE, 25.3 * TILE, 0],
    ];
    giftSpots.forEach(([x, y, v], idx) => {
      const img = s.add
        .image(x, y, v === 0 ? gift0 : gift1)
        .setName(`xmas:gift:${idx}`)
        .setOrigin(0.5, 1)
        .setDepth(y);
      this.staticObjs.push(img);
    });

    // Twin Golden Illuminated Reindeer on the plaza, clear of the carts and the restroom
    const deerKey = this.ensureTexture('xmas:reindeer-statue', paintReindeerSculpture);
    const deerWest = s.add
      .image(21.6 * TILE, 18.8 * TILE, deerKey)
      .setName('xmas:reindeer:west')
      .setOrigin(0.5, 1)
      .setFlipX(true)
      .setDepth(18.8 * TILE);
    const deerEast = s.add
      .image(29 * TILE, 16.9 * TILE, deerKey)
      .setName('xmas:reindeer:east')
      .setOrigin(0.5, 1)
      .setDepth(16.9 * TILE);
    this.staticObjs.push(deerWest, deerEast);

    // 11. Festive Lamppost Pine & Crimson Bow Wraps (all TOWN_LAMPS + Cầu Hóa An bridge lamps)
    const bowKey = this.ensureTexture('xmas:lamp-bow', paintLamppostBow);
    for (let i = 0; i < TOWN_LAMPS.length; i++) {
      const l = TOWN_LAMPS[i]!;
      const lx = l.x * TILE;
      const ly = l.y * TILE;
      const bow = s.add
        .image(lx, ly - 32, bowKey)
        .setName(`xmas:lamp-bow:${i}`)
        .setOrigin(0.5, 0.5)
        .setDepth(ly + 2);
      this.staticObjs.push(bow);
      this.bulbs.push(
        { x: lx - 7, y: ly - 48, color: 0xef4444, phase: phaseCursor++ * 0.7, size: 2.3 },
        { x: lx + 7, y: ly - 48, color: 0x22c55e, phase: phaseCursor++ * 0.7, size: 2.3 },
      );
    }

    // Bridge railing fairy lights & bows along Cầu Hóa An (`PIER`)
    for (let py = PIER.y + 24; py < PIER.y + PIER.h - 20; py += 56) {
      const bL = s.add
        .image(PIER.x - 7, py + 4, bowKey)
        .setScale(0.75)
        .setDepth(py + 6);
      const bR = s.add
        .image(PIER.x + PIER.w + 7, py + 4, bowKey)
        .setScale(0.75)
        .setDepth(py + 6);
      this.staticObjs.push(bL, bR);
    }

    // 12. Overhead Catenary Fairy Light Strands (Plaza Starburst, Main Avenue, Fences & Cầu Hóa An Bridge!)
    // Starburst string lights radiating from the Giant Christmas Tree crown to the 4 plaza corners & bollards
    const treeCrownX = treeX;
    const treeCrownY = treeY - 122;
    this.addGarland(treeCrownX, treeCrownY, 19 * TILE, 13 * TILE - 18, 16);
    this.addGarland(treeCrownX, treeCrownY, 28 * TILE, 13 * TILE - 18, 16);
    this.addGarland(treeCrownX, treeCrownY, 19 * TILE, 19 * TILE - 18, 14);
    // This one is tied to the street lamp past the corner.
    this.addGarland(treeCrownX, treeCrownY, 31 * TILE, 19 * TILE - 50, 14);

    // Main North Avenue festive street string lights spanning across the whole Town!
    this.addGarland(4 * TILE, 294, 10 * TILE, 284, 14);
    this.addGarland(10 * TILE, 284, 21 * TILE, 284, 22);
    this.addGarland(21 * TILE, 284, 35 * TILE, 332, 24);
    this.addGarland(35 * TILE, 332, 44 * TILE, 304, 16);

    // West & South avenues
    this.addGarland(10 * TILE, 10 * TILE - 48, 10 * TILE, 19 * TILE - 48, 10);
    this.addGarland(10 * TILE, 19 * TILE - 48, 10 * TILE, 25 * TILE - 48, 10);

    // Cầu Hóa An bridge railings
    this.addGarland(PIER.x - 6, PIER.y + 12, PIER.x - 6, PIER.y + PIER.h - 24, 0, 12);
    this.addGarland(PIER.x + PIER.w + 6, PIER.y + 12, PIER.x + PIER.w + 6, PIER.y + PIER.h - 24, 0, 12);

    // Fences draped with colorful mini lights
    for (const f of TOWN_FENCES) {
      const fx0 = f.x * TILE;
      const fx1 = fx0 + (f.segments - 1) * 16;
      const fy = f.y * TILE - 10;
      this.addGarland(fx0, fy, fx1, fy, 4, Math.max(5, f.segments));
    }

    // 13. Batched Single-Pass Graphics Layers (above night darkness mask 2600 so lights & snow POP!)
    this.lightsGfx = s.add.graphics().setDepth(2655);
    this.snowGfx = s.add.graphics().setDepth(2750);
    this.trailGfx = s.add.graphics().setDepth(2860);

    // 14. Santa Claus & 4 Galloping Reindeer Sleigh Sprite Sheet (4 frames) + Ground Shadow + Rudolph Glow + Callout
    for (let f = 0; f < 4; f++) {
      const idx = f as 0 | 1 | 2 | 3;
      this.ensureTexture(`xmas:santa:${idx}`, () => paintSantaSleighFrame(idx));
    }
    for (let v = 0; v < 3; v++) {
      const variant = v as 0 | 1 | 2;
      this.ensureTexture(`xmas:para-gift:${variant}`, () => paintParachuteGift(variant));
    }

    const rudolphGlowKey = this.ensureRadialGlow('xmas:glow:rudolph', 22, [
      [0.0, 'rgba(255, 70, 90, 0.95)'],
      [0.35, 'rgba(239, 68, 68, 0.55)'],
      [0.75, 'rgba(239, 68, 68, 0.14)'],
      [1.0, 'rgba(239, 68, 68, 0)'],
    ]);

    this.santaShadow = s.add.ellipse(-300, 400, 140, 26, 0x0f172a, 0.24).setDepth(1550).setVisible(false);

    this.santaSprite = s.add
      .image(-300, 260, 'xmas:santa:0')
      .setName('xmas:santa-sleigh')
      .setOrigin(0.5, 0.5)
      .setScale(0.84)
      .setDepth(2880)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });
    this.santaSprite.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (ptr.button !== 0 || useUi.getState().openModalCount > 0) return;
      this.celebrateSantaClick();
    });

    this.rudolphGlow = s.add
      .image(-300, 260, rudolphGlowKey)
      .setDepth(2890)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);

    this.santaCallout = s.add
      .text(-300, 200, SANTA_CALLOUTS[0]!, {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: 'rgba(127, 29, 29, 0.92)',
        padding: { x: 10, y: 5 },
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(2910)
      .setVisible(false);

    // 15. Seed 3-Layer Parallax Snowflakes
    this.initSnowflakes();
  }

  private addGarland(x1: number, y1: number, x2: number, y2: number, sag: number, steps?: number) {
    this.garlands.push({ x1, y1, x2, y2, sag });
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const count = steps ?? Math.max(4, Math.floor(dist / 22));
    for (let i = 1; i < count; i++) {
      const u = i / count;
      const x = x1 + (x2 - x1) * u;
      const y = y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag;
      this.bulbs.push({
        x,
        y,
        color: FESTIVE_COLORS[(this.bulbs.length + i) % FESTIVE_COLORS.length]!,
        phase: (this.bulbs.length + i) * 0.48,
        size: 2.3,
      });
    }
  }

  private initSnowflakes() {
    this.snowflakes.length = 0;
    const count = 150;
    for (let i = 0; i < count; i++) {
      const layer = (i % 3) as 0 | 1 | 2;
      this.snowflakes.push({
        x: Math.random() * MAP_WIDTH,
        y: Math.random() * MAP_HEIGHT,
        vx: (Math.random() - 0.5) * (layer === 2 ? 16 : 8),
        vy:
          layer === 0
            ? 14 + Math.random() * 10
            : layer === 1
              ? 26 + Math.random() * 14
              : 42 + Math.random() * 20,
        size: layer === 0 ? 1.5 : layer === 1 ? 2.4 : 3.6,
        layer,
        phase: Math.random() * Math.PI * 2,
        alpha: layer === 0 ? 0.55 : layer === 1 ? 0.78 : 0.92,
      });
    }
  }

  public isActive(): boolean {
    return this.enabled;
  }

  public celebrateChristmasTree() {
    if (!this.enabled || this.destroyed) return;
    const now = Date.now();
    if (now - this.lastTreeClickAt < 1100) return;
    this.lastTreeClickAt = now;
    play('christmas_chime');
    const wish = CHRISTMAS_WISHES[Math.floor(Math.random() * CHRISTMAS_WISHES.length)]!;
    this.spawnSparkleBurst(
      this.starWorldPos.x,
      this.starWorldPos.y + 42,
      26,
      [0xfef08a, 0xef4444, 0x22c55e, 0x38bdf8, 0xffffff],
    );
    useUi.getState().toast({
      kind: 'reward',
      title: '🎄 Cây Thông Giáng Sinh Quảng Trường',
      body: wish,
    });
  }

  private celebrateSantaClick() {
    if (!this.enabled || !this.santaFlight.active || !this.santaSprite) return;
    play('santa_bells');
    const sx = this.santaSprite.x;
    const sy = this.santaSprite.y;
    this.spawnSparkleBurst(sx, sy, 28, [0xfef08a, 0xef4444, 0xffffff, 0x38bdf8]);
    this.spawnParachuteGift(sx, sy + 20);
    useUi.getState().toast({
      kind: 'reward',
      title: '🎅 Ho Ho Ho! Ông Già Noel Biên Hòa',
      body: 'Ông Già Noel vừa vẫy tay chào bạn và thả thêm hộp quà lấp lánh xuống thị trấn!',
    });
  }

  private spawnSparkleBurst(x: number, y: number, count: number, palette: readonly number[]) {
    const now = this.scene.time.now;
    for (let i = 0; i < count; i++) {
      if (this.sparkles.length >= 160) this.sparkles.shift();
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 28 + Math.random() * 76;
      this.sparkles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        bornAt: now,
        life: 700 + Math.random() * 650,
        color: palette[i % palette.length]!,
        size: 1.5 + Math.random() * 2.2,
      });
    }
  }

  private spawnParachuteGift(x: number, y: number) {
    if (this.destroyed || this.parachuteDrops.length >= 8) return;
    const variant = Math.floor(Math.random() * 3) as 0 | 1 | 2;
    const sprite = this.scene.add.image(x, y, `xmas:para-gift:${variant}`).setOrigin(0.5, 0.5).setDepth(2870);
    this.parachuteDrops.push({
      sprite,
      x,
      y,
      targetY: Math.min(MAP_HEIGHT - 80, y + 180 + Math.random() * 140),
      vy: 42 + Math.random() * 18,
      swayPhase: Math.random() * Math.PI * 2,
    });
  }

  /** Launches Santa Claus & His 4 Galloping Reindeer across the Biên Hòa Town sky! */
  public triggerSantaFlyby(nowTime?: number, playAudio = true) {
    if (!this.enabled || this.destroyed) return;
    this.buildIfNeeded();
    const t = nowTime ?? this.scene.time.now;
    const idx = this.santaFlightIndex++;
    const dir: 1 | -1 = idx % 2 === 0 ? 1 : -1;

    // Frame flight path smoothly through the player's current camera view OR hero Plaza vista!
    const cam = this.scene.cameras?.main;
    const viewMidY =
      cam && cam.worldView.height > 0
        ? Phaser.Math.Clamp(cam.worldView.y + cam.worldView.height * 0.34, 150, MAP_HEIGHT - 220)
        : 340;

    this.santaFlight = {
      active: true,
      dir,
      startX: dir === 1 ? -190 : MAP_WIDTH + 190,
      endX: dir === 1 ? MAP_WIDTH + 190 : -190,
      baseY: viewMidY,
      arcAmp: 34 + (idx % 3) * 10,
      startedAt: t,
      durationMs: 14_500,
      nextDropProgress: 0.22,
      lastTrailAt: 0,
      calloutText: SANTA_CALLOUTS[idx % SANTA_CALLOUTS.length]!,
    };

    this.santaSprite?.setVisible(true).setFlipX(dir === -1);
    this.santaShadow?.setVisible(true);
    this.rudolphGlow?.setVisible(true);
    this.santaCallout?.setText(this.santaFlight.calloutText).setVisible(true);
    if (playAudio && !isReducedMotion()) {
      play('santa_bells');
    }
  }

  /** Positions Santa cleanly mid-flight over Quảng Trường for static/reduced-motion snapshots if requested. */
  public snapSantaAt(worldX: number, worldY: number, dir: 1 | -1 = 1) {
    if (!this.enabled) this.setEnabled(true, this.scene.time.now);
    this.buildIfNeeded();
    this.santaFlight.active = true;
    this.santaFlight.dir = dir;
    this.santaFlight.startedAt = this.scene.time.now - this.santaFlight.durationMs * 0.48;
    this.santaFlight.startX = dir === 1 ? worldX - 760 : worldX + 760;
    this.santaFlight.endX = dir === 1 ? worldX + 760 : worldX - 760;
    this.santaFlight.baseY = worldY;
    this.santaFlight.arcAmp = 28;
    this.santaSprite
      ?.setTexture('xmas:santa:1')
      .setFlipX(dir === -1)
      .setPosition(worldX, worldY)
      .setRotation(0)
      .setVisible(true);
    this.santaShadow?.setPosition(worldX, worldY + 114).setVisible(true);
    const noseOffsetX = dir === 1 ? 91 : -91;
    this.rudolphGlow?.setPosition(worldX + noseOffsetX, worldY - 5).setVisible(true);
    this.santaCallout
      ?.setText(SANTA_CALLOUTS[0]!)
      .setPosition(worldX - dir * 24, worldY - 34)
      .setVisible(true);
    // Reset preview sparkles & parachute drops cleanly so re-snapping never stacks duplicates
    this.sparkles.length = 0;
    for (const d of this.parachuteDrops) d.sprite.destroy();
    this.parachuteDrops.length = 0;
    for (let i = 0; i < 20; i++) {
      this.sparkles.push({
        x: worldX - dir * (60 + i * 10),
        y: worldY + 10 + Math.sin(i * 0.55) * 7,
        vx: -dir * 8,
        vy: 8,
        bornAt: this.scene.time.now,
        life: 3000,
        color: FESTIVE_COLORS[i % FESTIVE_COLORS.length]!,
        size: Math.max(1.2, 2.5 - i * 0.07),
      });
    }
    this.spawnParachuteGift(worldX - dir * 88, worldY + 52);
    this.spawnParachuteGift(worldX - dir * 165, worldY + 96);
  }

  private setEnabled(next: boolean, time: number) {
    if (this.enabled === next && (next ? this.built : true)) return;
    this.enabled = next;

    if (next) {
      this.buildIfNeeded();
      for (const obj of this.staticObjs) {
        if ('setVisible' in obj && typeof obj.setVisible === 'function') {
          (obj as Phaser.GameObjects.Image).setVisible(true);
        }
      }
      for (const obj of this.interactiveObjs) {
        if (obj.input) obj.input.enabled = true;
      }
      for (const fObj of this.fountainObjs) {
        if (fObj.scene && 'setVisible' in fObj && typeof fObj.setVisible === 'function') {
          (fObj as Phaser.GameObjects.Image).setVisible(false);
        }
      }
      // Apply crisp winter frost tint on border woodland trees
      this.originalTreeTints.forEach((_orig, img) => {
        if (img.scene) img.setTint(0xdceeff);
      });
      this.lightsGfx?.setVisible(true);
      this.snowGfx?.setVisible(true);
      this.trailGfx?.setVisible(true);
      // Schedule first magical Santa flyby shortly after entering/enabling Christmas!
      this.nextAutoSantaAt = time + 5500;
    } else {
      for (const obj of this.staticObjs) {
        if ('setVisible' in obj && typeof obj.setVisible === 'function') {
          (obj as Phaser.GameObjects.Image).setVisible(false);
        }
      }
      for (const obj of this.interactiveObjs) {
        if (obj.input) obj.input.enabled = false;
      }
      for (const fObj of this.fountainObjs) {
        if (fObj.scene && 'setVisible' in fObj && typeof fObj.setVisible === 'function') {
          (fObj as Phaser.GameObjects.Image).setVisible(true);
        }
      }
      // Restore exact original woodland tree tints
      this.originalTreeTints.forEach((orig, img) => {
        if (img.scene) img.setTint(orig);
      });
      this.lightsGfx?.clear().setVisible(false);
      this.snowGfx?.clear().setVisible(false);
      this.trailGfx?.clear().setVisible(false);
      this.stopSantaFlight();
    }
  }

  private stopSantaFlight() {
    this.santaFlight.active = false;
    this.santaSprite?.setVisible(false);
    this.santaShadow?.setVisible(false);
    this.rudolphGlow?.setVisible(false);
    this.santaCallout?.setVisible(false);
    for (const d of this.parachuteDrops) d.sprite.destroy();
    this.parachuteDrops.length = 0;
    this.sparkles.length = 0;
  }

  public update(time: number, delta: number, weather: WeatherTelemetry) {
    if (this.destroyed) return;
    const concept = weather.townConcept ?? DEFAULT_TOWN_CONCEPT;
    const shouldBeOn = concept === 'christmas';
    if (shouldBeOn !== this.enabled || (shouldBeOn && !this.built)) {
      this.setEnabled(shouldBeOn, time);
    }
    if (!this.enabled) return;

    const ui = useUi.getState();
    const reduced = isReducedMotion();
    const isPerf = ui.graphicsQuality === 'performance';
    const dt = Math.min(delta, 50) / 1000;

    // 1. Admin real-time "Call Santa Now!" broadcast listener
    if (weather.santaFlybyAt && weather.santaFlybyAt !== this.lastSyncedSantaTriggerAt) {
      const isFresh = Date.now() - weather.santaFlybyAt < 20_000;
      this.lastSyncedSantaTriggerAt = weather.santaFlybyAt;
      if (isFresh) {
        this.triggerSantaFlyby(time, true);
      }
    }

    // 2. Automatic periodic Santa Claus flyby (~38s interval, disabled under reducedMotion)
    if (!reduced && !this.santaFlight.active && time >= this.nextAutoSantaAt) {
      this.triggerSantaFlyby(time, false);
      this.nextAutoSantaAt = time + 38_000;
    }

    // 3. Determine night/dusk luminance boost (extra luminous fairy lights & halos after sunset!)
    const h = weather.solarHour;
    const isNight = h >= 18.0 || h < 6.0;
    const isDusk = (h >= 16.5 && h < 18.0) || (h >= 6.0 && h < 7.2);
    const glowFactor = isNight ? 1.0 : isDusk ? 0.68 : 0.34;

    // Pulse Hero Tree & Star Topper glow halos subtly (warm cozy glow, never washed out!)
    if (this.treeAuraGlow) {
      const pulse = reduced ? 1 : 0.94 + Math.sin(time * 0.0024) * 0.06;
      this.treeAuraGlow.setAlpha((isNight ? 0.42 : isDusk ? 0.26 : 0.12) * pulse);
      this.treeAuraGlow.setScale(pulse);
    }
    if (this.starGlow) {
      const sp = reduced ? 1 : 0.9 + Math.sin(time * 0.005) * 0.14;
      this.starGlow.setAlpha((isNight ? 0.68 : 0.38) * sp);
      this.starGlow.setScale(0.85 + sp * 0.2);
    }

    // 4. Twinkling Multi-Color Fairy Lights & Catenary Garlands (throttled cleanly to ~20Hz for ultra-low CPU!)
    if (this.lightsGfx && time - this.lastLightDrawAt >= (isPerf ? 110 : 50)) {
      this.lastLightDrawAt = time;
      this.renderLights(time, glowFactor, reduced);
    }

    // 5. 3-Layer Drifting Snowfall
    this.updateAndRenderSnow(time, dt, weather.windSpeedKmh, isPerf, reduced);

    // 6. Santa Claus & 4 Reindeer Sky Parade + Falling Parachute Gifts + Stardust Trail
    this.updateSantaAndTrails(time, dt, reduced);
  }

  private renderLights(time: number, glowFactor: number, reduced: boolean) {
    const g = this.lightsGfx;
    if (!g) return;
    g.clear();

    const cam = this.scene.cameras?.main;
    const vw = cam?.worldView;
    const pad = 48;

    // Draw dark catenary wire curves first (subtle day & night framing)
    g.lineStyle(1.4, 0x1e293b, 0.52);
    for (let i = 0; i < this.garlands.length; i++) {
      const s = this.garlands[i]!;
      const segs = 10;
      g.beginPath();
      for (let k = 0; k <= segs; k++) {
        const u = k / segs;
        const x = s.x1 + (s.x2 - s.x1) * u;
        const y = s.y1 + (s.y2 - s.y1) * u + Math.sin(u * Math.PI) * s.sag;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }

    // Draw frustum-culled twinkling fairy bulbs with soft colored halos
    const tSec = time * 0.0042;
    for (let i = 0; i < this.bulbs.length; i++) {
      const b = this.bulbs[i]!;
      if (
        vw &&
        vw.width > 0 &&
        (b.x < vw.x - pad || b.x > vw.x + vw.width + pad || b.y < vw.y - pad || b.y > vw.y + vw.height + pad)
      ) {
        continue;
      }
      const tw = reduced ? 0.9 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec + b.phase));
      const haloR = b.size * (1.25 + glowFactor * 0.95) * (0.85 + tw * 0.22);

      // Crisp jewel-like colored bloom halo (never oversized pastel blobs!)
      g.fillStyle(b.color, (0.1 + glowFactor * 0.17) * tw);
      g.fillCircle(b.x, b.y, haloR);

      // Vivid jewel bulb core
      g.fillStyle(b.color, 0.78 + tw * 0.22);
      g.fillCircle(b.x, b.y, b.size * 0.72);

      // Crisp incandescent white sparkle pixel center
      if (tw > 0.62) {
        g.fillStyle(0xffffff, 0.92 * tw);
        g.fillRect(Math.round(b.x - 0.5), Math.round(b.y - 0.5), 1.5, 1.5);
      }
    }
  }

  private updateAndRenderSnow(time: number, dt: number, windKmh: number, isPerf: boolean, reduced: boolean) {
    const g = this.snowGfx;
    if (!g) return;
    g.clear();

    const cam = this.scene.cameras?.main;
    const vw = cam?.worldView;
    const maxFlakes = isPerf ? 55 : this.snowflakes.length;
    const windDrift = Math.max(10, Math.min(48, windKmh * 1.4));
    const tSec = time * 0.0018;

    for (let i = 0; i < maxFlakes; i++) {
      const f = this.snowflakes[i]!;
      if (!reduced) {
        f.x += (f.vx + windDrift * (0.35 + f.layer * 0.28) + Math.sin(tSec + f.phase) * 14) * dt;
        f.y += f.vy * dt;
        if (f.x > MAP_WIDTH + 8) f.x -= MAP_WIDTH + 16;
        if (f.x < -8) f.x += MAP_WIDTH + 16;
        if (f.y > MAP_HEIGHT + 8) {
          f.y = -6;
          f.x = Math.random() * MAP_WIDTH;
        }
      }

      if (
        vw &&
        vw.width > 0 &&
        (f.x < vw.x - 12 || f.x > vw.x + vw.width + 12 || f.y < vw.y - 12 || f.y > vw.y + vw.height + 12)
      ) {
        continue;
      }

      // Soft outer halo for foreground snow crystals
      if (f.layer === 2) {
        g.fillStyle(0xe0f2fe, f.alpha * 0.34);
        g.fillCircle(f.x, f.y, f.size * 1.45);
      }
      g.fillStyle(0xffffff, f.alpha);
      if (f.layer === 0) {
        g.fillRect(Math.round(f.x), Math.round(f.y), 2, 2);
      } else {
        g.fillCircle(f.x, f.y, f.size * 0.55);
      }
    }
  }

  private updateSantaAndTrails(time: number, dt: number, reduced: boolean) {
    const sf = this.santaFlight;
    if (sf.active && this.santaSprite && this.santaShadow && this.rudolphGlow && this.santaCallout) {
      if (!reduced) {
        const progress = (time - sf.startedAt) / sf.durationMs;
        if (progress >= 1) {
          sf.active = false;
          this.santaSprite.setVisible(false);
          this.santaShadow.setVisible(false);
          this.rudolphGlow.setVisible(false);
          this.santaCallout.setVisible(false);
        } else {
          const x = sf.startX + (sf.endX - sf.startX) * progress;
          const y = sf.baseY - Math.sin(progress * Math.PI) * sf.arcAmp + Math.sin(time * 0.007) * 5;

          // Animate 4-frame galloping reindeer + waving Santa at 8 FPS
          const frameIdx = Math.floor(time / 125) % 4;
          if (frameIdx !== this.lastSantaFrameIdx) {
            this.lastSantaFrameIdx = frameIdx;
            this.santaSprite.setTexture(`xmas:santa:${frameIdx}`);
          }

          this.santaSprite.setPosition(x, y);
          // Subtle pitch tilt following flight curve
          const slope = -Math.cos(progress * Math.PI) * 0.075 * sf.dir;
          this.santaSprite.setRotation(slope);

          // Ground shadow glides below across rooftops & plaza
          this.santaShadow.setPosition(x, y + 114 + Math.sin(progress * Math.PI) * 24);

          // Rudolph's glowing bright-red nose pulse
          const noseOffsetX = sf.dir === 1 ? 91 : -91;
          const nosePulse = 0.8 + 0.35 * Math.sin(time * 0.015);
          this.rudolphGlow
            .setPosition(x + noseOffsetX, y - 5)
            .setScale(nosePulse)
            .setAlpha(0.92);

          // Floating festive callout beside Santa
          this.santaCallout.setPosition(x - sf.dir * 24, y - 34);

          // Emit shimmering golden stardust ribbon behind sleigh runners
          if (time - sf.lastTrailAt >= 48) {
            sf.lastTrailAt = time;
            const tailX = x - sf.dir * 96;
            const tailY = y + 16 + (Math.random() - 0.5) * 14;
            if (this.sparkles.length >= 160) this.sparkles.shift();
            this.sparkles.push({
              x: tailX,
              y: tailY,
              vx: -sf.dir * (18 + Math.random() * 20),
              vy: 6 + Math.random() * 14,
              bornAt: time,
              life: 1100 + Math.random() * 500,
              color: FESTIVE_COLORS[Math.floor(Math.random() * 2) === 0 ? 0 : 5]!,
              size: 1.8 + Math.random() * 1.8,
            });
          }

          // Drop glowing parachute gift boxes at intervals across Town!
          if (progress >= sf.nextDropProgress && progress <= 0.84) {
            sf.nextDropProgress += 0.16;
            this.spawnParachuteGift(x - sf.dir * 45, y + 18);
          }
        }
      }
    }

    // Update drifting parachute gift boxes
    for (let i = this.parachuteDrops.length - 1; i >= 0; i--) {
      const d = this.parachuteDrops[i]!;
      if (!reduced) {
        d.y += d.vy * dt;
        const sway = Math.sin(time * 0.004 + d.swayPhase) * 18;
        d.sprite.setPosition(d.x + sway, d.y);
        d.sprite.setRotation(Math.cos(time * 0.004 + d.swayPhase) * 0.14);
        if (d.y >= d.targetY) {
          this.spawnSparkleBurst(d.x + sway, d.y, 14, FESTIVE_COLORS);
          d.sprite.destroy();
          this.parachuteDrops.splice(i, 1);
        }
      }
    }

    // Render golden stardust & celebratory sparkle motes
    const tg = this.trailGfx;
    if (!tg) return;
    tg.clear();
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const m = this.sparkles[i]!;
      const elapsed = time - m.bornAt;
      if (!reduced && elapsed >= m.life) {
        this.sparkles.splice(i, 1);
        continue;
      }
      if (!reduced) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.vy += 18 * dt;
      }
      const alpha = reduced ? 0.85 : Math.max(0, 1 - elapsed / m.life);
      tg.fillStyle(m.color, alpha * 0.45);
      tg.fillCircle(m.x, m.y, m.size * 2.1);
      tg.fillStyle(m.color, alpha);
      tg.fillRect(Math.round(m.x - m.size * 0.5), Math.round(m.y - m.size * 0.5), m.size, m.size);
      tg.fillStyle(0xffffff, alpha * 0.9);
      tg.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
    }
  }

  public destroy() {
    this.destroyed = true;
    this.stopSantaFlight();
    // Restore original woodland tints safely if scene still alive
    this.originalTreeTints.forEach((orig, img) => {
      if (img.scene) img.setTint(orig);
    });
    this.originalTreeTints.clear();
    for (const fObj of this.fountainObjs) {
      if (fObj.scene && 'setVisible' in fObj && typeof fObj.setVisible === 'function') {
        (fObj as Phaser.GameObjects.Image).setVisible(true);
      }
    }
    this.fountainObjs.length = 0;

    for (const obj of this.staticObjs) obj.destroy();
    this.staticObjs.length = 0;
    this.interactiveObjs.length = 0;
    this.lightsGfx?.destroy();
    this.lightsGfx = null;
    this.snowGfx?.destroy();
    this.snowGfx = null;
    this.trailGfx?.destroy();
    this.trailGfx = null;
    this.santaSprite?.destroy();
    this.santaSprite = null;
    this.santaShadow?.destroy();
    this.santaShadow = null;
    this.rudolphGlow?.destroy();
    this.rudolphGlow = null;
    this.santaCallout?.destroy();
    this.santaCallout = null;
    this.treeAuraGlow = null;
    this.starGlow = null;
    this.bulbs.length = 0;
    this.garlands.length = 0;
    this.snowflakes.length = 0;
    this.built = false;
    this.enabled = false;
  }
}
