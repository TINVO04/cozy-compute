import {
  FARM_VALLEY_TRACTOR_PAD,
  TILE,
  TRACTOR_TIERS,
  getAnyFarmPlotRect,
  getFarmPlotMapKind,
  getTractorSweepTargetPlots,
  type ActiveTractorTier,
  type FarmMapKind,
  type FarmSnapshot,
  type TractorSweepMode,
  type TractorSweepScope,
  type TractorTier,
} from '@cozy/game-data';
import Phaser from 'phaser';
import { useFarmUi, type FarmNearbyTarget } from '../lib/farm-store';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { isPrimaryCanvasPointerEvent } from './farm-pointer';

export const TRACTOR_TEXTURE_KEYS: Record<ActiveTractorTier, string> = {
  1: 'farm:tractor_lv1',
  2: 'farm:tractor_lv2',
  3: 'farm:tractor_lv3',
};

export function tractorTextureKey(tier: number): string {
  if (tier >= 3) return TRACTOR_TEXTURE_KEYS[3];
  if (tier === 2) return TRACTOR_TEXTURE_KEYS[2];
  return TRACTOR_TEXTURE_KEYS[1];
}

export function preloadFarmTractorAssets(scene: Phaser.Scene): void {
  const sheets: [string, string][] = [
    [TRACTOR_TEXTURE_KEYS[1], '/farm/sprites/tractor_lv1.png'],
    [TRACTOR_TEXTURE_KEYS[2], '/farm/sprites/tractor_lv2.png'],
    [TRACTOR_TEXTURE_KEYS[3], '/farm/sprites/tractor_lv3.png'],
  ];
  for (const [key, url] of sheets) {
    if (!scene.textures.exists(key)) {
      scene.load.spritesheet(key, url, { frameWidth: 72, frameHeight: 72 });
    }
  }
}

export function sweepModeHighlightColor(mode: TractorSweepMode): number {
  switch (mode) {
    case 'till':
      return 0xf59e0b;
    case 'water':
      return 0x38bdf8;
    case 'plant':
      return 0x86efac;
    case 'harvest':
    default:
      return 0xfde047;
  }
}

export interface TractorSweepPreview {
  anchor: number | null;
  indices: number[];
  mode: TractorSweepMode;
  scope: TractorSweepScope;
  previewKey: string;
  drawKey: string;
}

/**
 * Manages the interactive Parked Tractor prop (auto-hides when mounted!),
 * live Tractor Sweep lane highlight graphics, and ambient tractor exhaust puffs.
 */
export class FarmTractorWorldSystem {
  private parkedSprite: Phaser.GameObjects.Image | null = null;
  private parkedBadge: Phaser.GameObjects.Image | null = null;
  private exhaustAccMs = 0;
  private activeExhaustPuffs = 0;
  private tier: TractorTier = 0;
  private lastParkedKey = '';
  private lastPreviewKey = '';

  constructor(
    private scene: Phaser.Scene,
    private mapKind: FarmMapKind,
  ) {}

  private parkedAnchor(): { x: number; y: number } {
    if (this.mapKind === 'farm_valley') {
      return { x: Math.round(FARM_VALLEY_TRACTOR_PAD.x), y: Math.round(FARM_VALLEY_TRACTOR_PAD.y + 22) };
    }
    return { x: Math.round(15.35 * TILE), y: Math.round(7.7 * TILE) };
  }

