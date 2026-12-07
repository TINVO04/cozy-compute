import {
  ANIMALS,
  FARM_POIS,
  FARM_WATER_RECTS,
  type FarmAnimalState,
  type FarmSnapshot,
} from '@cozy/game-data';
import Phaser from 'phaser';
import {
  paintChickenSpritesheet,
  paintCowSpritesheet,
  paintDuckSpritesheet,
  paintGoatSpritesheet,
  paintPigSpritesheet,
  paintSheepSpritesheet,
} from '../art/farm-animals';
import { useFarmUi } from '../lib/farm-store';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { isPrimaryCanvasPointerEvent } from './farm-pointer';
import { spawnPixelHeartPopup } from './farm-vfx';

export type LivestockKind = 'chicken' | 'duck' | 'cow' | 'pig' | 'goat' | 'sheep';

interface PenBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const ICON_INDEX_FOR_YIELD: Record<LivestockKind, number> = {
  chicken: 0, // egg
  duck: 1, // duck_egg
  cow: 2, // milk
  goat: 3, // goat_milk
  sheep: 4, // wool
  pig: 5, // truffle
};

export function preloadFarmLivestockAssets(scene: Phaser.Scene): void {
  const sheets: [string, string, number, number][] = [
    ['farm:livestock:chicken', '/farm/sprites/livestock_chicken.png', 32, 32],
    ['farm:livestock:duck', '/farm/sprites/livestock_duck.png', 32, 32],
    ['farm:livestock:cow', '/farm/sprites/livestock_cow.png', 52, 44],
    ['farm:livestock:pig', '/farm/sprites/livestock_pig.png', 44, 36],
    ['farm:livestock:goat', '/farm/sprites/livestock_goat.png', 44, 40],
    ['farm:livestock:sheep', '/farm/sprites/livestock_sheep.png', 44, 40],
    ['farm:livestock:bees', '/farm/sprites/livestock_bees.png', 32, 32],
    ['farm:icons', '/farm/sprites/farm_icons_atlas.png', 32, 32],
  ];
  for (const [key, url, frameWidth, frameHeight] of sheets) {
    if (!scene.textures.exists(key)) {
      scene.load.spritesheet(key, url, { frameWidth, frameHeight });
    }
  }
}

export class FarmLivestockManager {
  private scene: Phaser.Scene;
  /** Exposed for Playwright inspection & FarmScene interaction */
  public animals: Phaser.GameObjects.Sprite[] = [];
  private badges = new Map<Phaser.GameObjects.Sprite, Phaser.GameObjects.Image>();
  private wanderTimer: Phaser.Time.TimerEvent | null = null;
  private loaded = false;
  private spawned = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private ensureFallbackTextures(): void {
    const fallbacks: [string, () => HTMLCanvasElement, number, number][] = [
      ['farm:livestock:chicken', paintChickenSpritesheet, 16, 16],
      ['farm:livestock:duck', paintDuckSpritesheet, 16, 16],
      ['farm:livestock:cow', paintCowSpritesheet, 32, 32],
      ['farm:livestock:pig', paintPigSpritesheet, 24, 20],
      ['farm:livestock:goat', paintGoatSpritesheet, 24, 24],
      ['farm:livestock:sheep', paintSheepSpritesheet, 24, 24],
    ];
    for (const [key, painter, frameWidth, frameHeight] of fallbacks) {
      if (!this.scene.textures.exists(key)) {
        this.scene.textures.addSpriteSheet(key, painter() as unknown as HTMLImageElement, {
          frameWidth,
          frameHeight,
        });
      }
      this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }
    this.scene.textures.get('farm:icons')?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    this.scene.textures.get('farm:livestock:bees')?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
  }

  async loadAssets(): Promise<void> {
    if (this.loaded || this.destroyed) return;
    this.ensureFallbackTextures();
    this.registerAnimations();
    this.loaded = true;
  }

