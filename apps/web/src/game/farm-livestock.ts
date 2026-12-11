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
import { useFarmUi, type FarmNearbyTarget } from '../lib/farm-store';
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
    ['farm:livestock:chicken', '/farm/sprites/livestock_chicken.png', 64, 64],
    ['farm:livestock:duck', '/farm/sprites/livestock_duck.png', 64, 64],
    ['farm:livestock:cow', '/farm/sprites/livestock_cow.png', 104, 88],
    ['farm:livestock:pig', '/farm/sprites/livestock_pig.png', 88, 72],
    ['farm:livestock:goat', '/farm/sprites/livestock_goat.png', 88, 80],
    ['farm:livestock:sheep', '/farm/sprites/livestock_sheep.png', 88, 80],
    ['farm:livestock:bees', '/farm/sprites/livestock_bees.png', 64, 64],
    ['farm:icons', '/farm/sprites/farm_icons_atlas.png', 64, 64],
  ];
  for (const [key, url, frameWidth, frameHeight] of sheets) {
    if (!scene.textures.exists(key)) {
      scene.load.spritesheet(key, url, { frameWidth, frameHeight });
    }
  }
}

export class FarmLivestockManager {
  private scene: Phaser.Scene;
  private onInteract: ((target: FarmNearbyTarget, opts?: { shiftKey?: boolean }) => void) | null = null;
  /** Exposed for Playwright inspection & FarmScene interaction */
  public animals: Phaser.GameObjects.Sprite[] = [];
  private spriteByAnimalId = new Map<string, Phaser.GameObjects.Sprite>();
  private badges = new Map<Phaser.GameObjects.Sprite, Phaser.GameObjects.Image>();
  private wanderTimer: Phaser.Time.TimerEvent | null = null;
  private loaded = false;
  private spawned = false;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    onInteract?: (target: FarmNearbyTarget, opts?: { shiftKey?: boolean }) => void,
  ) {
    this.scene = scene;
    this.onInteract = onInteract ?? null;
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
        this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
      } else {
        // 2x HD illustrated sheets use crisp LINEAR filtering at 0.5x Retina display scale
        this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
      }
    }
    this.scene.textures.get('farm:icons')?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
    this.scene.textures.get('farm:livestock:bees')?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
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
    // 2x HD Retina illustrated sprites render at 0.56x crisp scale (slightly fuller cozy silhouette on map!)
    const isHd = spr.frame.width >= 60;
    spr.setScale(isHd ? 0.58 : 1);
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

    const facility =
      opts.kind === 'chicken' || opts.kind === 'duck'
        ? 'poultry_coop'
        : opts.kind === 'cow'
          ? 'cattle_pasture'
          : opts.kind === 'pig'
            ? 'pig_pen'
            : 'goat_pen';

    spr.setInteractive({ useHandCursor: true }).on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
      const animalId = (spr.getData('animalId') as string | undefined) ?? opts.kind;
      const def = ANIMALS[opts.kind];
      const target: FarmNearbyTarget = {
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
        label: (spr.getData('animalName') as string | undefined) || def.name,
        worldX: spr.x,
        worldY: spr.y,
        meta: { animalType: opts.kind, animalId: spr.getData('animalId') ?? null, facility },
      };
      const trigger = () => {
        this.interactWithAnimal(spr, opts.label);
        useFarmUi.getState().requestFarmInteract(target, { shiftKey: Boolean(pointer.event?.shiftKey) });
      };
      if (this.onInteract) {
        this.onInteract(target, { shiftKey: Boolean(pointer.event?.shiftKey) });
      } else {
        trigger();
      }
    });

    this.animals.push(spr);
    return spr;
  }

  private deterministicHash(str: string): number {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  private spawnSpriteForRecord(rec: FarmAnimalState, indexInKind: number): Phaser.GameObjects.Sprite {
    const kind = rec.animalType as LivestockKind;
    const h = this.deterministicHash(rec.id);
    const fx = 0.16 + (h % 680) / 1000;
    const fy = 0.24 + ((h >>> 10) % 580) / 1000;
    const swimming = kind === 'duck' && indexInKind % 2 === 0;
    const bounds = this.penBoundsFor(kind, swimming);
    const x = bounds.minX + (bounds.maxX - bounds.minX) * fx;
    const y = bounds.minY + (bounds.maxY - bounds.minY) * fy;

    let role: string = kind;
    let idleAnim = `farm:${kind}:idle`;
    let walkAnim = `farm:${kind}:walk`;
    let peckAnim: string | undefined;
    let speed = 32;
    const quote = ANIMALS[kind]?.soundBubble ?? `${rec.name} vui vẻ chào bạn!`;

    if (kind === 'chicken') {
      const roles = ['hen', 'rooster', 'hen', 'chick'] as const;
      role = roles[indexInKind % roles.length]!;
      idleAnim = `farm:chicken:${role}:idle`;
      walkAnim = `farm:chicken:${role}:walk`;
      peckAnim = `farm:chicken:${role}:peck`;
      speed = role === 'rooster' ? 42 : 36;
    } else if (kind === 'duck') {
      idleAnim = swimming ? 'farm:duck:swim' : 'farm:duck:land:idle';
      walkAnim = swimming ? 'farm:duck:swim' : 'farm:duck:land:walk';
      speed = swimming ? 20 : 32;
    } else if (kind === 'cow') {
      role = indexInKind % 2 === 0 ? 'holstein' : 'golden';
      idleAnim = `farm:cow:${role}:idle`;
      walkAnim = `farm:cow:${role}:walk`;
      speed = 26;
    } else if (kind === 'sheep') {
      const sheared = !rec.yieldReady && Boolean(rec.lastYieldAt);
      role = sheared ? 'sheared' : 'fluffy';
      idleAnim = `farm:sheep:${role}:idle`;
      walkAnim = `farm:sheep:${role}:walk`;
      speed = 26;
    } else if (kind === 'goat') {
      speed = 36;
    }

    const spr = this.addAnimalSprite({
      kind,
      role,
      x,
      y,
      bounds,
      texKey: `farm:livestock:${kind}`,
      idleAnim,
      walkAnim,
      peckAnim,
      speed,
      label: quote,
      swimming,
      animalId: rec.id,
    });
    spr.setData('animalName', rec.name);
    return spr;
  }

  spawnLivestock(): void {
    if (this.spawned || this.destroyed || !this.scene.sys) return;
    this.spawned = true;

    // Strictly authentic: real DB-owned animals are spawned dynamically in syncFromSnapshot()!
    this.wanderTimer = this.scene.time.addEvent({
      delay: 2900,
      callback: () => this.wanderStep(),
      loop: true,
    });
  }

  /**
   * Reconciles rendered livestock 1:1 with authoritative DB-owned `snapshot.animals`,
   * updating sheep sheared visuals and floating readiness/hunger bubbles!
   */
  syncFromSnapshot(snapshot: FarmSnapshot | null): void {
    if (this.destroyed || !this.spawned || !this.scene.sys?.isActive()) return;

    // Clear existing badges first
    for (const badge of this.badges.values()) {
      badge.destroy();
    }
    this.badges.clear();

    const owned = snapshot?.animals ?? [];
    const aliveIds = new Set(owned.map((a) => a.id));

    // 1. Remove sprites for sold/removed animals
    for (const [id, spr] of [...this.spriteByAnimalId.entries()]) {
      if (!aliveIds.has(id)) {
        const tw = spr.getData('walkTween') as Phaser.Tweens.Tween | undefined;
        if (tw) tw.stop();
        spr.destroy();
        this.spriteByAnimalId.delete(id);
        this.animals = this.animals.filter((a) => a !== spr);
      }
    }

    // 2. Spawn or update each owned animal
    const kindCounter = new Map<LivestockKind, number>();
    for (const rec of owned) {
      const kind = rec.animalType as LivestockKind;
      const idx = kindCounter.get(kind) ?? 0;
      kindCounter.set(kind, idx + 1);

      let spr = this.spriteByAnimalId.get(rec.id);
      if (!spr || !spr.active) {
        spr = this.spawnSpriteForRecord(rec, idx);
        this.spriteByAnimalId.set(rec.id, spr);
      }

      spr.setData('animalId', rec.id);
      spr.setData('animalName', rec.name);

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

      // Show crisp floating 2x HD readiness / hunger badge!
      let iconIdx: number | null = null;
      if (rec.yieldReady) {
        iconIdx = ICON_INDEX_FOR_YIELD[kind];
      } else if (rec.isHungry) {
        iconIdx = 11; // hungry hay icon
      }
      if (iconIdx !== null && this.scene.textures.exists('farm:icons')) {
        const badge = this.scene.add
          .image(Math.round(spr.x), Math.round(spr.y - spr.displayHeight * 0.85), 'farm:icons', iconIdx)
          .setOrigin(0.5, 1)
          .setScale(0.5)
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
          badge.setY(Math.round(sprite.y - sprite.displayHeight * 0.85));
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
    this.spriteByAnimalId.clear();
    this.spawned = false;
  }
}
