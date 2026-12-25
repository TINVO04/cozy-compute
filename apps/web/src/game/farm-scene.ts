import { letterFarmSigns } from '../art/farm-signs';
import {
  ANIMALS,
  CROPS,
  FARM_ALL_PLOT_TOTAL,
  FARM_BEEHIVE_SLOTS,
  FARM_BLOCKERS,
  FARM_GARDEN,
  FARM_GATE_PORTAL,
  FARM_HEIGHT,
  FARM_ORCHARD_SLOTS,
  FARM_PLOT_BEDS,
  FARM_PLOT_TOTAL,
  FARM_POIS,
  FARM_VALLEY_BLOCKERS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_BEDS,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_PLOT_TOTAL,
  FARM_VALLEY_POIS,
  FARM_VALLEY_PORTAL,
  FARM_VALLEY_REQUIRED_LEVEL,
  FARM_VALLEY_RETURN_PORTAL,
  FARM_VALLEY_SCENERY,
  FARM_VALLEY_WATER_RECTS,
  FARM_VALLEY_WIDTH,
  FARM_WATER_RECTS,
  FARM_WIDTH,
  ORCHARD_TREES,
  TILE,
  farmValleyZoneAt,
  farmZoneAt,
  getAnyFarmPlotRect,
  getFarmItemMeta,
  getFarmPlotBed,
  pointInRect,
  type CropId,
  type FarmMapKind,
  type FarmPlotState,
  type FarmSnapshot,
  type FarmValleyZoneId,
  type FarmZoneId,
  type OrchardTreeSpecies,
  type Rect,
  type TractorSweepMode,
  type TractorTier,
} from '@cozy/game-data';
import type { Room } from 'colyseus.js';
import Phaser from 'phaser';
import { getAoEPlotIndices } from '../lib/farm-api';
import {
  emitFarmRefresh,
  getActiveFarmTool,
  onFarmVfx,
  useFarmUi,
  type FarmNearbyTarget,
  type FarmVfxEvent,
} from '../lib/farm-store';
import { play } from '../lib/sound';
import { sanitizeCanvasText } from '../lib/sanitize';
import { useUi } from '../lib/store';
import { FarmFloatingMarketManager, preloadFloatingMarketAssets } from './farm-floating-market';
import { FarmHelperVisualManager, preloadFarmHelperAssets } from './farm-helpers';
import { FarmLivestockManager, preloadFarmLivestockAssets } from './farm-livestock';
import { FarmLivingPropsSystem } from './farm-living-props';
import { isCanvasPointerEvent, isPrimaryCanvasPointerEvent } from './farm-pointer';
import { FarmTractorWorldSystem, preloadFarmTractorAssets } from './farm-tractor';
import { playFarmVfxEvent, preloadFarmVfx } from './farm-vfx';
import { net } from './net';
import { PrecipitationSystem } from './precipitation-system';
import { loadTiledFarmMap, preloadTiledFarmAssets, type LoadedTiledFarmMap } from './tiled-farm';
import { calculateBienHoaLighting } from './weather-engine';

export type FarmPlotData = FarmPlotState;

const CROP_ROW_INDEX: Record<CropId, number> = {
  crop_rice: 0,
  crop_corn: 1,
  crop_watermelon: 2,
  crop_tomato: 3,
  crop_chili: 4,
  crop_carrot: 5,
  crop_sunflower: 6,
  crop_strawberry: 7,
  crop_golden_lotus: 8,
  crop_jasmine: 9,
  crop_lavender: 10,
  crop_oolong_tea: 11,
  crop_robusta_coffee: 12,
  crop_velvet_rose: 13,
};

const ORCHARD_ROW_INDEX: Record<OrchardTreeSpecies, number> = {
  tree_mango: 0,
  tree_orange: 1,
  tree_pomelo: 2,
  tree_durian: 3,
};

const WOODLAND_TEXTURES = [
  'farm:foliage:oak_tree',
  'farm:foliage:oak_tree',
  'farm:foliage:blossom_tree',
  'farm:foliage:coconut_palm',
  'farm:foliage:bamboo_cluster',
  'farm:foliage:banana_clump',
] as const;

const VALLEY_WOODLAND_TEXTURES = [
  'farm:foliage:blossom_tree',
  'farm:foliage:oak_tree',
  'farm:foliage:blossom_tree',
  'farm:foliage:coconut_palm',
  'farm:foliage:bamboo_cluster',
] as const;

interface OverhangEntry {
  sprite: Phaser.GameObjects.Image;
  occludeRect: Rect;
  normalAlpha: number;
  fadedAlpha: number;
}

interface WorldInteractable {
  target: FarmNearbyTarget;
  radius: number;
  run?: () => void;
}

function typing(): boolean {
  const el = document.activeElement;
  return (
    !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
  );
}

/**
 * Computes contiguous AoE plot indices inside the same bed (matching server AoE reach 1/3/6/9).
 */
function computeAoePlotIndices(anchorIndex: number, aoeCount: number): number[] {
  if (aoeCount <= 1) return [anchorIndex];
  const bed = getFarmPlotBed(anchorIndex);
  const local = anchorIndex - bed.startIndex;
  const startCol = local % bed.cols;
  const startRow = Math.floor(local / bed.cols);
  const out: number[] = [];

  if (aoeCount === 3) {
    for (let dc = -1; dc <= 1; dc++) {
      const c = startCol + dc;
      if (c >= 0 && c < bed.cols) out.push(bed.startIndex + startRow * bed.cols + c);
    }
  } else {
    const radC = 1;
    const radR = aoeCount >= 9 ? 1 : 0;
    for (let dr = -radR; dr <= (aoeCount === 6 ? 1 : radR); dr++) {
      for (let dc = -radC; dc <= radC; dc++) {
        const c = startCol + dc;
        const r = startRow + dr;
        if (c >= 0 && c < bed.cols && r >= 0 && r < bed.rows) {
          out.push(bed.startIndex + r * bed.cols + c);
        }
      }
    }
  }
  return out.slice(0, aoeCount);
}

export function preloadFarmWorldAssets(scene: Phaser.Scene, mapKind: FarmMapKind = 'farm'): void {
  preloadTiledFarmAssets(scene, mapKind);
  preloadFarmLivestockAssets(scene);
  preloadFarmTractorAssets(scene);
  preloadFarmHelperAssets(scene);
  if (mapKind === 'farm_valley') {
    preloadFloatingMarketAssets(scene);
  }
  preloadFarmVfx();

  const sharedImages: [string, string][] = [
    ['farm:foliage:oak_tree', '/farm/foliage/oak_tree.png'],
    ['farm:foliage:blossom_tree', '/farm/foliage/blossom_tree.png'],
    ['farm:foliage:coconut_palm', '/farm/foliage/coconut_palm.png'],
    ['farm:foliage:bamboo_cluster', '/farm/foliage/bamboo_cluster.png'],
    ['farm:foliage:banana_clump', '/farm/foliage/banana_clump.png'],
    ['farm:lantern_post', '/farm/buildings/farm_lantern_post.png'],
    ['farm:bench', '/farm/buildings/garden_bench.png'],
    ['farm:flower_cart', '/farm/buildings/flower_cart.png'],
    ['farm:hay_bales', '/farm/buildings/hay_bales.png'],
    ['farm:produce_crates', '/farm/buildings/produce_crates.png'],
    ['farm:tractor', '/farm/buildings/tractor.png'],
  ];

  const mainImages: [string, string][] = [
    ['farm:homestead_house', '/farm/buildings/farmhouse_base.png'],
    ['farm:homestead_house:over', '/farm/buildings/farmhouse_overhang.png'],
    ['farm:shop_bac_sau', '/farm/buildings/shop_bac_sau_base.png'],
    ['farm:shop_bac_sau:over', '/farm/buildings/shop_bac_sau_overhang.png'],
    ['farm:silo_warehouse', '/farm/buildings/silo_barn_base.png'],
    ['farm:silo_warehouse:over', '/farm/buildings/silo_barn_overhang.png'],
    ['farm:artisan_mill', '/farm/buildings/artisan_mill_base.png'],
    ['farm:artisan_mill:over', '/farm/buildings/artisan_mill_overhang.png'],
    ['farm:windmill_sails', '/farm/buildings/windmill_sails.png'],
    ['farm:greenhouse', '/farm/buildings/greenhouse_base.png'],
    ['farm:greenhouse:over', '/farm/buildings/greenhouse_overhang.png'],
    ['farm:gate_arch', '/farm/buildings/gate_arch_base.png'],
    ['farm:gate_arch:over', '/farm/buildings/gate_arch_overhang.png'],
    ['farm:valley_gate_arch', '/farm/buildings/valley_gate_arch_base.png'],
    ['farm:valley_gate_arch:over', '/farm/buildings/valley_gate_arch_overhang.png'],
    ['farm:order_board', '/farm/buildings/order_board.png'],
    ['farm:poultry_coop', '/farm/buildings/chicken_coop.png'],
    ['farm:goat_pen', '/farm/buildings/goat_shelter.png'],
    ['farm:pig_pen', '/farm/buildings/pig_shelter.png'],
    ['farm:cattle_pasture', '/farm/buildings/cattle_barn.png'],
    ['farm:ancient_well', '/farm/buildings/wishing_well.png'],
    ['farm:pergola', '/farm/buildings/pergola_base.png'],
    ['farm:pergola:over', '/farm/buildings/pergola_overhang.png'],
    ['farm:duck_house', '/farm/buildings/duck_house.png'],
    ['farm:scarecrow', '/farm/buildings/scarecrow.png'],
  ];

  const valleyImages: [string, string][] = [
    ['farm:valley_return_arch', '/farm/buildings/valley_return_arch_base.png'],
    ['farm:valley_return_arch:over', '/farm/buildings/valley_return_arch_overhang.png'],
    ['farm:wharf_arch', '/farm/buildings/wharf_arch_base.png'],
    ['farm:wharf_arch:over', '/farm/buildings/wharf_arch_overhang.png'],
    ['farm:tractor_depot', '/farm/buildings/tractor_depot_base.png'],
    ['farm:tractor_depot:over', '/farm/buildings/tractor_depot_overhang.png'],
    ['farm:helper_lodge', '/farm/buildings/helper_lodge_base.png'],
    ['farm:helper_lodge:over', '/farm/buildings/helper_lodge_overhang.png'],
    ['farm:scarecrow_hub', '/farm/buildings/scarecrow_hub_base.png'],
    ['farm:flower_pavilion', '/farm/buildings/flower_pavilion_base.png'],
    ['farm:flower_pavilion:over', '/farm/buildings/flower_pavilion_overhang.png'],
    ['farm:wharf_lantern_post', '/farm/buildings/wharf_lantern_post.png'],
  ];

  const imagesToLoad = [...sharedImages, ...(mapKind === 'farm_valley' ? valleyImages : mainImages)];
  for (const [key, url] of imagesToLoad) {
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }

  const sheets: [string, string, number, number][] = [
    ['farm:plot_beds', '/farm/sprites/plot_beds.png', 112, 96],
    ['farm:crops_atlas', '/farm/sprites/crops_atlas.png', 112, 120],
    ['farm:sprinkler_basic', '/farm/buildings/sprinkler_basic.png', 40, 40],
    ['farm:sprinkler_gold', '/farm/buildings/sprinkler_gold.png', 40, 40],
    ...(mapKind === 'farm'
      ? ([
          ['farm:orchard_trees', '/farm/foliage/orchard_trees.png', 192, 224],
          ['farm:shipping_bin', '/farm/buildings/shipping_bin.png', 80, 72],
          ['farm:beehive', '/farm/buildings/beehive.png', 48, 56],
          ['farm:waterwheel_aerator', '/farm/buildings/waterwheel_aerator.png', 64, 64],
        ] as [string, string, number, number][])
      : []),
  ];
  for (const [key, url, frameWidth, frameHeight] of sheets) {
    if (!scene.textures.exists(key)) {
      scene.load.spritesheet(key, url, { frameWidth, frameHeight });
    }
  }
}

/**
 * Parameterized Phaser 3 controller powering BOTH:
 * - Main 64x44 Cozy Bien Hoa Farmstead (`mapKind: 'farm'`, plots 0..59, 17 zones)
 * - Connected 56x40 Thung Lũng Hoa & Cảng Chợ Nổi (`mapKind: 'farm_valley'`, plots 60..75, 8 zones)
 */
