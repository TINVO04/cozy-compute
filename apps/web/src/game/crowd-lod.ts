import type { GraphicsQuality } from '../lib/store';

export type AvatarLodTier = 'full' | 'lite' | 'offscreen';

export interface ViewportRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PeerPositionRef {
  id: string;
  x: number;
  y: number;
}

export interface CrowdFrameSummary {
  visiblePeers: number;
  fullVfxPeers: number;
  litePeers: number;
  offscreenPeers: number;
  maxFullPeers: number;
  emaFrameMs: number;
  allowRemoteDust: boolean;
}

const DEFAULT_MARGIN_PX = 160;

/**
 * Pure camera frustum check with generous padding so vehicles, tall wings,
 * and chat bubbles never pop in visibly at screen edges.
 */
export function isPointInViewport(x: number, y: number, vp: ViewportRect): boolean {
  return x >= vp.left && x <= vp.right && y >= vp.top && y <= vp.bottom;
}

export function buildPaddedViewport(
  worldView: { x: number; y: number; width: number; height: number } | null | undefined,
  marginPx = DEFAULT_MARGIN_PX,
): ViewportRect | null {
  if (!worldView || worldView.width <= 0 || worldView.height <= 0) return null;
  return {
    left: worldView.x - marginPx,
    right: worldView.x + worldView.width + marginPx,
    top: worldView.y - marginPx,
    bottom: worldView.y + worldView.height + marginPx,
  };
}

/**
 * Adaptive crowd Level-of-Detail (LOD) & off-screen culling planner.
 * Keeps the local player at 100% fidelity and preserves crisp avatars, outfits,
 * vehicles, boats, nameplates, and chat bubbles for every visible peer, while
 * capping heavy secondary VFX/tweens and skipping off-screen updates when rooms fill up.
 */
export class AdaptiveCrowdController {
  private emaFrameMs = 16.6;
  private pressureLevel: 0 | 1 | 2 = 0;
  private readonly visibleScratch: Array<{ id: string; distSq: number }> = [];
  private readonly tiers = new Map<string, AvatarLodTier>();

  recordFrame(dtMs: number): void {
    // Ignore tab-switch spikes (> 200ms) and invalid deltas so EMA tracks steady render load.
    if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > 200) return;
    this.emaFrameMs = this.emaFrameMs * 0.92 + dtMs * 0.08;
    // Hysteresis prevents rapid toggling right on an FPS threshold.
    if (this.pressureLevel === 0) {
      if (this.emaFrameMs > 28) this.pressureLevel = 2;
      else if (this.emaFrameMs > 22) this.pressureLevel = 1;
    } else if (this.pressureLevel === 1) {
      if (this.emaFrameMs > 30) this.pressureLevel = 2;
      else if (this.emaFrameMs < 18.5) this.pressureLevel = 0;
    } else {
      if (this.emaFrameMs < 23) this.pressureLevel = 1;
    }
  }

  maxFullVfxPeers(quality: GraphicsQuality): number {
    if (quality === 'performance') return 4;
    if (quality === 'high') return 28;
    // 'auto' mode adapts smoothly to sustained GPU/CPU frame time pressure.
    if (this.pressureLevel === 2) return 4;
    if (this.pressureLevel === 1) return 8;
    return 14;
  }

  /**
   * Classifies every remote peer into 'full', 'lite', or 'offscreen'.
   * Reuses internal buffers to stay near-zero allocation at 60 FPS.
   */
  classify(
    focusX: number,
    focusY: number,
    peers: Iterable<PeerPositionRef>,
    viewport: ViewportRect | null,
    quality: GraphicsQuality,
  ): { tiers: ReadonlyMap<string, AvatarLodTier>; summary: CrowdFrameSummary } {
    this.tiers.clear();
    this.visibleScratch.length = 0;
    let offscreenPeers = 0;

    for (const p of peers) {
      if (viewport && !isPointInViewport(p.x, p.y, viewport)) {
        this.tiers.set(p.id, 'offscreen');
        offscreenPeers++;
        continue;
      }
      const dx = p.x - focusX;
      const dy = p.y - focusY;
      this.visibleScratch.push({ id: p.id, distSq: dx * dx + dy * dy });
    }

    const maxFull = this.maxFullVfxPeers(quality);
    const visiblePeers = this.visibleScratch.length;
    let fullVfxPeers = 0;
    let litePeers = 0;

    if (visiblePeers <= maxFull) {
      for (let i = 0; i < visiblePeers; i++) {
        this.tiers.set(this.visibleScratch[i]!.id, 'full');
      }
      fullVfxPeers = visiblePeers;
    } else {
      // Only sort when crowd actually exceeds the full-VFX budget.
      this.visibleScratch.sort((a, b) => a.distSq - b.distSq);
      for (let i = 0; i < visiblePeers; i++) {
        const tier: AvatarLodTier = i < maxFull ? 'full' : 'lite';
        this.tiers.set(this.visibleScratch[i]!.id, tier);
        if (tier === 'full') fullVfxPeers++;
        else litePeers++;
      }
    }

    const allowRemoteDust =
      quality === 'high'
        ? visiblePeers <= 24
        : quality === 'auto'
          ? visiblePeers <= 10 && this.pressureLevel === 0
          : false;

    return {
      tiers: this.tiers,
      summary: {
        visiblePeers,
        fullVfxPeers,
        litePeers,
        offscreenPeers,
        maxFullPeers: maxFull,
        emaFrameMs: this.emaFrameMs,
        allowRemoteDust,
      },
    };
  }
}
