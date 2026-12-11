import {
  FARM_VALLEY_BOAT_BERTHS,
  TILE,
  getFloatingMarketSummary,
  type FarmSnapshot,
  type FloatingMarketBoatSummary,
  type MerchantBoatSpriteKey,
} from '@cozy/game-data';
import Phaser from 'phaser';
import { useFarmUi, type FarmNearbyTarget } from '../lib/farm-store';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { isPrimaryCanvasPointerEvent } from './farm-pointer';

const BOAT_TEXTURE_MAP: Record<MerchantBoatSpriteKey, string> = {
  merchant_boat_flower: 'farm:boat:flower',
  merchant_boat_produce: 'farm:boat:produce',
  merchant_boat_supply: 'farm:boat:supply',
};

interface DockedBoatVisual {
  berthIndex: 0 | 1 | 2;
  baseX: number;
  baseY: number;
  phase: number;
  summary: FloatingMarketBoatSummary;
  sprite: Phaser.GameObjects.Image;
  wake: Phaser.GameObjects.Ellipse;
  surgeBadge: Phaser.GameObjects.Image | null;
  surgeLabel: Phaser.GameObjects.Text;
  bowGlow: Phaser.GameObjects.Image | null;
  waterReflection: Phaser.GameObjects.Image | null;
}

export function preloadFloatingMarketAssets(scene: Phaser.Scene): void {
  const images: [string, string][] = [
    [BOAT_TEXTURE_MAP.merchant_boat_flower, '/farm/sprites/merchant_boat_flower.png'],
    [BOAT_TEXTURE_MAP.merchant_boat_produce, '/farm/sprites/merchant_boat_produce.png'],
    [BOAT_TEXTURE_MAP.merchant_boat_supply, '/farm/sprites/merchant_boat_supply.png'],
  ];
  for (const [key, url] of images) {
    if (!scene.textures.exists(key)) {
      scene.load.image(key, url);
    }
  }
}

/**
 * Renders the 3 docked Vietnamese Floating Market Merchant Boats (Ghe Chợ Nổi) along the
 * Đồng Nai River Timber Quay, complete with gentle heave/roll bobbing, glowing bow lanterns,
 * HD-2D shimmering river lantern reflections at dusk/night, and live surge price badges!
 */
export class FarmFloatingMarketManager {
  public boats: DockedBoatVisual[] = [];
  private destroyed = false;

  constructor(private scene: Phaser.Scene) {}

  init(): void {
    for (const key of Object.values(BOAT_TEXTURE_MAP)) {
      this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }
    this.ensureReflectionTexture();
    this.syncFromSnapshot(useFarmUi.getState().snapshot);
  }