  private createAnim(key: string, texKey: string, frames: number[], frameRate: number): void {
    if (!this.scene.textures.exists(texKey) || this.scene.anims.exists(key)) return;
    const total = this.scene.textures.get(texKey).frameTotal - 1;
    const valid = frames.filter((f) => f >= 0 && f < Math.max(1, total));
    if (valid.length === 0) return;
    this.scene.anims.create({
      key,
      frames: this.scene.anims.generateFrameNumbers(texKey, { frames: valid }),
      frameRate,
      repeat: -1,
    });
  }

  private registerAnimations(): void {
    // Chickens (3 rows x 8 cols: 0-1 idle, 2-3 true peck, 4-7 walk)
    const roles: [string, number][] = [
      ['rooster', 0],
      ['hen', 8],
      ['chick', 16],
    ];
    for (const [role, off] of roles) {
      this.createAnim(`farm:chicken:${role}:idle`, 'farm:livestock:chicken', [off, off + 1], 2);
      this.createAnim(`farm:chicken:${role}:peck`, 'farm:livestock:chicken', [off + 2, off + 3], 4);
      this.createAnim(
        `farm:chicken:${role}:walk`,
        'farm:livestock:chicken',
        [off + 4, off + 5, off + 6, off + 7],
        7,
      );
    }

    // Ducks (Row 0: 0-1 land idle, 2-3 land waddle; Row 1: 4-7 water swim with NO legs!)
    this.createAnim('farm:duck:land:idle', 'farm:livestock:duck', [0, 1], 2);
    this.createAnim('farm:duck:land:walk', 'farm:livestock:duck', [2, 3], 5);
    this.createAnim('farm:duck:swim', 'farm:livestock:duck', [4, 5, 6, 7], 4);

    // Cows (Row 0: holstein 0-5, Row 1: golden 6-11)
    for (const [variant, off] of [
      ['holstein', 0],
      ['golden', 6],
    ] as const) {
      this.createAnim(`farm:cow:${variant}:idle`, 'farm:livestock:cow', [off, off + 1], 2);
      this.createAnim(
        `farm:cow:${variant}:walk`,
        'farm:livestock:cow',
        [off + 2, off + 3, off + 4, off + 5],
        5,
      );
    }

    // Pigs, Goats
    this.createAnim('farm:pig:idle', 'farm:livestock:pig', [0, 1], 2);
    this.createAnim('farm:pig:walk', 'farm:livestock:pig', [2, 3, 4, 5], 6);

    this.createAnim('farm:goat:idle', 'farm:livestock:goat', [0, 1], 2);
    this.createAnim('farm:goat:walk', 'farm:livestock:goat', [2, 3, 4, 5], 6);

    // Sheep (Row 0: fluffy 0-5, Row 1: sheared 6-11)
    this.createAnim('farm:sheep:fluffy:idle', 'farm:livestock:sheep', [0, 1], 2);
    this.createAnim('farm:sheep:fluffy:walk', 'farm:livestock:sheep', [2, 3, 4, 5], 5);
    this.createAnim('farm:sheep:sheared:idle', 'farm:livestock:sheep', [6, 7], 2);
    this.createAnim('farm:sheep:sheared:walk', 'farm:livestock:sheep', [8, 9, 10, 11], 5);

    // Buzzing Bees
    this.createAnim('farm:bees:loop', 'farm:livestock:bees', [0, 1, 2, 3], 8);
  }

  private penBoundsFor(kind: LivestockKind, swimming = false): PenBounds {
    if (kind === 'duck' && swimming) {
      const pond = FARM_WATER_RECTS[0] ?? FARM_POIS.aquaculture_pond;
      return {
        minX: pond.x + 68,
        maxX: pond.x + pond.w - 48,
        minY: pond.y + 44,
        maxY: pond.y + pond.h - 36,
      };
    }
    const poi =
      kind === 'chicken' || kind === 'duck'
        ? FARM_POIS.poultry_coop
        : kind === 'cow'
          ? FARM_POIS.cattle_pasture
          : kind === 'pig'
            ? FARM_POIS.pig_pen
            : FARM_POIS.goat_pen;
    return {
      minX: poi.x + 34,
      maxX: poi.x + poi.w - 34,
      minY: poi.y + 88,
      maxY: poi.y + poi.h - 28,
    };
  }