  init(): void {
    for (const key of Object.values(TRACTOR_TEXTURE_KEYS)) {
      this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }

    const pos = this.parkedAnchor();
    const initialTex = this.scene.textures.exists(TRACTOR_TEXTURE_KEYS[1])
      ? TRACTOR_TEXTURE_KEYS[1]
      : 'farm:tractor';
    if (!this.scene.textures.exists(initialTex)) return;

    // Facing Right (row 2, col 0 -> frame 8) on Farmstead; facing Down (frame 0) in Valley Depot bay!
    const defaultFrame = initialTex === 'farm:tractor' ? 0 : this.mapKind === 'farm_valley' ? 0 : 8;
    this.parkedSprite = this.scene.add
      .image(pos.x, pos.y, initialTex, defaultFrame)
      .setOrigin(0.5, 0.92)
      .setDepth(pos.y)
      .setName(`${this.mapKind}:estate:tractor`);

    this.parkedSprite
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
        play('pop');
        useFarmUi.getState().requestFarmInteract(this.getParkedTarget());
      });

    if (this.scene.textures.exists('farm:icons')) {
      this.parkedBadge = this.scene.add
        .image(pos.x, pos.y - 54, 'farm:icons', 16)
        .setOrigin(0.5, 1)
        .setScale(0.5)
        .setDepth(pos.y + 24)
        .setVisible(false);
    }
  }

  getParkedTarget(): FarmNearbyTarget {
    const pos = this.parkedAnchor();
    const snap = useFarmUi.getState().snapshot;
    const tier = snap?.tractor?.tier ?? this.tier;
    const fuel = snap?.tractor?.fuel ?? 0;
    const maxFuel = snap?.tractor?.maxFuel ?? 100;
    const label = tier > 0 ? TRACTOR_TIERS[tier as ActiveTractorTier].name : 'Trạm Máy Cày Nông Trại';
    const sublabel =
      tier > 0 ? `Nhiên liệu ${fuel}/${maxFuel} · Nhấn [T] để lái` : 'Mở khóa máy cày để quét cả luống!';
    return {
      kind: 'tractor',
      id: 'farm_tractor',
      poiId: 'valley_tractor_depot',
      label,
      sublabel,
      actionHint: tier > 0 ? 'Mở bảng Máy Cày hoặc nhấn [T]' : 'Mở khóa Máy Cày',
      worldX: pos.x,
      worldY: pos.y + 8,
    };
  }

  syncFromSnapshot(snapshot: FarmSnapshot | null): void {
    const nextTier = snapshot?.tractor?.tier ?? 0;
    this.tier = nextTier as TractorTier;
    this.refreshParkedVisual();
  }

  private refreshParkedVisual(): void {
    if (!this.parkedSprite || !this.parkedSprite.active) return;
    const ui = useFarmUi.getState();
    const mounted = ui.tractorDriving;
    const stateKey = `${mounted ? 1 : 0}:${this.tier}`;
    if (stateKey === this.lastParkedKey) return;
    this.lastParkedKey = stateKey;

    const activeTier = (this.tier > 0 ? this.tier : 1) as ActiveTractorTier;
    const texKey = tractorTextureKey(activeTier);

    if (this.scene.textures.exists(texKey)) {
      const frame = this.mapKind === 'farm_valley' ? 0 : 8;
      if (this.parkedSprite.texture.key !== texKey || Number(this.parkedSprite.frame.name) !== frame) {
        this.parkedSprite.setTexture(texKey, frame);
      }
    }

    // Auto-hide parked tractor while player is driving it; dim slightly if not yet unlocked
    this.parkedSprite.setVisible(!mounted);
    this.parkedSprite.setAlpha(this.tier > 0 ? 1 : 0.72);
    if (this.parkedBadge && this.parkedBadge.active) {
      this.parkedBadge.setVisible(!mounted && this.tier > 0);
    }
  }

  /**
   * Computes the current tractor sweep preview and a dirty-check draw key so
   * `FarmWorldController` only clears & redraws `hoverGraphics` when the sweep changes.
   */
  resolveSweepPreview(
    selfX?: number,
    selfY?: number,
    nearbyPlotIndex?: number | null,
  ): TractorSweepPreview | null {
    const state = useFarmUi.getState();
    if (!state.tractorDriving) {
      if (this.lastPreviewKey !== '' || state.tractorPreviewPlotIndices.length > 0) {
        this.lastPreviewKey = '';
        state.setTractorPreviewPlotIndices([]);
      }
      return null;
    }

    const tier = (state.tractorTier > 0 ? state.tractorTier : 1) as ActiveTractorTier;
    let anchor = state.hoveredPlotIndex;
    // Only use hovered plot if it is on this map AND actually within tractor sweep reach (<= 300px)!
    if (anchor !== null) {
      if (getFarmPlotMapKind(anchor) !== this.mapKind) {
        anchor = null;
      } else if (selfX !== undefined && selfY !== undefined) {
        const hr = getAnyFarmPlotRect(anchor);
        if (Math.hypot(hr.x + hr.w / 2 - selfX, hr.y + hr.h / 2 - selfY) > 300) {
          anchor = null;
        }
      }
    }
    if (anchor === null) {
      anchor = nearbyPlotIndex ?? null;
    }
    if (anchor === null && selfX !== undefined && selfY !== undefined) {
      // Find closest plot on active map within 2.25 tiles of tractor nose!
      const start = this.mapKind === 'farm_valley' ? 60 : 0;
      const count = this.mapKind === 'farm_valley' ? 16 : 60;
      let bestIdx: number | null = null;
      let bestDist = 2.25 * TILE;
      for (let i = start; i < start + count; i++) {
        const r = getAnyFarmPlotRect(i);
        const d = Math.hypot(r.x + r.w / 2 - selfX, r.y + r.h / 2 - selfY);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      anchor = bestIdx;
    }

    if (anchor === null || getFarmPlotMapKind(anchor) !== this.mapKind) {
      return {
        anchor: null,
        indices: [],
        mode: state.tractorMode,
        scope: state.tractorScope,
        previewKey: 'none',
        drawKey: `tractor:none:${state.tractorMode}:${state.tractorScope}:none`,
      };
    }

    const indices = getTractorSweepTargetPlots(tier, anchor, state.tractorScope);
    const previewKey = indices.length > 0 ? indices.join(',') : 'none';
    return {
      anchor,
      indices,
      mode: state.tractorMode,
      scope: state.tractorScope,
      previewKey,
      drawKey: `tractor:${anchor}:${state.tractorMode}:${state.tractorScope}:${previewKey}`,
    };
  }

  /** Renders a resolved tractor sweep preview onto `hoverGraphics` and syncs HUD preview indices on change. */
  renderSweepPreview(hoverGraphics: Phaser.GameObjects.Graphics, preview: TractorSweepPreview): void {
    const state = useFarmUi.getState();
    if (preview.previewKey !== this.lastPreviewKey) {
      this.lastPreviewKey = preview.previewKey;
      state.setTractorPreviewPlotIndices(preview.indices);
    }
    if (preview.anchor === null || preview.indices.length === 0) return;

    const col = sweepModeHighlightColor(preview.mode);
    for (let i = 0; i < preview.indices.length; i++) {
      const idx = preview.indices[i]!;
      const r = getAnyFarmPlotRect(idx);
      const isPrimary = idx === preview.anchor;
      hoverGraphics.lineStyle(isPrimary ? 2.5 : 2, col, isPrimary ? 0.98 : 0.78);
      hoverGraphics.fillStyle(col, isPrimary ? 0.22 : 0.13);
      hoverGraphics.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
      hoverGraphics.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
    }
  }

  /**
   * Computes and draws the live atomic Row/Bed Tractor Sweep footprint when mounted,
   * and pushes `tractorPreviewPlotIndices` to `useFarmUi` for the HUD `[Space/E] Quét (N ô)` CTA.
   * Returns true if tractor sweep preview handled `hoverGraphics`.
   */
  drawSweepPreview(
    hoverGraphics: Phaser.GameObjects.Graphics,
    selfX?: number,
    selfY?: number,
    nearbyPlotIndex?: number | null,
  ): boolean {
    const preview = this.resolveSweepPreview(selfX, selfY, nearbyPlotIndex);
    if (!preview) return false;
    this.renderSweepPreview(hoverGraphics, preview);
    return true;
  }

  /** Spawns tiny crisp pixel exhaust smoke puffs when self is driving the tractor! */
  update(delta: number, self?: { x: number; y: number; dir?: number; moving?: boolean } | null): void {
    this.refreshParkedVisual();
    const ui = useUi.getState();
    if (!self || !useFarmUi.getState().tractorDriving || ui.reducedMotion) return;

    const isPerf = ui.graphicsQuality === 'performance';
    if (isPerf && this.activeExhaustPuffs >= 2) return;

    const interval = isPerf ? (self.moving ? 520 : 1400) : self.moving ? 190 : 620;
    this.exhaustAccMs += Math.min(delta, 50);
    if (this.exhaustAccMs < interval) return;
    this.exhaustAccMs = 0;

    if (!this.scene.textures.exists('farm:px:smoke')) return;
    const dir = self.dir ?? 0;
    const offX = dir === 1 ? -14 : dir === 2 ? 14 : dir === 0 ? -12 : 12;
    const offY = dir === 3 ? -48 : -44;
    const puff = this.scene.add
      .image(Math.round(self.x + offX), Math.round(self.y + offY), 'farm:px:smoke')
      .setOrigin(0.5)
      .setDepth(Math.round(self.y) + 25)
      .setScale(self.moving ? 0.58 : 0.44)
      .setAlpha(0.55);

    this.activeExhaustPuffs++;
    this.scene.tweens.add({
      targets: puff,
      x: puff.x + (dir === 2 ? -14 : dir === 1 ? 14 : (Math.random() - 0.5) * 8),
      y: puff.y - (22 + Math.random() * 10),
      scale: { from: puff.scale, to: 1.2 },
      alpha: { from: 0.55, to: 0 },
      duration: 780,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.activeExhaustPuffs = Math.max(0, this.activeExhaustPuffs - 1);
        if (puff.active) puff.destroy();
      },
    });
  }

  destroy(): void {
    this.parkedSprite?.destroy();
    this.parkedSprite = null;
    this.parkedBadge?.destroy();
    this.parkedBadge = null;
    this.lastParkedKey = '';
    this.lastPreviewKey = '';
    this.activeExhaustPuffs = 0;
  }
}