  private ensureReflectionTexture(): void {
    if (this.scene.textures.exists('glow:river_reflection')) return;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 40;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(48, 20, 2, 48, 20, 44);
    grad.addColorStop(0, 'rgba(255, 240, 170, 0.85)');
    grad.addColorStop(0.45, 'rgba(251, 191, 36, 0.42)');
    grad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 40);
    this.scene.textures.addCanvas('glow:river_reflection', c);
  }

  syncFromSnapshot(snapshot: FarmSnapshot | null): void {
    if (this.destroyed || !this.scene.sys || this.scene.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
    const summary = snapshot?.floatingMarket ?? getFloatingMarketSummary();

    // Clear existing boat visuals before rebuilding from authoritative berth list
    this.clearBoats();

    for (const boatInfo of summary.boats) {
      const berth = FARM_VALLEY_BOAT_BERTHS[boatInfo.berthIndex];
      if (!berth) continue;
      const texKey = BOAT_TEXTURE_MAP[boatInfo.spriteKey] ?? BOAT_TEXTURE_MAP.merchant_boat_flower;
      if (!this.scene.textures.exists(texKey)) continue;

      const bx = Math.round(berth.boatAnchor.x);
      const by = Math.round(berth.boatAnchor.y + 18);

      const wake = this.scene.add.ellipse(bx, by - 4, 146, 22, 0xa9e8e0, 0.25).setDepth(-11);

      const sprite = this.scene.add
        .image(bx, by, texKey)
        .setOrigin(0.5, 0.85)
        .setDepth(Math.round(by))
        .setName(`farm_valley:boat:${boatInfo.berthIndex}`);

      const target: FarmNearbyTarget = {
        kind: 'boat',
        id: boatInfo.boatId,
        poiId: 'valley_floating_market',
        label: boatInfo.name,
        sublabel: `Giá đột biến tới +${boatInfo.topSurgePct}% Xu · ${berth.label}`,
        actionHint: 'Mở Chợ Nổi Giao Thương',
        worldX: berth.interactPoint.x,
        worldY: berth.interactPoint.y,
        meta: { boatId: boatInfo.boatId, berthIndex: boatInfo.berthIndex },
      };

      sprite.setInteractive({ useHandCursor: true }).on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
        play('farm_boat_horn');
        useFarmUi.getState().setActiveMarketBoatId(boatInfo.boatId);
        useFarmUi.getState().requestFarmInteract(target);
      });

      const surgeBadge = this.scene.textures.exists('farm:icons')
        ? this.scene.add
            .image(bx - 16, by - 88, 'farm:icons', 18)
            .setOrigin(0.5, 1)
            .setScale(0.5)
            .setDepth(2360)
        : null;

      const surgeLabel = this.scene.add
        .text(bx + 12, by - 96, `+${boatInfo.topSurgePct}%`, {
          fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: '700',
          color: '#fef08a',
          backgroundColor: 'rgba(130, 37, 38, 0.9)',
          padding: { x: 5, y: 2 },
          resolution: 2,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2365);

      const bowGlow = this.scene.textures.exists('glow:farm_lantern')
        ? this.scene.add
            .image(bx - 64, by - 52, 'glow:farm_lantern')
            .setOrigin(0.5)
            .setScale(1.15)
            .setDepth(2710)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(0)
        : null;

      const waterReflection = this.scene.textures.exists('glow:river_reflection')
        ? this.scene.add
            .image(bx - 56, by + 4, 'glow:river_reflection')
            .setOrigin(0.5)
            .setDepth(2690)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(0)
        : null;

      this.boats.push({
        berthIndex: boatInfo.berthIndex,
        baseX: bx,
        baseY: by,
        phase: boatInfo.berthIndex * 2.15,
        summary: boatInfo,
        sprite,
        wake,
        surgeBadge,
        surgeLabel,
        bowGlow,
        waterReflection,
      });
    }
  }

  getNearestBerthTarget(x: number, y: number, radius = 3.2 * TILE): FarmNearbyTarget | null {
    let best: FarmNearbyTarget | null = null;
    let bestDist = radius;
    for (const b of this.boats) {
      const berth = FARM_VALLEY_BOAT_BERTHS[b.berthIndex];
      if (!berth) continue;
      const d = Math.hypot(berth.interactPoint.x - x, berth.interactPoint.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = {
          kind: 'boat',
          id: b.summary.boatId,
          poiId: 'valley_floating_market',
          label: b.summary.name,
          sublabel: `Giá đột biến tới +${b.summary.topSurgePct}% Xu · ${berth.label}`,
          actionHint: 'Mở Chợ Nổi Giao Thương',
          worldX: berth.interactPoint.x,
          worldY: berth.interactPoint.y,
          distance: d,
          meta: { boatId: b.summary.boatId, berthIndex: b.berthIndex },
        };
      }
    }
    return best;
  }

  update(time: number, lampBrightness: number): void {
    if (!this.scene.sys?.isActive()) return;
    const reduced = useUi.getState().reducedMotion;
    const t = time * 0.0022;

    for (const b of this.boats) {
      if (!b.sprite.active) continue;
      const heave = reduced ? 0 : Math.sin(t + b.phase) * 2.6;
      const roll = reduced ? 0 : Math.sin(t * 0.8 + b.phase + 0.6) * 0.024;
      b.sprite.setY(Math.round(b.baseY + heave)).setRotation(roll);
      b.wake.setScale(1 + (reduced ? 0 : Math.sin(t * 1.4 + b.phase) * 0.05), 1);

      const badgeBob = reduced ? 0 : Math.sin(t * 1.5 + b.phase) * 3;
      b.surgeBadge?.setY(Math.round(b.baseY - 88 + badgeBob));
      b.surgeLabel.setY(Math.round(b.baseY - 96 + badgeBob));

      // Warm golden lantern glow & shimmering river surface reflection at dusk/night!
      const glowAlpha = Math.max(0, Math.min(1, lampBrightness * 0.94));
      const showGlow = glowAlpha > 0.01;
      if (b.bowGlow) {
        if (b.bowGlow.visible !== showGlow) b.bowGlow.setVisible(showGlow);
        if (showGlow) {
          b.bowGlow
            .setPosition(Math.round(b.baseX - 64), Math.round(b.baseY - 52 + heave))
            .setAlpha(glowAlpha);
        }
      }
      if (b.waterReflection) {
        if (b.waterReflection.visible !== showGlow) b.waterReflection.setVisible(showGlow);
        if (showGlow) {
          const shimmer = reduced ? 1 : 0.78 + 0.22 * Math.sin(t * 2.4 + b.phase);
          b.waterReflection
            .setScale(1 + (reduced ? 0 : Math.sin(t * 1.9 + b.phase) * 0.14), 1)
            .setAlpha(glowAlpha * 0.72 * shimmer);
        }
      }
    }
  }

  private clearBoats(): void {
    for (const b of this.boats) {
      b.sprite.destroy();
      b.wake.destroy();
      b.surgeBadge?.destroy();
      b.surgeLabel.destroy();
      b.bowGlow?.destroy();
      b.waterReflection?.destroy();
    }
    this.boats = [];
  }

  destroy(): void {
    this.destroyed = true;
    this.clearBoats();
  }
}