  private addAnimalSprite(opts: {
    kind: LivestockKind;
    role?: string;
    x: number;
    y: number;
    bounds: PenBounds;
    texKey: string;
    idleAnim: string;
    walkAnim: string;
    peckAnim?: string;
    speed: number;
    label: string;
    swimming?: boolean;
    animalId?: string;
  }): Phaser.GameObjects.Sprite {
    const spr = this.scene.add.sprite(Math.round(opts.x), Math.round(opts.y), opts.texKey, 0);
    // STRICT 1.0x scale on pre-upscaled 2x spritesheets -> ZERO mixels!
    spr.setScale(1);
    spr.setOrigin(0.5, 0.85);
    spr.setDepth(opts.swimming ? -6 : spr.y);
    if (this.scene.anims.exists(opts.idleAnim) && !useUi.getState().reducedMotion) {
      spr.play(opts.idleAnim);
    }
    spr.setData('kind', opts.kind);
    spr.setData('role', opts.role ?? opts.kind);
    spr.setData('bounds', opts.bounds);
    spr.setData('isWalking', false);
    spr.setData('walkAnim', opts.walkAnim);
    spr.setData('idleAnim', opts.idleAnim);
    if (opts.peckAnim) spr.setData('peckAnim', opts.peckAnim);
    spr.setData('speed', opts.speed);
    spr.setData('quote', opts.label);
    spr.setData('swimming', !!opts.swimming);
    if (opts.animalId) spr.setData('animalId', opts.animalId);

    spr.setInteractive({ useHandCursor: true }).on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
      this.interactWithAnimal(spr, opts.label);
      const animalId = (spr.getData('animalId') as string | undefined) ?? opts.kind;
      const def = ANIMALS[opts.kind];
      useFarmUi.getState().requestFarmInteract(
        {
          kind: 'animal',
          id: animalId,
          poiId:
            opts.kind === 'chicken' || opts.kind === 'duck'
              ? 'barn_poultry'
              : opts.kind === 'cow'
                ? 'barn_cattle'
                : opts.kind === 'pig'
                  ? 'barn_pig'
                  : 'barn_goat',
          label: def.name,
          worldX: spr.x,
          worldY: spr.y,
          meta: { animalType: opts.kind, animalId: spr.getData('animalId') ?? null },
        },
        { shiftKey: Boolean(pointer.event?.shiftKey) },
      );
    });

    this.animals.push(spr);
    return spr;
  }

  spawnLivestock(): void {
    if (this.spawned || this.destroyed || !this.scene.sys) return;
    this.spawned = true;

    // 1. Poultry Coop Yard: Rooster, 2 Hens, 2 Chicks (strict 1x scale on 2x pixel sheets!)
    const cb = this.penBoundsFor('chicken');
    const coopFamily = [
      { role: 'rooster', dx: 0.22, dy: 0.35, speed: 44, quote: 'Gà trống gáy vang ó o o đón nắng sớm!' },
      { role: 'hen', dx: 0.5, dy: 0.65, speed: 38, quote: 'Gà mái nhảy ổ cục ta cục tác đẻ trứng!' },
      { role: 'hen', dx: 0.78, dy: 0.4, speed: 36, quote: 'Gà mái chăm chỉ bới rơm tìm thóc!' },
      { role: 'chick', dx: 0.38, dy: 0.8, speed: 34, quote: 'Gà con lông vàng lon ton mổ thóc!' },
      { role: 'chick', dx: 0.66, dy: 0.72, speed: 36, quote: 'Gà con chíp chíp ríu rít quanh mẹ!' },
    ];
    for (const m of coopFamily) {
      this.addAnimalSprite({
        kind: 'chicken',
        role: m.role,
        x: cb.minX + (cb.maxX - cb.minX) * m.dx,
        y: cb.minY + (cb.maxY - cb.minY) * m.dy,
        bounds: cb,
        texKey: 'farm:livestock:chicken',
        idleAnim: `farm:chicken:${m.role}:idle`,
        walkAnim: `farm:chicken:${m.role}:walk`,
        peckAnim: `farm:chicken:${m.role}:peck`,
        speed: m.speed,
        label: m.quote,
      });
    }

    // 2. Cattle Pasture: 2 Dairy Cows (Holstein + Golden-Brown)
    const cowB = this.penBoundsFor('cow');
    for (const [i, variant] of (['holstein', 'golden'] as const).entries()) {
      this.addAnimalSprite({
        kind: 'cow',
        role: variant,
        x: cowB.minX + (cowB.maxX - cowB.minX) * (i === 0 ? 0.3 : 0.72),
        y: cowB.minY + (cowB.maxY - cowB.minY) * (i === 0 ? 0.42 : 0.7),
        bounds: cowB,
        texKey: 'farm:livestock:cow',
        idleAnim: `farm:cow:${variant}:idle`,
        walkAnim: `farm:cow:${variant}:walk`,
        speed: 28,
        label: 'Bò sữa Đồng Nai thong thả nhai cỏ mật!',
      });
    }

    // 3. Pig Pen: 3 Nam Bo Spotted Pigs near the mud wallow
    const pigB = this.penBoundsFor('pig');
    for (const [dx, dy] of [
      [0.24, 0.45],
      [0.54, 0.74],
      [0.8, 0.52],
    ]) {
      this.addAnimalSprite({
        kind: 'pig',
        x: pigB.minX + (pigB.maxX - pigB.minX) * dx!,
        y: pigB.minY + (pigB.maxY - pigB.minY) * dy!,
        bounds: pigB,
        texKey: 'farm:livestock:pig',
        idleAnim: 'farm:pig:idle',
        walkAnim: 'farm:pig:walk',
        speed: 32,
        label: 'Heo mọi sọc dưa ủi bùn vui vẻ!',
      });
    }

    // 4. Goat & Sheep Hillside Meadow: 2 Goats + 2 Fluffy Sheep
    const goatB = this.penBoundsFor('goat');
    for (const [dx, dy] of [
      [0.24, 0.42],
      [0.56, 0.74],
    ]) {
      this.addAnimalSprite({
        kind: 'goat',
        x: goatB.minX + (goatB.maxX - goatB.minX) * dx!,
        y: goatB.minY + (goatB.maxY - goatB.minY) * dy!,
        bounds: goatB,
        texKey: 'farm:livestock:goat',
        idleAnim: 'farm:goat:idle',
        walkAnim: 'farm:goat:walk',
        speed: 36,
        label: 'Dê núi Bách Thảo nhai rơm ngon lành!',
      });
    }
    for (const [dx, dy] of [
      [0.76, 0.46],
      [0.36, 0.78],
    ]) {
      this.addAnimalSprite({
        kind: 'sheep',
        x: goatB.minX + (goatB.maxX - goatB.minX) * dx!,
        y: goatB.minY + (goatB.maxY - goatB.minY) * dy!,
        bounds: goatB,
        texKey: 'farm:livestock:sheep',
        idleAnim: 'farm:sheep:fluffy:idle',
        walkAnim: 'farm:sheep:fluffy:walk',
        speed: 26,
        label: 'Cừu Phan Rang lông bông trắng muốt!',
      });
    }

    // 5. Lotus Pond Swimming Duck Family (3 ducks using dedicated foot-free swim frames!)
    const pondB = this.penBoundsFor('duck', true);
    for (let i = 0; i < 3; i++) {
      this.addAnimalSprite({
        kind: 'duck',
        x: pondB.minX + 52 + i * 54,
        y: pondB.minY + 34 + (i % 2) * 32,
        bounds: pondB,
        texKey: 'farm:livestock:duck',
        idleAnim: 'farm:duck:swim',
        walkAnim: 'farm:duck:swim',
        speed: 18,
        label: 'Đàn vịt xiêm thong thả bơi giữa hồ sen!',
        swimming: true,
      });
    }

    this.wanderTimer = this.scene.time.addEvent({
      delay: 2900,
      callback: () => this.wanderStep(),
      loop: true,
    });
  }

  /**
   * Synchronizes real owned livestock IDs, sheep sheared visuals, and crisp pixel
   * readiness bubbles (egg/milk/wool/truffle/hungry) from authoritative FarmSnapshot!
   */
  syncFromSnapshot(snapshot: FarmSnapshot | null): void {
    if (this.destroyed || !this.spawned || !this.scene.sys?.isActive()) return;

    // Clear existing badges first
    for (const badge of this.badges.values()) {
      badge.destroy();
    }
    this.badges.clear();

    const ownedByKind = new Map<LivestockKind, FarmAnimalState[]>();
    for (const a of snapshot?.animals ?? []) {
      const k = a.animalType as LivestockKind;
      const arr = ownedByKind.get(k) ?? [];
      arr.push(a);
      ownedByKind.set(k, arr);
    }

    const cursors = new Map<LivestockKind, number>();
    for (const spr of this.animals) {
      if (!spr.active) continue;
      const kind = spr.getData('kind') as LivestockKind;
      const list = ownedByKind.get(kind);
      const idx = cursors.get(kind) ?? 0;
      const rec = list?.[idx];
      cursors.set(kind, idx + 1);

      spr.setData('animalId', rec?.id ?? null);
      if (!rec) continue;

      // Update sheep fluffy vs sheared visual based on collect readiness!
      if (kind === 'sheep') {
        const sheared = !rec.yieldReady && !!rec.lastYieldAt;
        const idleKey = sheared ? 'farm:sheep:sheared:idle' : 'farm:sheep:fluffy:idle';
        const walkKey = sheared ? 'farm:sheep:sheared:walk' : 'farm:sheep:fluffy:walk';
        spr.setData('idleAnim', idleKey);
        spr.setData('walkAnim', walkKey);
        if (
          !spr.getData('isWalking') &&
          this.scene.anims.exists(idleKey) &&
          !useUi.getState().reducedMotion
        ) {
          spr.play(idleKey, true);
        }
      }

      // Show crisp floating pixel readiness / hunger badge!
      let iconIdx: number | null = null;
      if (rec.yieldReady) {
        iconIdx = ICON_INDEX_FOR_YIELD[kind];
      } else if (rec.isHungry) {
        iconIdx = 11; // hungry hay icon
      }
      if (iconIdx !== null && this.scene.textures.exists('farm:icons')) {
        const badge = this.scene.add
          .image(Math.round(spr.x), Math.round(spr.y - spr.height * 0.72), 'farm:icons', iconIdx)
          .setOrigin(0.5, 1)
          .setDepth(spr.depth + 20);
        if (!useUi.getState().reducedMotion) {
          this.scene.tweens.add({
            targets: badge,
            y: badge.y - 4,
            duration: 950,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        }
        this.badges.set(spr, badge);
      }
    }
  }

  private wanderStep(): void {
    if (this.destroyed || useUi.getState().reducedMotion) return;

    for (const sprite of this.animals) {
      if (!sprite || !sprite.active || sprite.getData('isWalking')) continue;
      const idleAnim = sprite.getData('idleAnim') as string;
      const walkAnim = sprite.getData('walkAnim') as string;
      const peckAnim = sprite.getData('peckAnim') as string | undefined;
      const speed = (sprite.getData('speed') as number) || 32;

      const roll = Math.random();
      if (peckAnim && roll < 0.36) {
        if (this.scene.anims.exists(peckAnim)) sprite.play(peckAnim, true);
      } else if (roll < 0.56) {
        if (this.scene.anims.exists(idleAnim)) sprite.play(idleAnim, true);
      } else {
        this.walkToRandomSpot(sprite, walkAnim, idleAnim, speed);
      }
    }
  }

  private walkToRandomSpot(
    sprite: Phaser.GameObjects.Sprite,
    walkAnim: string,
    idleAnim: string,
    speed: number,
  ): void {
    if (this.destroyed || !sprite.active) return;
    const b = sprite.getData('bounds') as PenBounds | undefined;
    if (!b) return;

    const targetX = Phaser.Math.Clamp(sprite.x + (Math.random() - 0.5) * 96, b.minX, b.maxX);
    const targetY = Phaser.Math.Clamp(sprite.y + (Math.random() - 0.5) * 68, b.minY, b.maxY);
    const dist = Math.hypot(targetX - sprite.x, targetY - sprite.y);
    if (dist < 10) return;

    const prevTween = sprite.getData('walkTween') as Phaser.Tweens.Tween | undefined;
    if (prevTween && prevTween.isPlaying()) prevTween.stop();

    const swimming = Boolean(sprite.getData('swimming'));
    sprite.setData('isWalking', true);
    sprite.setFlipX(targetX < sprite.x);
    if (this.scene.anims.exists(walkAnim)) sprite.play(walkAnim, true);

    const duration = (dist / speed) * 1000;
    const tween = this.scene.tweens.add({
      targets: sprite,
      x: targetX,
      y: targetY,
      duration,
      onUpdate: () => {
        if (!sprite.active) return;
        const depth = swimming ? -6 : Math.round(sprite.y);
        if (sprite.depth !== depth) sprite.setDepth(depth);
        const badge = this.badges.get(sprite);
        if (badge && badge.active) {
          badge.setX(Math.round(sprite.x));
          if (badge.depth !== depth + 20) badge.setDepth(depth + 20);
        }
      },
      onComplete: () => {
        if (!sprite.active) return;
        sprite.setData('isWalking', false);
        sprite.setData('walkTween', null);
        if (this.scene.anims.exists(idleAnim)) sprite.play(idleAnim, true);
      },
    });
    sprite.setData('walkTween', tween);
  }

  interactWithAnimal(sprite: Phaser.GameObjects.Sprite, message: string): void {
    if (this.destroyed || !sprite.active) return;
    play('pop');
    useUi.getState().toast({ kind: 'reward', title: 'Thân Thiện', body: message });

    const prevTween = sprite.getData('walkTween') as Phaser.Tweens.Tween | undefined;
    if (prevTween && prevTween.isPlaying()) {
      prevTween.stop();
      sprite.setData('walkTween', null);
    }
    sprite.setData('isWalking', false);

    if (!useUi.getState().reducedMotion) {
      const originY = sprite.y;
      this.scene.tweens.add({
        targets: sprite,
        y: originY - 10,
        duration: 150,
        yoyo: true,
        ease: 'Quad.easeOut',
        onComplete: () => {
          if (sprite.active) {
            sprite.y = originY;
            const idleAnim = sprite.getData('idleAnim') as string;
            if (idleAnim && this.scene.anims.exists(idleAnim)) sprite.play(idleAnim, true);
          }
        },
      });
    }

    spawnPixelHeartPopup(this.scene, sprite.x, sprite.y);
  }

  getNearestAnimal(x: number, y: number, radius = 52): Phaser.GameObjects.Sprite | null {
    let nearest: Phaser.GameObjects.Sprite | null = null;
    let minDist = radius;
    for (const a of this.animals) {
      if (!a.active) continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < minDist) {
        minDist = d;
        nearest = a;
      }
    }
    return nearest;
  }

  destroy(): void {
    this.destroyed = true;
    this.wanderTimer?.destroy();
    this.wanderTimer = null;
    for (const badge of this.badges.values()) badge.destroy();
    this.badges.clear();
    for (const sprite of this.animals) {
      const tween = sprite.getData('walkTween') as Phaser.Tweens.Tween | undefined;
      if (tween) tween.stop();
      sprite.destroy();
    }
    this.animals = [];
    this.spawned = false;
  }
}