export class FarmWorldController {
  public livestock: FarmLivestockManager | null = null;
  public livingProps: FarmLivingPropsSystem | null = null;
  public tractorSystem: FarmTractorWorldSystem | null = null;
  public helperManager: FarmHelperVisualManager | null = null;
  public floatingMarket: FarmFloatingMarketManager | null = null;
  public precipSystem: PrecipitationSystem | null = null;
  public ambientOverlay: (Phaser.GameObjects.Image & { fillColor?: number }) | null = null;
  public farmLanternGlows: Phaser.GameObjects.Image[] = [];
  private farmLanternTweens: Phaser.Tweens.Tween[] = [];
  private lastLightingColor = -1;
  private lastLampAlpha = -1;
  private lastLanternTweensPaused: boolean | null = null;

  private loadedMap: LoadedTiledFarmMap | null = null;
  private plotBeds = new Map<number, Phaser.GameObjects.Image>();
  private plotCrops = new Map<number, Phaser.GameObjects.Image>();
  private plotCropSwayTweens = new Map<number, Phaser.Tweens.Tween>();
  private plotFertOverlays = new Map<number, Phaser.GameObjects.Image>();
  private plotSprinklers = new Map<number, Phaser.GameObjects.Sprite>();
  private orchardSprites = new Map<number, Phaser.GameObjects.Image>();
  private beehiveSprites = new Map<number, Phaser.GameObjects.Image>();
  private shippingBinSprite: Phaser.GameObjects.Image | null = null;
  private statusBadges = new Map<string, Phaser.GameObjects.Image>();
  private overhangs: OverhangEntry[] = [];
  private interactables: WorldInteractable[] = [];
  private hoverGraphics: Phaser.GameObjects.Graphics | null = null;
  private interactionHint: Phaser.GameObjects.Text | null = null;
  private keyE: Phaser.Input.Keyboard.Key | null = null;
  private unsubFarmStore: (() => void) | null = null;
  private unsubFarmVfx: (() => void) | null = null;
  private coopPopups = new Set<Phaser.GameObjects.Text>();
  private coopPopupTimers = new Set<Phaser.Time.TimerEvent>();
  private exiting = false;
  private destroyed = false;
  private spawnCooldownUntil = 0;

  private readonly plotStart: number;
  private readonly plotCount: number;
  private readonly mapWidth: number;
  private readonly mapHeight: number;

  private lastTargetScanAt = 0;

  constructor(
    private scene: Phaser.Scene,
    private getSelfPos: () => {
      x: number;
      y: number;
      vehicle?: string;
      dir?: number;
      moving?: boolean;
    } | null,
    public readonly mapKind: FarmMapKind = 'farm',
    private walkToAndInteractFn?: (x: number, y: number, onArrive: () => void, reachPx?: number) => void,
  ) {
    this.plotStart = mapKind === 'farm_valley' ? FARM_VALLEY_PLOT_START : 0;
    this.plotCount = mapKind === 'farm_valley' ? FARM_VALLEY_PLOT_TOTAL : FARM_PLOT_TOTAL;
    this.mapWidth = mapKind === 'farm_valley' ? FARM_VALLEY_WIDTH : FARM_WIDTH;
    this.mapHeight = mapKind === 'farm_valley' ? FARM_VALLEY_HEIGHT : FARM_HEIGHT;
  }

  private walkOrExecute(x: number, y: number, reachPx: number, action: () => void): void {
    const self = this.getSelfPos();
    if (!self || !this.walkToAndInteractFn || Math.hypot(self.x - x, self.y - y) <= reachPx) {
      action();
      return;
    }
    this.walkToAndInteractFn(x, y, action, reachPx);
  }

  init(): void {
    this.exiting = false;
    this.spawnCooldownUntil = Date.now() + 1200;
    this.interactables = [];
    this.overhangs = [];

    useFarmUi.getState().setActiveFarmMap(this.mapKind);
    useFarmUi.getState().registerWalkHandler((x, y, onArrive, reachPx) => {
      this.walkOrExecute(x, y, reachPx ?? 72, () => onArrive?.());
    });

    this.applyNearestFiltering();
    this.registerPropAnimations();

    // 1. Native Multi-Layer Tiled 1.10 Map + Y-Sorted Front Fences + Animated Water
    this.loadedMap = loadTiledFarmMap(this.scene, this.mapKind);

    // 2. Modular 2.5D Buildings, Overhangs, Portals & Woodland
    if (this.mapKind === 'farm_valley') {
      this.buildValleyArchitectureAndProps();
    } else {
      this.buildMainFarmArchitectureAndProps();
    }
    letterFarmSigns(this.scene);

    // 3. Crop Plots (0..59 on main farm; 60..75 on Flower Valley) + AoE / Tractor Sweep Graphics
    this.hoverGraphics = this.scene.add.graphics().setDepth(-3);
    this.buildPlotField();

    // 4. Orchard & Apiary (Main Farmstead)
    if (this.mapKind === 'farm') {
      this.buildOrchardAndApiary();
    }

    // 5. Living Props (Pond/Windmill/Smoke/Bees on farm; River/Petals/Lodge Smoke/Fireflies on valley)
    this.livingProps = new FarmLivingPropsSystem(this.scene, this.mapKind);
    this.livingProps.init(
      this.mapKind === 'farm_valley'
        ? FARM_VALLEY_WATER_RECTS[0]
        : (FARM_WATER_RECTS[0] ?? FARM_POIS.aquaculture_pond),
    );
    if (this.mapKind === 'farm') {
      const sails = this.scene.children.getByName('farm:estate:sails') as Phaser.GameObjects.Image | null;
      this.livingProps.setWindmillSails(sails);
    }

    // Register woodland & accent trees for gentle wind sway
    for (const obj of this.scene.children.list) {
      if (obj instanceof Phaser.GameObjects.Sprite && obj.name.startsWith(`${this.mapKind}:tree:`)) {
        this.livingProps.registerTree(obj);
      }
    }

    // 6. Unified 2x HD Livestock (Main Farmstead) — wired with Auto-Walk + Interact!
    if (this.mapKind === 'farm') {
      const livestock = new FarmLivestockManager(this.scene, (target, opts) => {
        this.walkOrExecute(target.worldX, target.worldY, 108, () => {
          const spr = livestock.animals.find((a) => a.getData('animalId') === target.id);
          if (spr) livestock.interactWithAnimal(spr, (spr.getData('quote') as string) || target.label);
          useFarmUi.getState().requestFarmInteract(target, opts);
        });
      });
      this.livestock = livestock;
      void livestock.loadAssets().then(() => {
        if (this.livestock === livestock && !this.exiting && this.scene.sys?.isActive()) {
          livestock.spawnLivestock();
          livestock.syncFromSnapshot(useFarmUi.getState().snapshot);
        }
      });
    }

    // 7. Farm 3.0 Drivable/Parked Tractor System & Animated Helpers + AI Scarecrow
    this.tractorSystem = new FarmTractorWorldSystem(this.scene, this.mapKind);
    this.tractorSystem.init();

    this.helperManager = new FarmHelperVisualManager(this.scene, this.mapKind);
    this.helperManager.init();

    // 8. HD-2D Carved Night Darkness Mask + Dusk/Night Additive Lantern Glows + Precipitation
    this.setupCarvedNightLighting();
    this.precipSystem = new PrecipitationSystem(this.scene);
    this.precipSystem.init();

    // 9. Floating Market Animated Merchant Boats (Flower Valley Wharf) — after glow:farm_lantern exists!
    if (this.mapKind === 'farm_valley') {
      this.floatingMarket = new FarmFloatingMarketManager(this.scene);
      this.floatingMarket.init();
    }

    // 10. Legacy canvas hint (hidden whenever React FarmHud is mounted!)
    this.interactionHint = this.scene.add
      .text(0, 0, '', {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '11px',
        color: '#fef08a',
        backgroundColor: 'rgba(22, 20, 31, 0.88)',
        padding: { x: 8, y: 3 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(3300)
      .setVisible(false);

    // 11. Keyboard E (only active when FarmHud is NOT mounted, preventing double-fire!)
    this.keyE = this.scene.input.keyboard?.addKey('E') ?? null;
    this.keyE?.on('down', () => {
      if (useFarmUi.getState().interactHandler !== null) return;
      if (
        typing() ||
        useUi.getState().panel ||
        useUi.getState().activeDialogue ||
        document.querySelector('.backdrop')
      )
        return;
      const self = this.getSelfPos();
      if (!self) return;
      const nearest = this.findNearestTarget(self.x, self.y);
      if (nearest) {
        if (nearest.run) nearest.run();
        else useFarmUi.getState().requestFarmInteract(nearest.target);
      }
    });

    // 12. Subscribe reactively to useFarmUi snapshot & farm:vfx (ZERO duplicate HTTP polling!)
    this.applySnapshot(useFarmUi.getState().snapshot);
    let prevSnap = useFarmUi.getState().snapshot;
    this.unsubFarmStore = useFarmUi.subscribe((state) => {
      if (state.snapshot !== prevSnap) {
        prevSnap = state.snapshot;
        this.applySnapshot(state.snapshot);
      }
    });
    this.unsubFarmVfx = onFarmVfx((ev: FarmVfxEvent) => {
      const self = this.getSelfPos();
      playFarmVfxEvent(
        this.scene,
        ev,
        self?.x ?? this.mapWidth / 2,
        self?.y ?? this.mapHeight / 2,
        this.mapKind,
      );
    });
  }

  private applyNearestFiltering(): void {
    const hdLinearKeys = new Set([
      'farm:plot_beds',
      'farm:crops_atlas',
      'farm:orchard_trees',
      'farm:icons',
      'farm:livestock:chicken',
      'farm:livestock:duck',
      'farm:livestock:cow',
      'farm:livestock:pig',
      'farm:livestock:goat',
      'farm:livestock:sheep',
      'farm:livestock:bees',
    ]);
    const keys = this.scene.textures.getTextureKeys();
    for (const k of keys) {
      if (k.startsWith('farm:')) {
        this.scene.textures
          .get(k)
          ?.setFilter?.(
            hdLinearKeys.has(k) ? Phaser.Textures.FilterMode.LINEAR : Phaser.Textures.FilterMode.NEAREST,
          );
      }
    }
  }

  private registerPropAnimations(): void {
    for (const kind of ['sprinkler_basic', 'sprinkler_gold'] as const) {
      const texKey = `farm:${kind}`;
      const animKey = `farm:${kind}:spin`;
      if (this.scene.textures.exists(texKey) && !this.scene.anims.exists(animKey)) {
        this.scene.anims.create({
          key: animKey,
          frames: this.scene.anims.generateFrameNumbers(texKey, { start: 0, end: 3 }),
          frameRate: 7,
          repeat: -1,
        });
      }
    }
  }

  private registerPoi(target: FarmNearbyTarget, radius = 3.2 * TILE, run?: () => void): void {
    this.interactables.push({ target, radius, run });
  }

  private wireInteractiveImage(
    img: Phaser.GameObjects.Image,
    target: FarmNearbyTarget,
    run?: () => void,
    pixelPerfect = false,
  ): void {
    img
      .setInteractive(
        pixelPerfect
          ? { useHandCursor: true, pixelPerfect: true, alphaTolerance: 1 }
          : { useHandCursor: true },
      )
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
        play('pop');
        const shiftKey = Boolean(pointer.event?.shiftKey);
        const reachPx =
          target.kind === 'orchard' || target.kind === 'beehive' || target.poiId === 'well' ? 115 : 155;
        this.walkOrExecute(target.worldX, target.worldY, reachPx, () => {
          if (run) run();
          else useFarmUi.getState().requestFarmInteract(target, { shiftKey });
        });
      });
  }

  private addModularBuilding(opts: {
    baseKey: string;
    overKey?: string;
    cx: number;
    bottomY: number;
    poiId: FarmZoneId | FarmValleyZoneId;
    label: string;
    actionHint: string;
    occludeRect?: Rect;
    normalOverAlpha?: number;
    fadedOverAlpha?: number;
    name?: string;
    pixelPerfect?: boolean;
    run?: () => void;
  }): Phaser.GameObjects.Image | null {
    if (!this.scene.textures.exists(opts.baseKey)) return null;
    const base = this.scene.add
      .image(Math.round(opts.cx), Math.round(opts.bottomY), opts.baseKey)
      .setOrigin(0.5, 1)
      .setDepth(Math.round(opts.bottomY));
    if (opts.name) base.setName(opts.name);

    const target: FarmNearbyTarget = {
      kind: 'poi',
      id: opts.poiId,
      poiId: opts.poiId,
      label: opts.label,
      actionHint: opts.actionHint,
      worldX: opts.cx,
      worldY: opts.bottomY + 12,
    };
    this.wireInteractiveImage(base, target, opts.run, opts.pixelPerfect);
    this.registerPoi(target, 3.4 * TILE, opts.run);

    if (opts.overKey && this.scene.textures.exists(opts.overKey)) {
      const normalAlpha = opts.normalOverAlpha ?? 1;
      const over = this.scene.add
        .image(Math.round(opts.cx), Math.round(opts.bottomY), opts.overKey)
        .setOrigin(0.5, 1)
        .setDepth(2200 + opts.bottomY * 0.01)
        .setAlpha(normalAlpha);
      if (opts.name) over.setName(`${opts.name}:overhang`);
      if (opts.occludeRect) {
        this.overhangs.push({
          sprite: over,
          occludeRect: opts.occludeRect,
          normalAlpha,
          fadedAlpha: opts.fadedOverAlpha ?? 0.58,
        });
      }
    }
    return base;
  }

  private buildMainFarmArchitectureAndProps(): void {
    // 1. Cozy Rural Farmhouse (NW Homestead)
    const home = FARM_POIS.homestead_house;
    this.addModularBuilding({
      baseKey: 'farm:homestead_house',
      overKey: 'farm:homestead_house:over',
      cx: home.x + home.w / 2,
      bottomY: home.y + home.h,
      poiId: 'farm_homestead',
      label: 'Nhà Chính Nông Trại',
      actionHint: 'Nâng cấp & Cài đặt nông trại',
      occludeRect: { x: home.x, y: home.y - 32, w: home.w, h: home.h * 0.52 },
      name: 'farm:estate:homestead',
    });

    // 2. Tiệm Nông Nghiệp Bác Sáu (Produce Market)
    const shop = FARM_POIS.shop_bac_sau;
    this.addModularBuilding({
      baseKey: 'farm:shop_bac_sau',
      overKey: 'farm:shop_bac_sau:over',
      cx: shop.x + shop.w / 2,
      bottomY: shop.y + shop.h,
      poiId: 'farm_shop',
      label: 'Tiệm Nông Nghiệp Bác Sáu',
      actionHint: 'Mua hạt giống, con giống & vật tư',
      occludeRect: { x: shop.x, y: shop.y - 24, w: shop.w, h: shop.h * 0.5 },
      name: 'farm:estate:shop',
    });

    // 3. Kho Nông Sản Silo & Red Barn
    const silo = FARM_POIS.silo_warehouse;
    this.addModularBuilding({
      baseKey: 'farm:silo_warehouse',
      overKey: 'farm:silo_warehouse:over',
      cx: silo.x + silo.w / 2,
      bottomY: silo.y + silo.h,
      poiId: 'farm_warehouse',
      label: 'Nhà Kho Nông Sản Silo',
      actionHint: 'Mở kho nông sản & Sổ tay nông trại',
      occludeRect: { x: silo.x, y: silo.y - 32, w: silo.w, h: silo.h * 0.52 },
      name: 'farm:estate:silo',
    });

    // 4. Windmill & Artisan Processing Workshop + Rotating Sails!
    const mill = FARM_POIS.artisan_mill;
    this.addModularBuilding({
      baseKey: 'farm:artisan_mill',
      overKey: 'farm:artisan_mill:over',
      cx: mill.x + mill.w / 2,
      bottomY: mill.y + mill.h,
      poiId: 'farm_artisan',
      label: 'Cối Xay Gió & Xưởng Chế Biến',
      actionHint: 'Chế biến đặc sản thủ công',
      occludeRect: { x: mill.x, y: mill.y - 40, w: mill.w, h: mill.h * 0.5 },
      name: 'farm:estate:artisan',
    });
    if (this.scene.textures.exists('farm:windmill_sails')) {
      this.scene.add
        .image(Math.round(37.45 * TILE), Math.round(5.45 * TILE), 'farm:windmill_sails')
        .setOrigin(0.5, 0.5)
        .setDepth(2240)
        .setAngle(18)
        .setName('farm:estate:sails');
    }

    // 5. Walk-In Glass Greenhouse Conservatory
    const gh = FARM_POIS.greenhouse;
    this.addModularBuilding({
      baseKey: 'farm:greenhouse',
      overKey: 'farm:greenhouse:over',
      cx: gh.x + gh.w / 2,
      bottomY: gh.y + gh.h,
      poiId: 'farm_greenhouse',
      label: 'Nhà Kính Bốn Mùa',
      actionHint: 'Mở khóa / nâng cấp Nhà Kính',
      occludeRect: { x: gh.x + 12, y: gh.y + 8, w: gh.w - 24, h: gh.h - 12 },
      normalOverAlpha: 0.55,
      fadedOverAlpha: 0.22,
      pixelPerfect: true,
      name: 'farm:estate:greenhouse',
    });

    // 6. Farm Order Board & Shipping Bin
    const ob = FARM_POIS.order_board;
    if (this.scene.textures.exists('farm:order_board')) {
      const obImg = this.scene.add
        .image(Math.round(ob.x + ob.w / 2), Math.round(ob.y + ob.h - 14), 'farm:order_board')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(ob.y + ob.h - 14))
        .setName('farm:estate:order_board');
      const obTarget: FarmNearbyTarget = {
        kind: 'poi',
        id: 'farm_orders',
        poiId: 'farm_orders',
        label: 'Bảng Hợp Đồng Giao Hàng',
        actionHint: 'Xem & Giao đơn hàng nông trại',
        worldX: ob.x + ob.w / 2,
        worldY: ob.y + ob.h,
      };
      this.wireInteractiveImage(obImg, obTarget);
      this.registerPoi(obTarget, 2.8 * TILE);
    }

    const sb = FARM_POIS.shipping_bin;
    if (this.scene.textures.exists('farm:shipping_bin')) {
      const sbImg = this.scene.add
        .image(Math.round(sb.x + sb.w / 2), Math.round(sb.y + sb.h - 16), 'farm:shipping_bin', 0)
        .setOrigin(0.5, 1)
        .setDepth(Math.round(sb.y + sb.h - 16))
        .setName('farm:estate:shipping_bin');
      this.shippingBinSprite = sbImg;
      const sbTarget: FarmNearbyTarget = {
        kind: 'poi',
        id: 'farm_shipping',
        poiId: 'farm_shipping',
        label: 'Thùng Xuất Hàng Nhanh',
        actionHint: 'Bán sỉ nông sản thưởng cấp độ',
        worldX: sb.x + sb.w / 2,
        worldY: sb.y + sb.h,
      };
      sbImg.on('pointerover', () => sbImg.setFrame(1));
      sbImg.on('pointerout', () => sbImg.setFrame(0));
      this.wireInteractiveImage(sbImg, sbTarget);
      this.registerPoi(sbTarget, 2.8 * TILE);
    }

    // 7a. Walk-Under Welcome Gate Arch (West Town Portal rows 15..17) — clickable + auto-walk!
    const westGateTarget: FarmNearbyTarget = {
      kind: 'gate',
      id: 'farm_gate',
      poiId: 'farm_gate',
      label: 'Cổng Về Thị Trấn',
      actionHint: 'Trở về thị trấn Biên Hòa',
      worldX: 2.0 * TILE,
      worldY: 16.5 * TILE,
    };
    if (this.scene.textures.exists('farm:gate_arch')) {
      const gateImg = this.scene.add
        .image(Math.round(2.0 * TILE), Math.round(18.2 * TILE), 'farm:gate_arch')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(18.2 * TILE))
        .setName('farm:estate:gate_arch');
      this.wireInteractiveImage(gateImg, westGateTarget, () => this.exitToTown());
    }
    if (this.scene.textures.exists('farm:gate_arch:over')) {
      const archOver = this.scene.add
        .image(Math.round(2.0 * TILE), Math.round(18.2 * TILE), 'farm:gate_arch:over')
        .setOrigin(0.5, 1)
        .setDepth(2250);
      this.overhangs.push({
        sprite: archOver,
        occludeRect: FARM_GATE_PORTAL,
        normalAlpha: 1,
        fadedAlpha: 0.72,
      });
    }
    this.registerPoi(westGateTarget, 2.6 * TILE, () => this.exitToTown());

    // 7b. NEW Farm 3.0 Walk-Under East Flower Valley Portal Arch (rows 15..17, cols 61..63)!
    const valleyPortalTarget: FarmNearbyTarget = {
      kind: 'portal',
      id: 'farm_valley_portal',
      poiId: 'farm_valley_portal',
      label: 'Cổng Thung Lũng Hoa & Cảng Chợ Nổi',
      sublabel: 'Khu mở rộng 56×40 · Máy Cày · Trợ Lý · Chợ Nổi',
      actionHint: 'Đi sang Thung Lũng Hoa',
      worldX: 61.8 * TILE,
      worldY: 16.5 * TILE,
    };
    if (this.scene.textures.exists('farm:valley_gate_arch')) {
      const vArch = this.scene.add
        .image(Math.round(61.4 * TILE), Math.round(18.2 * TILE), 'farm:valley_gate_arch')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(18.2 * TILE))
        .setName('farm:estate:valley_gate_arch');
      this.wireInteractiveImage(vArch, valleyPortalTarget, () => this.travelToValley());
    }
    if (this.scene.textures.exists('farm:valley_gate_arch:over')) {
      const vOver = this.scene.add
        .image(Math.round(61.4 * TILE), Math.round(18.2 * TILE), 'farm:valley_gate_arch:over')
        .setOrigin(0.5, 1)
        .setDepth(2250)
        .setName('farm:estate:valley_gate_arch:overhang');
      this.overhangs.push({
        sprite: vOver,
        occludeRect: FARM_VALLEY_PORTAL,
        normalAlpha: 1,
        fadedAlpha: 0.72,
      });
    }
    this.registerPoi(valleyPortalTarget, 2.8 * TILE, () => this.travelToValley());

    // 8. Individually Y-Sorted Livestock Shelters
    const shelters: [keyof typeof FARM_POIS, FarmZoneId, string, string, number][] = [
      ['poultry_coop', 'barn_poultry', 'farm:poultry_coop', 'Chuồng Gia Cầm', 2.6],
      ['goat_pen', 'barn_goat', 'farm:goat_pen', 'Chuồng Dê & Cừu', 2.3],
      ['pig_pen', 'barn_pig', 'farm:pig_pen', 'Chuồng Heo Vườn', 2.6],
      ['cattle_pasture', 'barn_cattle', 'farm:cattle_pasture', 'Đồng Cỏ Bò Sữa', 2.5],
    ];
    for (const [poiKey, zoneId, texKey, label, xOffTiles] of shelters) {
      const p = FARM_POIS[poiKey];
      const cx = Math.round(p.x + xOffTiles * TILE);
      const bottomY = Math.round(p.y + 72);
      if (this.scene.textures.exists(texKey)) {
        const img = this.scene.add.image(cx, bottomY, texKey).setOrigin(0.5, 1).setDepth(bottomY);
        const target: FarmNearbyTarget = {
          kind: 'poi',
          id: zoneId,
          poiId: zoneId,
          label,
          actionHint: 'Chăm sóc & thu hoạch vật nuôi',
          worldX: p.x + p.w / 2,
          worldY: p.y + p.h + 12,
        };
        this.wireInteractiveImage(img, target);
        this.registerPoi(target, 3.0 * TILE);
        this.registerPoi({ ...target, worldX: cx, worldY: bottomY + 18 }, 2.4 * TILE);
      }
    }

    // 9. Lotus Pond Pier (clickable pond water!), Duck House, Wishing Well (REAL Watering Can Refill!)
    const pond = FARM_POIS.aquaculture_pond;
    const pierTarget: FarmNearbyTarget = {
      kind: 'poi',
      id: 'farm_pond',
      poiId: 'farm_pond',
      label: 'Ao Sen Thủy Sản & Cầu Tàu',
      actionHint: 'Mở Ao Cá (hoặc cầm Bình Tưới [3] để múc nước!)',
      worldX: 46.5 * TILE,
      worldY: 8.5 * TILE,
    };
    this.registerPoi(pierTarget, 2.8 * TILE);
    const pondHitZone = this.scene.add
      .zone(Math.round(pond.x + pond.w / 2), Math.round(pond.y + pond.h / 2), pond.w, pond.h)
      .setDepth(-10)
      .setInteractive({ useHandCursor: true });
    pondHitZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
      play('pop');
      this.walkOrExecute(pierTarget.worldX, pierTarget.worldY, 155, () => {
        useFarmUi.getState().requestFarmInteract(pierTarget, { shiftKey: Boolean(pointer.event?.shiftKey) });
      });
    });

    if (this.scene.textures.exists('farm:duck_house')) {
      const dh = this.scene.add
        .image(Math.round(pond.x + pond.w - 3.5 * TILE), Math.round(pond.y + 3.2 * TILE), 'farm:duck_house')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(pond.y + 3.2 * TILE))
        .setName('farm:estate:duck_house');
      this.wireInteractiveImage(dh, pierTarget);
    }

    const well = FARM_GARDEN.well;
    if (this.scene.textures.exists('farm:ancient_well')) {
      const wellImg = this.scene.add
        .image(Math.round(well.x + well.w / 2), Math.round(well.y + well.h + 10), 'farm:ancient_well')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(well.y + well.h + 10))
        .setName('farm:estate:well');
      const wellTarget: FarmNearbyTarget = {
        kind: 'poi',
        id: 'well',
        poiId: 'well',
        label: 'Giếng Nước Cổ',
        actionHint: 'Múc đầy Bình Tưới Nước (Miễn phí)',
        worldX: well.x + well.w / 2,
        worldY: well.y + well.h + 14,
      };
      this.wireInteractiveImage(wellImg, wellTarget);
      this.registerPoi(wellTarget, 2.4 * TILE);
    }

    if (this.scene.textures.exists('farm:pergola')) {
      this.scene.add
        .image(Math.round(46.2 * TILE), Math.round(21.1 * TILE), 'farm:pergola')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(21.1 * TILE))
        .setName('farm:estate:pergola');
    }
    if (this.scene.textures.exists('farm:pergola:over')) {
      const pOver = this.scene.add
        .image(Math.round(46.2 * TILE), Math.round(21.1 * TILE), 'farm:pergola:over')
        .setOrigin(0.5, 1)
        .setDepth(2230);
      this.overhangs.push({
        sprite: pOver,
        occludeRect: { x: 44.5 * TILE, y: 19 * TILE, w: 3.6 * TILE, h: 2.2 * TILE },
        normalAlpha: 1,
        fadedAlpha: 0.65,
      });
    }

    const bench = FARM_GARDEN.bench;
    if (this.scene.textures.exists('farm:bench')) {
      const bImg = this.scene.add
        .image(Math.round(bench.x + bench.w / 2 - 18), Math.round(bench.y + bench.h + 4), 'farm:bench')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(bench.y + bench.h + 4));
      const benchTarget: FarmNearbyTarget = {
        kind: 'poi',
        id: 'bench',
        poiId: 'bench',
        label: 'Ghế Nghỉ Chân',
        actionHint: 'Ngồi ngắm vườn hoa & ao sen',
        worldX: bench.x + bench.w / 2,
        worldY: bench.y + bench.h + 10,
      };
      const benchRun = () => {
        play('pop');
        useUi.getState().toast({
          kind: 'info',
          title: 'Ghế Nghỉ Chân',
          body: 'Gió đồng mát rượi dưới giàn hoa hồng cổ!',
        });
      };
      this.wireInteractiveImage(bImg, benchTarget, benchRun);
      this.registerPoi(benchTarget, 2.2 * TILE, benchRun);
    }

    // Estate Accent Props (Parked Tractor is now managed dynamically by FarmTractorWorldSystem!)
    const propPlacements: [string, number, number, string?][] = [
      ['farm:flower_cart', 12.45 * TILE, 7.6 * TILE, 'farm:estate:flower_cart'],
      ['farm:scarecrow', 40 * TILE, 25.6 * TILE, 'farm:estate:scarecrow'],
      ['farm:produce_crates', shop.x - 12, shop.y + shop.h, 'farm:estate:crates'],
      ['farm:hay_bales', silo.x - 16, silo.y + silo.h, 'farm:estate:hay_l'],
      ['farm:hay_bales', silo.x + silo.w + 18, silo.y + silo.h, 'farm:estate:hay_r'],
      ['farm:hay_bales', 22.8 * TILE, 33.8 * TILE],
    ];
    for (const [tex, x, y, name] of propPlacements) {
      if (!this.scene.textures.exists(tex)) continue;
      const img = this.scene.add
        .image(Math.round(x), Math.round(y), tex)
        .setOrigin(0.5, 1)
        .setDepth(Math.round(y));
      if (name) img.setName(name);
    }

    const lampPosts: [number, number][] = [
      [11.3, 10.6],
      [25.3, 11.2],
      [34.8, 11.2],
      [44.3, 14.5],
      [49.8, 14.6],
      [49.8, 30.8],
      [25.7, 24.5],
      [25.7, 34.5],
      [60.2, 14.5],
    ];
    if (this.scene.textures.exists('farm:lantern_post')) {
      for (const [lx, ly] of lampPosts) {
        this.scene.add
          .image(Math.round(lx * TILE), Math.round(ly * TILE), 'farm:lantern_post')
          .setOrigin(0.5, 1)
          .setDepth(Math.round(ly * TILE));
      }
    }

    // Woodland Perimeter & Accent Trees
    FARM_GARDEN.trees.forEach(([tx, ty], i) => {
      const texKey = WOODLAND_TEXTURES[i % WOODLAND_TEXTURES.length]!;
      if (!this.scene.textures.exists(texKey)) return;
      this.scene.add
        .sprite(Math.round(tx * TILE), Math.round(ty * TILE), texKey)
        .setOrigin(0.5, 1)
        .setDepth(Math.round(ty * TILE))
        .setName(`farm:tree:${i}`);
    });
  }

  private buildValleyArchitectureAndProps(): void {
    // 1. NHÀ XE MÁY CÀY (Tractor Depot & Fuel Shed)
    const depot = FARM_VALLEY_POIS.tractor_depot;
    this.addModularBuilding({
      baseKey: 'farm:tractor_depot',
      overKey: 'farm:tractor_depot:over',
      cx: depot.x + depot.w / 2,
      bottomY: depot.y + depot.h,
      poiId: 'valley_tractor_depot',
      label: 'Nhà Xe Máy Cày & Nhiên Liệu',
      actionHint: 'Mở Trạm Máy Cày & Nạp Nhiên Liệu [T]',
      occludeRect: { x: depot.x, y: depot.y - 24, w: depot.w, h: depot.h * 0.5 },
      name: 'farm_valley:estate:tractor_depot',
    });

    // 2. NHÀ NHÂN CÔNG (Farm Helpers Rest House)
    const lodge = FARM_VALLEY_POIS.helper_lodge;
    this.addModularBuilding({
      baseKey: 'farm:helper_lodge',
      overKey: 'farm:helper_lodge:over',
      cx: lodge.x + lodge.w / 2,
      bottomY: lodge.y + lodge.h,
      poiId: 'valley_helper_lodge',
      label: 'Nhà Nghỉ Nhân Công Nông Trại',
      actionHint: 'Thuê, nâng cấp & đồng bộ Trợ Lý',
      occludeRect: { x: lodge.x, y: lodge.y - 24, w: lodge.w, h: lodge.h * 0.5 },
      name: 'farm_valley:estate:helper_lodge',
    });

    // 3. TRẠM BÙ NHÌN AI (Smart AI Scarecrow Limestone Dais)
    const hub = FARM_VALLEY_POIS.scarecrow_hub;
    this.addModularBuilding({
      baseKey: 'farm:scarecrow_hub',
      cx: hub.x + hub.w / 2,
      bottomY: hub.y + hub.h,
      poiId: 'valley_scarecrow_hub',
      label: 'Trạm Bù Nhìn Trợ Lý AI',
      actionHint: 'Quản lý Bù Nhìn AI & tăng chất lượng hoa',
      name: 'farm_valley:estate:scarecrow_hub',
    });

    // 4. ĐÌNH VỌNG HOA (Walk-Under Floral Pavilion)
    const pav = FARM_VALLEY_POIS.pavilion;
    const pavRun = () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: 'Đình Vọng Hoa',
        body: 'Hương hoa nhài, oải hương & gió Sông Đồng Nai mát lành khắp thung lũng!',
      });
    };
    this.addModularBuilding({
      baseKey: 'farm:flower_pavilion',
      overKey: 'farm:flower_pavilion:over',
      cx: pav.x + pav.w / 2,
      bottomY: pav.y + pav.h + 6,
      poiId: 'valley_pavilion',
      label: 'Đình Vọng Hoa',
      actionHint: 'Ngắm cảnh Thung Lũng Hoa & Cảng Chợ Nổi',
      occludeRect: { x: pav.x + 8, y: pav.y + 8, w: pav.w - 16, h: pav.h - 10 },
      normalOverAlpha: 0.96,
      fadedOverAlpha: 0.45,
      pixelPerfect: true,
      name: 'farm_valley:estate:pavilion',
      run: pavRun,
    });

    // 5. Walk-Under West Return Arch (VỀ NÔNG TRẠI)
    const returnTarget: FarmNearbyTarget = {
      kind: 'portal',
      id: 'valley_return_portal',
      poiId: 'valley_return_portal',
      label: 'Cổng Về Nông Trại Chính',
      sublabel: 'Trở lại Nông Trại Chính 64×44 (giữ nguyên máy cày)',
      actionHint: 'Quay về Nông Trại Chính',
      worldX: 2.0 * TILE,
      worldY: 17.5 * TILE,
    };
    if (this.scene.textures.exists('farm:valley_return_arch')) {
      const rArch = this.scene.add
        .image(Math.round(2.55 * TILE), Math.round(19.2 * TILE), 'farm:valley_return_arch')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(19.2 * TILE))
        .setName('farm_valley:estate:return_arch');
      this.wireInteractiveImage(rArch, returnTarget, () => this.travelToMainFarm());
    }
    if (this.scene.textures.exists('farm:valley_return_arch:over')) {
      const rOver = this.scene.add
        .image(Math.round(2.55 * TILE), Math.round(19.2 * TILE), 'farm:valley_return_arch:over')
        .setOrigin(0.5, 1)
        .setDepth(2250);
      this.overhangs.push({
        sprite: rOver,
        occludeRect: FARM_VALLEY_RETURN_PORTAL,
        normalAlpha: 1,
        fadedAlpha: 0.72,
      });
    }
    this.registerPoi(returnTarget, 2.8 * TILE, () => this.travelToMainFarm());

    // 6. Walk-Under Floating Market Wharf Arch (CHỢ NỔI)
    const marketTarget: FarmNearbyTarget = {
      kind: 'poi',
      id: 'valley_floating_market',
      poiId: 'valley_floating_market',
      label: 'Cảng Chợ Nổi Giao Thương',
      sublabel: 'Ghe thương lái giá đột biến +35% → +65% Xu',
      actionHint: 'Mở Bảng Chợ Nổi Giao Thương',
      worldX: 36.2 * TILE,
      worldY: 17.5 * TILE,
    };
    if (this.scene.textures.exists('farm:wharf_arch')) {
      const wArch = this.scene.add
        .image(Math.round(35.4 * TILE), Math.round(19.2 * TILE), 'farm:wharf_arch')
        .setOrigin(0.5, 1)
        .setDepth(Math.round(19.2 * TILE))
        .setName('farm_valley:estate:wharf_arch');
      this.wireInteractiveImage(wArch, marketTarget);
    }
    if (this.scene.textures.exists('farm:wharf_arch:over')) {
      const wOver = this.scene.add
        .image(Math.round(35.4 * TILE), Math.round(19.2 * TILE), 'farm:wharf_arch:over')
        .setOrigin(0.5, 1)
        .setDepth(2250);
      this.overhangs.push({
        sprite: wOver,
        occludeRect: { x: 34.4 * TILE, y: 16 * TILE, w: 2.2 * TILE, h: 3 * TILE },
        normalAlpha: 1,
        fadedAlpha: 0.68,
      });
    }
    this.registerPoi(marketTarget, 3.0 * TILE);

    // 7. Festive Twin-Lantern Posts along Operations Courtyard & Timber Wharf
    const wharfPosts: [number, number][] = [
      [14.2, 11.4],
      [25.2, 11.4],
      [37.0, 9.4],
      [37.0, 14.0],
      [37.0, 23.2],
      [37.0, 31.2],
    ];
    if (this.scene.textures.exists('farm:wharf_lantern_post')) {
      for (const [lx, ly] of wharfPosts) {
        this.scene.add
          .image(Math.round(lx * TILE), Math.round(ly * TILE), 'farm:wharf_lantern_post')
          .setOrigin(0.5, 1)
          .setDepth(Math.round(ly * TILE));
      }
    }

    // 8. Valley Blossom & Tropical Perimeter Trees
    FARM_VALLEY_SCENERY.trees.forEach(([tx, ty], i) => {
      const texKey = VALLEY_WOODLAND_TEXTURES[i % VALLEY_WOODLAND_TEXTURES.length]!;
      if (!this.scene.textures.exists(texKey)) return;
      this.scene.add
        .sprite(Math.round(tx * TILE), Math.round(ty * TILE), texKey)
        .setOrigin(0.5, 1)
        .setDepth(Math.round(ty * TILE))
        .setName(`farm_valley:tree:${i}`);
    });
  }

  private buildPlotField(): void {
    const hasBeds = this.scene.textures.exists('farm:plot_beds');
    const hasCrops = this.scene.textures.exists('farm:crops_atlas');
    const isValley = this.mapKind === 'farm_valley';

    for (let i = this.plotStart; i < this.plotStart + this.plotCount; i++) {
      const r = getAnyFarmPlotRect(i);
      const cx = Math.round(r.x + r.w / 2);
      const cy = Math.round(r.y + r.h / 2);
      const isGh = !isValley && i >= 48;

      if (hasBeds) {
        const bed = this.scene.add
          .image(cx, cy, 'farm:plot_beds', isValley ? 11 : i < 4 ? 3 : isGh ? 6 : i % 3)
          .setOrigin(0.5, 0.5)
          .setScale(0.5)
          .setDepth(-6)
          .setName(`farm:plot:${i}`);

        const makePlotTarget = (): FarmNearbyTarget => {
          const snap = useFarmUi.getState().snapshot;
          const p = snap?.plots.find((pl) => pl.plotIndex === i);
          const bedDef = getFarmPlotBed(i);
          const cropName = p?.cropId ? (CROPS[p.cropId]?.name ?? p.cropId) : null;
          let sublabel = bedDef.label;
          let actionHint = 'Nhấn E để chăm sóc ô đất';
          if (p) {
            if (!p.isUnlocked) {
              sublabel = `Chưa khai hoang · ${p.unlockPrice.toLocaleString('vi-VN')} Xu`;
              actionHint = 'Khai hoang ô đất';
            } else if (p.growthStage === 'mature' && cropName) {
              sublabel = `${cropName} · Chín 100%`;
              actionHint = 'Thu hoạch ngay';
            } else if (p.cropId && cropName) {
              sublabel = `${cropName} · ${Math.round(p.progressPct)}%${p.isMoist ? ' · Ẩm' : ''}`;
              actionHint = p.isMoist ? 'Xem tiến độ / Bón phân' : 'Tưới nước tăng 1.5× tốc độ';
            } else if (p.isTilled) {
              sublabel = p.isMoist ? 'Đất đã cuốc & tưới ẩm' : 'Đất đã cuốc · Sẵn sàng gieo';
              actionHint = 'Gieo hạt giống';
            } else {
              sublabel = 'Đất trống chưa cuốc';
              actionHint = 'Chọn Cuốc [2] để xới đất';
            }
          }
          return {
            kind: 'plot',
            id: i,
            poiId: isValley ? bedDef.id : isGh ? 'farm_greenhouse' : 'farm_plots',
            label: `Ô đất #${i + 1}`,
            sublabel,
            actionHint,
            worldX: cx,
            worldY: cy,
            meta: { bedId: bedDef.id, mapKind: this.mapKind },
          };
        };

        bed.setInteractive({ useHandCursor: true });
        bed.on('pointerover', (pointer: Phaser.Input.Pointer) => {
          if (!isCanvasPointerEvent(this.scene, pointer)) return;
          useFarmUi.getState().setHoveredPlotIndex(i);
        });
        bed.on('pointerout', () => {
          if (useFarmUi.getState().hoveredPlotIndex === i) {
            useFarmUi.getState().setHoveredPlotIndex(null);
          }
        });
        bed.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
          play('pop');
          const target = makePlotTarget();
          const shiftKey = Boolean(pointer.event?.shiftKey);
          const driving = useFarmUi.getState().tractorDriving;
          this.walkOrExecute(cx, cy, driving ? 150 : 108, () => {
            useFarmUi.getState().requestFarmInteract(target, { shiftKey });
          });
        });
        this.plotBeds.set(i, bed);

        const fert = this.scene.add
          .image(cx, cy, 'farm:plot_beds', 8)
          .setOrigin(0.5, 0.5)
          .setScale(0.5)
          .setDepth(-5)
          .setVisible(false);
        this.plotFertOverlays.set(i, fert);
      }

      if (hasCrops) {
        const crop = this.scene.add
          .image(cx, Math.round(r.y + r.h - 4), 'farm:crops_atlas', 0)
          .setOrigin(0.5, 1)
          .setScale(0.5)
          .setDepth(Math.round(r.y + r.h - 4))
          .setVisible(false);
        this.plotCrops.set(i, crop);
      }
    }
  }

  private buildOrchardAndApiary(): void {
    if (this.scene.textures.exists('farm:orchard_trees')) {
      for (const slot of FARM_ORCHARD_SLOTS) {
        const spr = this.scene.add
          .image(
            Math.round(slot.x),
            Math.round(slot.y + 6),
            'farm:orchard_trees',
            (slot.slotIndex % 4) * 4 + 0,
          )
          .setOrigin(0.5, 1)
          .setScale(0.5)
          .setAlpha(0.28)
          .setDepth(Math.round(slot.y + 6))
          .setName(`farm:orchard:${slot.slotIndex}`);
        const target: FarmNearbyTarget = {
          kind: 'orchard',
          id: slot.slotIndex,
          poiId: 'farm_orchard',
          label: `Vị trí cây ăn trái #${slot.slotIndex + 1}`,
          actionHint: 'Trồng hoặc hái trái cây',
          worldX: slot.x,
          worldY: slot.y + 12,
        };
        this.wireInteractiveImage(spr, target);
        this.registerPoi(target, 2.4 * TILE);
        this.orchardSprites.set(slot.slotIndex, spr);
      }
    }

    if (this.scene.textures.exists('farm:beehive')) {
      for (const slot of FARM_BEEHIVE_SLOTS) {
        const spr = this.scene.add
          .image(Math.round(slot.x), Math.round(slot.y + 8), 'farm:beehive', slot.slotIndex < 2 ? 1 : 0)
          .setOrigin(0.5, 1)
          .setDepth(Math.round(slot.y + 8))
          .setName(`farm:beehive:${slot.slotIndex}`);
        const target: FarmNearbyTarget = {
          kind: 'beehive',
          id: slot.slotIndex,
          poiId: 'farm_apiary',
          label: `Tổ Ong Mật #${slot.slotIndex + 1}`,
          actionHint: 'Lắp tổ ong hoặc thu hoạch mật',
          worldX: slot.x,
          worldY: slot.y + 14,
        };
        this.wireInteractiveImage(spr, target);
        this.registerPoi(target, 2.2 * TILE);
        this.beehiveSprites.set(slot.slotIndex, spr);
      }
    }
  }

  private setWorldBadge(key: string, x: number, y: number, iconIdx: number | null, depth: number): void {
    const existing = this.statusBadges.get(key);
    if (iconIdx === null || !this.scene.textures.exists('farm:icons')) {
      if (existing) {
        existing.destroy();
        this.statusBadges.delete(key);
      }
      return;
    }
    if (existing && existing.active) {
      existing.setFrame(iconIdx);
      return;
    }
    const badge = this.scene.add
      .image(Math.round(x), Math.round(y), 'farm:icons', iconIdx)
      .setOrigin(0.5, 1)
      .setScale(0.5)
      .setDepth(depth);
    if (!useUi.getState().reducedMotion) {
      this.scene.tweens.add({
        targets: badge,
        y: badge.y - 5,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    this.statusBadges.set(key, badge);
  }

  public applySnapshot(snapshot: FarmSnapshot | null): void {
    if (this.destroyed || !this.scene.sys || this.scene.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
    const isValley = this.mapKind === 'farm_valley';

    // 1. Sync Plots, Fertilizers & Sprinklers for active map
    const byIndex = new Map<number, FarmPlotState>();
    if (snapshot?.plots) {
      for (const p of snapshot.plots) byIndex.set(p.plotIndex, p);
    }

    for (let i = this.plotStart; i < this.plotStart + this.plotCount; i++) {
      const p = byIndex.get(i);
      const bed = this.plotBeds.get(i);
      const fert = this.plotFertOverlays.get(i);
      const crop = this.plotCrops.get(i);
      const r = getAnyFarmPlotRect(i);
      const isGh = !isValley && i >= 48;

      if (!p) {
        // Authentic state: zero fake showcase crops while snapshot is loading!
        if (bed) bed.setFrame(isValley ? 11 : i < 4 ? 3 : isGh ? 6 : i % 3);
        if (fert) fert.setVisible(false);
        if (crop) crop.setVisible(false);
        continue;
      }

      const moist = p.isMoist ?? Boolean(p.wateredAt);
      if (bed) {
        if (isValley) {
          if (!p.isUnlocked) bed.setFrame(11);
          else if (!p.isTilled && !p.cropId) bed.setFrame(3);
          else bed.setFrame(moist ? 13 : 12);
        } else if (!p.isUnlocked) bed.setFrame(i % 3);
        else if (!p.isTilled && !p.cropId) bed.setFrame(isGh ? 6 : 3);
        else if (isGh) bed.setFrame(moist ? 7 : 6);
        else bed.setFrame(moist ? 5 : 4);
      }

      if (fert) {
        if (p.fertilizerType === 'golden') fert.setFrame(10).setVisible(true);
        else if (p.fertilizerType === 'worm') fert.setFrame(9).setVisible(true);
        else if (p.fertilizerType === 'bio' || p.isFertilized) fert.setFrame(8).setVisible(true);
        else fert.setVisible(false);
      }

      if (crop) {
        const existingTween = this.plotCropSwayTweens.get(i);
        if (p.cropId && p.growthStage && p.growthStage !== 'empty') {
          const row = CROP_ROW_INDEX[p.cropId] ?? 0;
          let col = 0;
          if (p.growthStage === 'seed') col = 0;
          else if (p.growthStage === 'sprout') col = 1;
          else if (p.growthStage === 'blooming') col = 2;
          else if (p.growthStage === 'withered') col = 5;
          else if (p.growthStage === 'mature') {
            col = p.cropQuality === 'gold' || p.cropQuality === 'prismatic' ? 4 : 3;
          }
          crop.setFrame(row * 6 + col).setVisible(true);
          // Gentle cozy wind sway on blooming & mature plants!
          const shouldSway =
            (p.growthStage === 'blooming' || p.growthStage === 'mature') &&
            !useUi.getState().reducedMotion &&
            useUi.getState().graphicsQuality !== 'performance';
          if (shouldSway && !existingTween) {
            const tw = this.scene.tweens.add({
              targets: crop,
              angle: { from: -2.2, to: 2.2 },
              duration: 1850 + (i % 5) * 260,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.easeInOut',
              delay: (i % 7) * 180,
            });
            this.plotCropSwayTweens.set(i, tw);
          } else if (!shouldSway && existingTween) {
            existingTween.stop();
            this.plotCropSwayTweens.delete(i);
            crop.setAngle(0);
          }
        } else {
          crop.setVisible(false);
          crop.setAngle(0);
          if (existingTween) {
            existingTween.stop();
            this.plotCropSwayTweens.delete(i);
          }
        }
      }

      const existingSp = this.plotSprinklers.get(i);
      if (p.sprinklerTier > 0) {
        const texKey = p.sprinklerTier >= 2 ? 'farm:sprinkler_gold' : 'farm:sprinkler_basic';
        const animKey = `${texKey}:spin`;
        if (existingSp) {
          if (existingSp.texture.key !== texKey && this.scene.textures.exists(texKey)) {
            existingSp.setTexture(texKey);
            if (!useUi.getState().reducedMotion && this.scene.anims.exists(animKey)) {
              existingSp.play(animKey);
            }
          }
        } else if (this.scene.textures.exists(texKey)) {
          const sp = this.scene.add
            .sprite(Math.round(r.x + r.w - 8), Math.round(r.y + 10), texKey, 0)
            .setOrigin(0.5, 0.5)
            .setDepth(Math.round(r.y + 12));
          if (!useUi.getState().reducedMotion && this.scene.anims.exists(animKey)) {
            sp.play(animKey);
          }
          this.plotSprinklers.set(i, sp);
        }
      } else if (existingSp) {
        existingSp.destroy();
        this.plotSprinklers.delete(i);
      }
    }

    // 2. Main Farmstead Orchard, Beehives, Aerator, Artisan, Orders, Pond & Livestock
    if (!isValley) {
      const orchardList = snapshot?.orchard ?? [];
      for (const slot of FARM_ORCHARD_SLOTS) {
        const spr = this.orchardSprites.get(slot.slotIndex);
        if (!spr) continue;
        const rec = orchardList.find((o) => o.slotIndex === slot.slotIndex);
        if (!snapshot) {
          spr.setFrame((slot.slotIndex % 4) * 4 + 0).setAlpha(0.28);
          continue;
        }
        if (!rec || !rec.species) {
          spr.setFrame((slot.slotIndex % 4) * 4 + 0).setAlpha(0.35);
          this.setWorldBadge(`orchard:${slot.slotIndex}`, slot.x, slot.y - 84, null, 2350);
        } else {
          const row = ORCHARD_ROW_INDEX[rec.species] ?? 0;
          const col = rec.readyToHarvest ? 3 : rec.progressPct >= 66 ? 2 : rec.progressPct >= 33 ? 1 : 0;
          spr.setFrame(row * 4 + col).setAlpha(1);
          this.setWorldBadge(
            `orchard:${slot.slotIndex}`,
            slot.x,
            slot.y - 96,
            rec.readyToHarvest ? 8 : null,
            Math.round(slot.y + 30),
          );
        }
      }

      const hivesList = snapshot?.beehives ?? [];
      const activeHiveIndices: number[] = [];
      for (const slot of FARM_BEEHIVE_SLOTS) {
        const spr = this.beehiveSprites.get(slot.slotIndex);
        if (!spr) continue;
        const rec = hivesList.find((h) => h.slotIndex === slot.slotIndex);
        if (!snapshot) {
          spr.setFrame(0);
          continue;
        }
        if (!rec || !rec.installed) {
          spr.setFrame(0);
          this.setWorldBadge(`beehive:${slot.slotIndex}`, slot.x, slot.y - 48, null, 2350);
        } else {
          activeHiveIndices.push(slot.slotIndex);
          spr.setFrame(rec.readyToHarvest ? 2 : 1);
          const iconIdx = rec.readyToHarvest ? (rec.synergyActive ? 7 : 6) : null;
          this.setWorldBadge(
            `beehive:${slot.slotIndex}`,
            slot.x,
            slot.y - 50,
            iconIdx,
            Math.round(slot.y + 30),
          );
        }
      }
      this.livingProps?.syncBeeSwarms(activeHiveIndices);

      this.livingProps?.setAeratorTier(snapshot?.farm.facilities.aerator ?? 0);
      const hasArtisanReady = Boolean(snapshot?.artisanJobs.some((j) => j.status === 'ready'));
      const hasArtisanRunning = Boolean(snapshot?.artisanJobs.some((j) => j.status === 'processing'));
      this.livingProps?.setArtisanActive(hasArtisanRunning);

      const mill = FARM_POIS.artisan_mill;
      this.setWorldBadge('poi:artisan', mill.x + mill.w / 2, mill.y - 16, hasArtisanReady ? 9 : null, 2360);

      const stockByItem = new Map<string, number>();
      for (const item of snapshot?.warehouse.items ?? []) {
        stockByItem.set(item.itemId, (stockByItem.get(item.itemId) ?? 0) + item.quantity);
      }
      const hasOrderReady = Boolean(
        snapshot?.orders.some(
          (o) => !o.completed && o.items.every((req) => (stockByItem.get(req.itemId) ?? 0) >= req.quantity),
        ),
      );
      const ob = FARM_POIS.order_board;
      this.setWorldBadge('poi:orders', ob.x + ob.w / 2, ob.y - 24, hasOrderReady ? 10 : null, 2360);

      const hasPondReady = Boolean(
        snapshot?.pondFishes.some(
          (f) => f.readyToHarvest || f.growthStage === 'adult' || f.growthStage === 'specialty',
        ),
      );
      this.setWorldBadge('poi:pond', 46.5 * TILE, 6.2 * TILE, hasPondReady ? 14 : null, 2360);

      this.livestock?.syncFromSnapshot(snapshot);
    }

    // 3. Farm 3.0 Tractor, Helpers, AI Scarecrow & Floating Market Boats
    this.tractorSystem?.syncFromSnapshot(snapshot);
    this.helperManager?.syncFromSnapshot(snapshot);
    this.floatingMarket?.syncFromSnapshot(snapshot);

    if (isValley) {
      const pendingCycles = snapshot?.pendingHelperCycles ?? 0;
      const lodge = FARM_VALLEY_POIS.helper_lodge;
      this.setWorldBadge(
        'valley:helpers_ready',
        lodge.x + lodge.w / 2,
        lodge.y - 14,
        pendingCycles > 0 ? 17 : null,
        2360,
      );
    }
  }

  /**
   * HD-2D Carved Night Darkness Mask + Warm Additive Lantern Blooms (depth 2700).
   */
  private setupCarvedNightLighting(): void {
    const lanternSpots: { x: number; y: number; r: number }[] =
      this.mapKind === 'farm_valley'
        ? [
            { x: 2.55 * TILE, y: 17.5 * TILE, r: 96 }, // West Return Portal Arch
            { x: 9.0 * TILE, y: 7.4 * TILE, r: 108 }, // Tractor Depot open bay work light
            { x: 14.2 * TILE, y: 10.0 * TILE, r: 84 }, // Courtyard Twin Lantern West
            { x: 20.0 * TILE, y: 7.8 * TILE, r: 102 }, // Helper Lodge porch windows
            { x: 25.2 * TILE, y: 10.0 * TILE, r: 84 }, // Courtyard Twin Lantern East
            { x: 30.0 * TILE, y: 8.0 * TILE, r: 96 }, // AI Scarecrow Solar Dais glow
            { x: 17.5 * TILE, y: 33.0 * TILE, r: 132 }, // Đình Vọng Hoa 4 hanging lanterns!
            { x: 35.4 * TILE, y: 17.5 * TILE, r: 96 }, // Cảng Chợ Nổi Wharf Arch
            { x: 37.0 * TILE, y: 8.2 * TILE, r: 92 }, // Wharf Post 1
            { x: 37.0 * TILE, y: 12.8 * TILE, r: 92 }, // Wharf Post 2
            { x: 37.0 * TILE, y: 22.0 * TILE, r: 92 }, // Wharf Post 3
            { x: 37.0 * TILE, y: 30.0 * TILE, r: 92 }, // Wharf Post 4
            // 3 Merchant Boat glowing bow lanterns over Đồng Nai River!
            { x: 41.5 * TILE, y: 11.5 * TILE, r: 112 },
            { x: 41.5 * TILE, y: 19.5 * TILE, r: 112 },
            { x: 41.5 * TILE, y: 27.5 * TILE, r: 112 },
            // Floating Hoa Đăng river lanterns shimmering across the water!
            { x: 41.5 * TILE, y: 9.5 * TILE, r: 58 },
            { x: 41.5 * TILE, y: 15.5 * TILE, r: 58 },
            { x: 41.5 * TILE, y: 23.5 * TILE, r: 58 },
            { x: 41.5 * TILE, y: 31.5 * TILE, r: 58 },
            { x: 47.5 * TILE, y: 11.5 * TILE, r: 64 },
            { x: 47.5 * TILE, y: 19.5 * TILE, r: 64 },
            { x: 47.5 * TILE, y: 27.5 * TILE, r: 64 },
          ]
        : [
            { x: 6.2 * TILE, y: 7.8 * TILE, r: 100 },
            { x: 2.0 * TILE, y: 16.5 * TILE, r: 92 },
            { x: 11.3 * TILE, y: 9.2 * TILE, r: 80 },
            { x: 20.6 * TILE, y: 8.8 * TILE, r: 96 },
            { x: 25.3 * TILE, y: 9.8 * TILE, r: 82 },
            { x: 30.8 * TILE, y: 8.8 * TILE, r: 96 },
            { x: 34.8 * TILE, y: 9.8 * TILE, r: 82 },
            { x: 39.8 * TILE, y: 8.8 * TILE, r: 96 },
            { x: 44.3 * TILE, y: 13.1 * TILE, r: 80 },
            { x: 49.8 * TILE, y: 13.2 * TILE, r: 82 },
            { x: 49.8 * TILE, y: 29.4 * TILE, r: 82 },
            { x: 37.0 * TILE, y: 21.5 * TILE, r: 124 },
            { x: 46.8 * TILE, y: 21.2 * TILE, r: 88 },
            { x: 25.7 * TILE, y: 23.1 * TILE, r: 80 },
            { x: 25.7 * TILE, y: 33.1 * TILE, r: 80 },
            { x: 61.2 * TILE, y: 16.5 * TILE, r: 100 }, // East Flower Valley Portal Arch glow!
          ];

    const maskTexKey = `${this.mapKind}:darkness_mask`;
    if (!this.scene.textures.exists(maskTexKey)) {
      // Render at 1/4 resolution (16x faster & 16x less VRAM: ~20.7MB -> ~1.3MB) with LINEAR upscale.
      const scale = 0.25;
      const c = document.createElement('canvas');
      c.width = Math.ceil(this.mapWidth * scale);
      c.height = Math.ceil(this.mapHeight * scale);
      const ctx = c.getContext('2d')!;
      ctx.scale(scale, scale);
      ctx.fillStyle = '#0b1230';
      ctx.fillRect(0, 0, this.mapWidth, this.mapHeight);
      ctx.globalCompositeOperation = 'destination-out';

      for (const spot of lanternSpots) {
        const grad = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, spot.r);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
        grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.56)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      const tex = this.scene.textures.addCanvas(maskTexKey, c);
      tex?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    const maskImg = this.scene.add
      .image(0, 0, maskTexKey)
      .setName(`${this.mapKind}:ambient`)
      .setOrigin(0, 0)
      .setDisplaySize(this.mapWidth, this.mapHeight)
      .setDepth(2600)
      .setAlpha(0)
      .setVisible(false) as Phaser.GameObjects.Image & { fillColor?: number };
    maskImg.fillColor = 0x0b1230;
    this.ambientOverlay = maskImg;

    if (!this.scene.textures.exists('glow:farm_lantern')) {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 72;
      const ctx = c.getContext('2d')!;
      const grad = ctx.createRadialGradient(36, 36, 2, 36, 36, 34);
      grad.addColorStop(0, 'rgba(255, 247, 204, 0.92)');
      grad.addColorStop(0.35, 'rgba(252, 211, 77, 0.48)');
      grad.addColorStop(0.7, 'rgba(217, 119, 6, 0.16)');
      grad.addColorStop(1, 'rgba(161, 98, 7, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 72, 72);
      this.scene.textures.addCanvas('glow:farm_lantern', c);
    }

    this.farmLanternGlows = [];
    this.farmLanternTweens = [];
    this.lastLightingColor = -1;
    this.lastLampAlpha = -1;
    this.lastLanternTweensPaused = null;
    const reduced = useUi.getState().reducedMotion;
    for (const spot of lanternSpots) {
      const glow = this.scene.add
        .image(Math.round(spot.x), Math.round(spot.y), 'glow:farm_lantern')
        .setOrigin(0.5, 0.5)
        .setDepth(2700)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
        .setVisible(false);
      this.farmLanternGlows.push(glow);
      if (!reduced) {
        this.farmLanternTweens.push(
          this.scene.tweens.add({
            targets: glow,
            scale: { from: 0.94, to: 1.07 },
            duration: 1650 + Math.random() * 750,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
            delay: Math.random() * 500,
          }),
        );
      }
    }
  }

  public onSelfMove(x: number, y: number): void {
    const zone =
      this.mapKind === 'farm_valley'
        ? (farmValleyZoneAt(x, y) ?? 'valley_meadow')
        : (farmZoneAt(x, y) ?? 'farm_yard');
    useFarmUi.getState().setCurrentSubZone(zone);
    useFarmUi.getState().setPlayerTilePos({ col: Math.floor(x / TILE), row: Math.floor(y / TILE) });

    if (this.exiting || Date.now() < this.spawnCooldownUntil) return;

    if (this.mapKind === 'farm') {
      // West Town Portal auto-exit
      if (
        x <= FARM_GATE_PORTAL.x + TILE &&
        y >= FARM_GATE_PORTAL.y &&
        y <= FARM_GATE_PORTAL.y + FARM_GATE_PORTAL.h
      ) {
        this.exitToTown();
        return;
      }
      // East Flower Valley Portal auto-travel!
      if (
        x >= FARM_VALLEY_PORTAL.x + TILE &&
        y >= FARM_VALLEY_PORTAL.y &&
        y <= FARM_VALLEY_PORTAL.y + FARM_VALLEY_PORTAL.h
      ) {
        this.travelToValley();
      }
    } else {
      // West Return Portal auto-travel back to Main Farmstead East Gate!
      if (
        x <= FARM_VALLEY_RETURN_PORTAL.x + TILE &&
        y >= FARM_VALLEY_RETURN_PORTAL.y &&
        y <= FARM_VALLEY_RETURN_PORTAL.y + FARM_VALLEY_RETURN_PORTAL.h
      ) {
        this.travelToMainFarm();
      }
    }
  }

  private exitToTown(): void {
    if (this.exiting) return;
    this.exiting = true;
    play('pop');
    const currentVehicle = this.getSelfPos()?.vehicle;
    void net.goTown('farm', currentVehicle);
  }

  private travelToValley(): void {
    if (this.exiting) return;
    const snap = useFarmUi.getState().snapshot;
    if (snap && snap.farm.level < FARM_VALLEY_REQUIRED_LEVEL) {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: 'Cổng Thung Lũng Hoa (Lv.3)',
        body: `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} (hiện tại Lv.${snap.farm.level}) để sang Thung Lũng Hoa & Chợ Nổi!`,
      });
      return;
    }
    this.exiting = true;
    play('farm_portal_warp');
    net.requestFarmPortalValley();
  }

  private travelToMainFarm(): void {
    if (this.exiting) return;
    this.exiting = true;
    play('farm_portal_warp');
    net.requestFarmPortalMain();
  }

  private spawnCoopWateringPopup(plotIndex: number, helperName?: string): void {
    if (this.destroyed || !this.scene.sys?.isActive()) return;
    if (
      !Number.isInteger(plotIndex) ||
      plotIndex < this.plotStart ||
      plotIndex >= this.plotStart + this.plotCount ||
      plotIndex >= FARM_ALL_PLOT_TOTAL
    ) {
      return;
    }

    const r = getAnyFarmPlotRect(plotIndex);
    const cx = Math.round(r.x + r.w / 2);
    const startY = Math.round(r.y - 6);
    const safeName = sanitizeCanvasText(helperName ?? '', 20) || 'Bạn bè';
    const reduced = useUi.getState().reducedMotion;

    const popup = this.scene.add
      .text(cx, startY, `+1 Tưới phụ · ${safeName} 💧`, {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '11.5px',
        fontStyle: '700',
        color: '#e0f2fe',
        backgroundColor: 'rgba(12, 42, 62, 0.92)',
        stroke: '#0f172a',
        strokeThickness: 2,
        padding: { x: 8, y: 3 },
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(3240);

    this.coopPopups.add(popup);
    let cleaned = false;
    let timer: Phaser.Time.TimerEvent | null = null;
    const dispose = () => {
      if (cleaned) return;
      cleaned = true;
      if (timer) {
        this.coopPopupTimers.delete(timer);
        timer.remove(false);
        timer = null;
      }
      this.coopPopups.delete(popup);
      if (popup.active) popup.destroy();
    };

    if (!reduced) {
      this.scene.tweens.add({
        targets: popup,
        y: startY - 32,
        duration: 1600,
        ease: 'Cubic.easeOut',
      });
      this.scene.tweens.add({
        targets: popup,
        alpha: { from: 1, to: 0 },
        delay: 1120,
        duration: 480,
        ease: 'Quad.easeIn',
        onComplete: dispose,
      });
    }

    timer = this.scene.time.delayedCall(1600, dispose);
    this.coopPopupTimers.add(timer);
  }

  private roomUnsubs: Array<() => void> = [];

  public onBind(room: Room): void {
    for (const unsub of this.roomUnsubs) unsub();
    this.roomUnsubs = [];
    const myId = () => useUi.getState().myUserId;

    this.roomUnsubs.push(
      room.onMessage(
        'tractor:state',
        (msg: { isDrivingTractor?: boolean; tractorTier?: TractorTier; tractorMode?: TractorSweepMode }) => {
          const store = useFarmUi.getState();
          if (typeof msg.isDrivingTractor === 'boolean') store.setTractorDriving(msg.isDrivingTractor);
          if (typeof msg.tractorTier === 'number') store.setTractorTier(msg.tractorTier);
          if (msg.tractorMode) store.setTractorMode(msg.tractorMode);
        },
      ),
    );

    const handleDelta = (delta?: {
      kind?: string;
      action?: string;
      actorId?: string;
      actorName?: string;
      plotIndices?: number[];
      sweepMode?: TractorSweepMode;
      helperId?: string;
      mapKind?: FarmMapKind;
    }) => {
      // Co-op guest watering VFX + popup driven strictly by authoritative API farm:state_delta!
      if (
        delta?.kind === 'plot' &&
        delta.action === 'water' &&
        Array.isArray(delta.plotIndices) &&
        delta.plotIndices.length > 0 &&
        delta.actorId &&
        delta.actorId !== myId()
      ) {
        play('farm_water');
        playFarmVfxEvent(
          this.scene,
          { kind: 'water', plotIndices: delta.plotIndices },
          this.mapWidth / 2,
          this.mapHeight / 2,
          this.mapKind,
        );
        const visibleIdx = delta.plotIndices.find(
          (idx) => idx >= this.plotStart && idx < this.plotStart + this.plotCount,
        );
        if (visibleIdx !== undefined) {
          this.spawnCoopWateringPopup(visibleIdx, delta.actorName);
        }
      } else if (
        delta?.kind === 'tractor_sweep' &&
        Array.isArray(delta.plotIndices) &&
        delta.plotIndices.length > 0
      ) {
        play('farm_tractor_sweep');
        playFarmVfxEvent(
          this.scene,
          {
            kind: 'tractor_sweep',
            plotIndices: delta.plotIndices,
            sweepMode: delta.sweepMode ?? 'harvest',
            mapKind: delta.mapKind,
          },
          this.mapWidth / 2,
          this.mapHeight / 2,
          this.mapKind,
        );
      } else if (delta?.kind === 'helper') {
        this.helperManager?.dispatchRealWork(
          delta.helperId as Parameters<FarmHelperVisualManager['dispatchRealWork']>[0],
          delta.plotIndices,
        );
        playFarmVfxEvent(
          this.scene,
          { kind: 'helper_work', plotIndices: delta.plotIndices },
          this.mapWidth / 2,
          this.mapHeight / 2,
          this.mapKind,
        );
      }
      // Avoid redundant double-fetch when the current player's own mutation already invalidated the farm query.
      if (!delta?.actorId || delta.actorId !== myId()) {
        emitFarmRefresh();
      }
    };

    this.roomUnsubs.push(room.onMessage('farm:state_delta', handleDelta));
  }

  private findNearestTarget(x: number, y: number): WorldInteractable | null {
    const isValley = this.mapKind === 'farm_valley';

    // 1. Check nearby plot bed on the active map
    let bestPlot: { idx: number; dist: number; cx: number; cy: number } | null = null;
    for (let i = this.plotStart; i < this.plotStart + this.plotCount; i++) {
      const r = getAnyFarmPlotRect(i);
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const d = Math.hypot(cx - x, cy - y);
      if (d <= 1.7 * TILE && (!bestPlot || d < bestPlot.dist)) {
        bestPlot = { idx: i, dist: d, cx, cy };
      }
    }
    if (bestPlot) {
      const i = bestPlot.idx;
      const snap = useFarmUi.getState().snapshot;
      const p = snap?.plots.find((pl) => pl.plotIndex === i);
      const bedDef = getFarmPlotBed(i);
      const cropName = p?.cropId ? (CROPS[p.cropId]?.name ?? p.cropId) : null;
      let sublabel = bedDef.label;
      let actionHint = 'Chăm sóc ô đất';
      if (p) {
        if (!p.isUnlocked) {
          sublabel = `Chưa khai hoang · ${p.unlockPrice.toLocaleString('vi-VN')} Xu`;
          actionHint = 'Khai hoang';
        } else if (p.growthStage === 'mature' && cropName) {
          sublabel = `${cropName} · Chín 100%`;
          actionHint = 'Thu hoạch';
        } else if (p.cropId && cropName) {
          sublabel = `${cropName} · ${Math.round(p.progressPct)}%`;
          actionHint = p.isMoist ? 'Bón phân / Xem' : 'Tưới nước';
        } else if (p.isTilled) {
          sublabel = p.isMoist ? 'Đất ẩm · Sẵn sàng gieo' : 'Đất đã cuốc';
          actionHint = 'Gieo hạt';
        } else {
          sublabel = 'Đất trống';
          actionHint = 'Cuốc / Gieo hạt';
        }
      }
      return {
        radius: 1.7 * TILE,
        target: {
          kind: 'plot',
          id: i,
          poiId: isValley ? bedDef.id : i >= 48 ? 'farm_greenhouse' : 'farm_plots',
          label: `Ô đất #${i + 1}`,
          sublabel,
          actionHint,
          worldX: bestPlot.cx,
          worldY: bestPlot.cy,
          distance: bestPlot.dist,
          meta: { bedId: bedDef.id, mapKind: this.mapKind },
        },
      };
    }

    // 2. Check nearest docked Merchant Boat berth (Flower Valley Wharf)
    const boatTarget = this.floatingMarket?.getNearestBerthTarget(x, y, 3.0 * TILE);
    if (boatTarget) {
      return { radius: 3.0 * TILE, target: boatTarget };
    }

    // 3. Check nearest animated animal (Main Farmstead)
    const animal = this.livestock?.getNearestAnimal(x, y, 52);
    if (animal) {
      const kind = (animal.getData('kind') as keyof typeof ANIMALS) || 'chicken';
      const def = ANIMALS[kind] ?? ANIMALS.chicken;
      const quote = (animal.getData('quote') as string) || def.soundBubble;
      const animalId = (animal.getData('animalId') as string | undefined) ?? kind;
      return {
        radius: 52,
        target: {
          kind: 'animal',
          id: animalId,
          poiId:
            kind === 'chicken' || kind === 'duck'
              ? 'barn_poultry'
              : kind === 'cow'
                ? 'barn_cattle'
                : kind === 'pig'
                  ? 'barn_pig'
                  : 'barn_goat',
          label: def.name,
          sublabel: quote,
          actionHint: 'Vuốt ve & chăm sóc',
          worldX: animal.x,
          worldY: animal.y,
          distance: Math.hypot(animal.x - x, animal.y - y),
          meta: {
            animalType: kind,
            animalId: animal.getData('animalId') ?? null,
            facility: def.facility,
          },
        },
      };
    }

    // 4. Check parked Tractor (when not mounted) & nearby Farm Helpers / AI Scarecrow
    if (!useFarmUi.getState().tractorDriving && this.tractorSystem) {
      const trTarget = this.tractorSystem.getParkedTarget();
      const td = Math.hypot(trTarget.worldX - x, trTarget.worldY - y);
      if (td <= 2.3 * TILE) {
        return { radius: 2.3 * TILE, target: { ...trTarget, distance: td } };
      }
    }

    const helperTarget = this.helperManager?.getNearestTarget(x, y, 2.2 * TILE);
    if (helperTarget) {
      return { radius: 2.2 * TILE, target: helperTarget };
    }

    // 5. Check POIs, Orchard Trees, Beehives, Gates & Portals
    let best: WorldInteractable | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const item of this.interactables) {
      const d = Math.hypot(item.target.worldX - x, item.target.worldY - y);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    if (!best) return null;

    const enrichedTarget: FarmNearbyTarget = { ...best.target, distance: bestDist };
    const snap = useFarmUi.getState().snapshot;
    if (best.target.kind === 'orchard' && snap) {
      const rec = snap.orchard.find((o) => o.slotIndex === Number(best!.target.id));
      if (rec?.species) {
        const tree = ORCHARD_TREES[rec.species];
        const fruitName = getFarmItemMeta(tree.harvestItemId)?.name ?? tree.harvestItemId;
        enrichedTarget.label = tree.name;
        enrichedTarget.sublabel = rec.readyToHarvest
          ? `Trái chín · Hái ${fruitName}`
          : `Đang lớn · ${Math.round(rec.progressPct)}%`;
      }
    } else if (best.target.kind === 'beehive' && snap) {
      const rec = snap.beehives.find((h) => h.slotIndex === Number(best!.target.id));
      if (rec?.installed) {
        enrichedTarget.sublabel = rec.readyToHarvest
          ? rec.synergyActive
            ? 'Mật Ong Hoa Hoàng Gia sẵn sàng!'
            : 'Mật Ong Rừng sẵn sàng thu!'
          : `Ong đang làm mật · ${Math.round(rec.progressPct)}%`;
      } else {
        enrichedTarget.sublabel = 'Bục trống · Lắp tổ ong mật';
      }
    }

    return { ...best, target: enrichedTarget };
  }

  private lastTargetScanX = -9999;
  private lastTargetScanY = -9999;
  private lastTargetSnapRef: unknown = null;
  private lastFoundTarget: WorldInteractable | null = null;
  private lastHoverDrawKey = '';

  private drawPlotSelectionHighlight(selfX?: number, selfY?: number): void {
    if (!this.hoverGraphics) return;

    const state = useFarmUi.getState();
    const nearbyPlotIdx = state.nearbyTarget?.kind === 'plot' ? Number(state.nearbyTarget.id) : null;

    if (state.tractorDriving && this.tractorSystem) {
      const preview = this.tractorSystem.resolveSweepPreview(selfX, selfY, nearbyPlotIdx);
      if (preview) {
        if (preview.drawKey === this.lastHoverDrawKey) return;
        this.lastHoverDrawKey = preview.drawKey;
        this.hoverGraphics.clear();
        this.tractorSystem.renderSweepPreview(this.hoverGraphics, preview);
        return;
      }
    } else if (state.tractorPreviewPlotIndices.length > 0) {
      state.setTractorPreviewPlotIndices([]);
    }

    let anchor = state.hoveredPlotIndex;
    if (anchor === null && selfX !== undefined && selfY !== undefined && nearbyPlotIdx !== null) {
      anchor = nearbyPlotIdx;
    }
    const active = getActiveFarmTool(state);
    const drawKey = `${anchor ?? 'none'}:${active.tool}:${active.aoeCount}`;
    if (drawKey === this.lastHoverDrawKey) return;
    this.lastHoverDrawKey = drawKey;
    this.hoverGraphics.clear();

    if (
      anchor === null ||
      !Number.isInteger(anchor) ||
      anchor < this.plotStart ||
      anchor >= this.plotStart + this.plotCount ||
      anchor >= FARM_ALL_PLOT_TOTAL
    ) {
      return;
    }

    const snapPlots = state.snapshot?.plots ?? [];
    const indices =
      snapPlots.length > 0
        ? getAoEPlotIndices(anchor, active.aoeCount, snapPlots)
        : computeAoePlotIndices(anchor, active.aoeCount);
    const strokeCol =
      active.tool === 'watering_can'
        ? 0x38bdf8
        : active.tool === 'hoe'
          ? 0xf59e0b
          : active.tool === 'scythe'
            ? 0xfde047
            : active.tool === 'seed'
              ? 0x86efac
              : active.tool === 'fertilizer'
                ? 0xc084fc
                : 0xfef3c7;

    for (const idx of indices) {
      const r = getAnyFarmPlotRect(idx);
      const isPrimary = idx === anchor;
      this.hoverGraphics.lineStyle(isPrimary ? 2 : 1.5, strokeCol, isPrimary ? 0.95 : 0.6);
      this.hoverGraphics.fillStyle(strokeCol, isPrimary ? 0.14 : 0.08);
      this.hoverGraphics.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      this.hoverGraphics.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    }
  }

  public update(time: number, delta: number): void {
    this.livingProps?.update(time, delta);
    this.precipSystem?.update(time, delta);

    const self = this.getSelfPos();
    this.tractorSystem?.update(delta, self);
    this.helperManager?.update(time, delta);

    // 1. Update HD-2D Carved Night Lighting, Warm Lantern Blooms & River Boat Reflections
    const uiState = useUi.getState();
    const dtSec = Math.min(0.05, Math.max(0.001, delta / 1000));
    let lampBrightness = 0;
    if (this.ambientOverlay) {
      const weather = uiState.weather;
      const target = calculateBienHoaLighting(weather.solarHour, weather);
      if (this.lastLightingColor !== target.color) {
        this.ambientOverlay.fillColor = target.color;
        this.lastLightingColor = target.color;
      }
      const curAlpha = this.ambientOverlay.alpha;
      const lightBlend = 1 - Math.exp(-4 * dtSec);
      const nextAlpha =
        Math.abs(target.alpha - curAlpha) < 0.002
          ? target.alpha
          : curAlpha + (target.alpha - curAlpha) * lightBlend;
      if (nextAlpha !== curAlpha) {
        this.ambientOverlay.alpha = nextAlpha;
      }
      const showAmbient = nextAlpha > 0.004;
      if (this.ambientOverlay.visible !== showAmbient) this.ambientOverlay.setVisible(showAmbient);
      lampBrightness = target.lampBrightness;

      const lampAlpha = 0.88 * lampBrightness;
      const showLamps = lampAlpha > 0.01;
      const pauseLanternTweens =
        !showLamps || uiState.graphicsQuality === 'performance' || uiState.reducedMotion;
      if (this.lastLanternTweensPaused !== pauseLanternTweens) {
        this.lastLanternTweensPaused = pauseLanternTweens;
        for (let i = 0; i < this.farmLanternTweens.length; i++) {
          const tw = this.farmLanternTweens[i]!;
          if (pauseLanternTweens) {
            if (!tw.isPaused()) tw.pause();
          } else if (tw.isPaused()) {
            tw.resume();
          }
        }
      }
      if (Math.abs(lampAlpha - this.lastLampAlpha) >= 0.004 || (!showLamps && this.lastLampAlpha > 0)) {
        this.lastLampAlpha = showLamps ? lampAlpha : 0;
        for (let i = 0; i < this.farmLanternGlows.length; i++) {
          const lamp = this.farmLanternGlows[i]!;
          if (lamp.visible !== showLamps) lamp.setVisible(showLamps);
          if (showLamps) lamp.alpha = lampAlpha;
        }
      }
    }
    this.floatingMarket?.update(time, lampBrightness);

    // 2. Smooth 2.5D Overhang Occlusion Fade (dt-independent damping + 0.005 snap)
    if (self) {
      const ovBlend = 1 - Math.exp(-10 * dtSec);
      for (let i = 0; i < this.overhangs.length; i++) {
        const ov = this.overhangs[i]!;
        const inside = pointInRect(self.x, self.y, ov.occludeRect);
        const targetAlpha = inside ? ov.fadedAlpha : ov.normalAlpha;
        const cur = ov.sprite.alpha;
        if (cur === targetAlpha) continue;
        const diff = targetAlpha - cur;
        ov.sprite.alpha = Math.abs(diff) <= 0.005 ? targetAlpha : cur + diff * ovBlend;
      }

      if (this.shippingBinSprite && this.shippingBinSprite.active) {
        const sb = FARM_POIS.shipping_bin;
        const nearBin = Math.hypot(self.x - (sb.x + sb.w / 2), self.y - (sb.y + sb.h)) < 2.2 * TILE;
        const targetFrame = nearBin ? '1' : '0';
        if (this.shippingBinSprite.frame?.name !== targetFrame) {
          this.shippingBinSprite.setFrame(nearBin ? 1 : 0);
        }
      }
    }

    // 3. Push Nearest Target to useFarmUi & Draw Tool AoE / Tractor Sweep Highlight (move-guarded!)
    const modalOpen =
      typing() || uiState.panel !== null || uiState.activity !== null || uiState.activeDialogue !== null;
    let found: WorldInteractable | null = null;
    if (self && !modalOpen) {
      const snapRef = useFarmUi.getState().snapshot;
      const moved =
        Math.abs(self.x - this.lastTargetScanX) > 2 || Math.abs(self.y - this.lastTargetScanY) > 2;
      const periodicRefresh = time - this.lastTargetScanAt >= 350;
      if (moved || snapRef !== this.lastTargetSnapRef || periodicRefresh) {
        this.lastTargetScanX = self.x;
        this.lastTargetScanY = self.y;
        this.lastTargetSnapRef = snapRef;
        this.lastTargetScanAt = time;
        this.lastFoundTarget = this.findNearestTarget(self.x, self.y);
      }
      found = this.lastFoundTarget;
    } else {
      this.lastFoundTarget = null;
      this.lastTargetScanX = -9999;
    }
    if (self || modalOpen) {
      useFarmUi.getState().setNearbyTarget(found?.target ?? null);
    }
    this.drawPlotSelectionHighlight(self?.x, self?.y);

    const hudActive = useFarmUi.getState().interactHandler !== null;
    if (this.interactionHint) {
      const showCanvasHint = !hudActive && !!found && !!self;
      if (this.interactionHint.visible !== showCanvasHint) this.interactionHint.setVisible(showCanvasHint);
      if (showCanvasHint && found && self) {
        const nextText = `E · ${found.target.label}`;
        if (this.interactionHint.text !== nextText) this.interactionHint.setText(nextText);
        this.interactionHint.setPosition(Math.round(self.x), Math.round(self.y - 44));
      }
    }
  }

  public destroy(): void {
    this.destroyed = true;
    for (const unsub of this.roomUnsubs) unsub();
    this.roomUnsubs = [];
    this.unsubFarmStore?.();
    this.unsubFarmStore = null;
    this.unsubFarmVfx?.();
    this.unsubFarmVfx = null;
    this.livestock?.destroy();
    this.livestock = null;
    this.tractorSystem?.destroy();
    this.tractorSystem = null;
    this.helperManager?.destroy();
    this.helperManager = null;
    this.floatingMarket?.destroy();
    this.floatingMarket = null;
    this.livingProps?.cleanup();
    this.livingProps = null;
    this.loadedMap?.cleanup();
    this.loadedMap = null;
    this.precipSystem?.cleanup();
    this.precipSystem = null;
    this.ambientOverlay?.destroy();
    this.ambientOverlay = null;
    this.hoverGraphics?.destroy();
    this.hoverGraphics = null;
    this.interactionHint?.destroy();
    this.interactionHint = null;
    for (const l of this.farmLanternGlows) l.destroy();
    this.farmLanternGlows = [];
    this.farmLanternTweens = [];
    this.lastLightingColor = -1;
    this.lastLampAlpha = -1;
    this.lastLanternTweensPaused = null;
    for (const timer of this.coopPopupTimers) timer.remove(false);
    this.coopPopupTimers.clear();
    for (const popup of this.coopPopups) {
      if (popup.active) popup.destroy();
    }
    this.coopPopups.clear();
    for (const b of this.statusBadges.values()) b.destroy();
    this.statusBadges.clear();
    for (const s of this.plotSprinklers.values()) s.destroy();
    this.plotSprinklers.clear();
    for (const tw of this.plotCropSwayTweens.values()) tw.stop();
    this.plotCropSwayTweens.clear();
    this.plotBeds.clear();
    this.plotCrops.clear();
    this.plotFertOverlays.clear();
    this.orchardSprites.clear();
    this.beehiveSprites.clear();
    this.overhangs = [];
    this.interactables = [];
    this.shippingBinSprite = null;
    this.keyE = null;
    useFarmUi.getState().resetTransientSubMapState();
  }
}

export {
  FARM_BLOCKERS,
  FARM_HEIGHT,
  FARM_PLOT_BEDS,
  FARM_VALLEY_BLOCKERS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_BEDS,
  FARM_VALLEY_WIDTH,
  FARM_WIDTH,
};
