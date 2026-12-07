import { describe, expect, it } from 'vitest';
import { AdaptiveCrowdController, buildPaddedViewport, isPointInViewport } from './crowd-lod';

describe('AdaptiveCrowdController & frustum culling', () => {
  it('culls off-screen peers and assigns full LOD to nearest peers under crowd load', () => {
    const ctrl = new AdaptiveCrowdController();
    const vp = buildPaddedViewport({ x: 400, y: 300, width: 640, height: 360 }, 160)!;
    expect(isPointInViewport(720, 480, vp)).toBe(true);
    expect(isPointInViewport(50, 50, vp)).toBe(false);

    // 40 visible peers at increasing distances + 20 off-screen peers
    const peers = [
      ...Array.from({ length: 40 }, (_, i) => ({ id: `vis_${i}`, x: 720 + i * 8, y: 480 })),
      ...Array.from({ length: 20 }, (_, i) => ({ id: `far_${i}`, x: 20 + i * 2, y: 20 })),
    ];

    const { tiers, summary } = ctrl.classify(720, 480, peers, vp, 'auto');
    expect(summary.visiblePeers).toBe(40);
    expect(summary.offscreenPeers).toBe(20);
    expect(summary.fullVfxPeers).toBe(14);
    expect(summary.litePeers).toBe(26);
    expect(summary.allowRemoteDust).toBe(false);

    // Nearest 14 get 'full', remaining 26 visible get 'lite', 20 outside viewport get 'offscreen'
    expect(tiers.get('vis_0')).toBe('full');
    expect(tiers.get('vis_13')).toBe('full');
    expect(tiers.get('vis_14')).toBe('lite');
    expect(tiers.get('vis_39')).toBe('lite');
    expect(tiers.get('far_0')).toBe('offscreen');
  });

  it('dynamically tightens full-VFX budget in auto mode when frame times spike, and recovers smoothly', () => {
    const ctrl = new AdaptiveCrowdController();
    expect(ctrl.maxFullVfxPeers('auto')).toBe(14);
    expect(ctrl.maxFullVfxPeers('performance')).toBe(4);
    expect(ctrl.maxFullVfxPeers('high')).toBe(28);

    // Sustained ~35ms frames (< 30 FPS) -> auto tightens down to 4 full peers
    for (let i = 0; i < 40; i++) ctrl.recordFrame(35);
    expect(ctrl.maxFullVfxPeers('auto')).toBe(4);

    // Sustained 16ms frames (60 FPS) -> recovers back to 14 full peers
    for (let i = 0; i < 60; i++) ctrl.recordFrame(16);
    expect(ctrl.maxFullVfxPeers('auto')).toBe(14);
  });

  it('ignores tab-switch spike deltas (> 200ms) so switching tabs does not falsely degrade quality', () => {
    const ctrl = new AdaptiveCrowdController();
    for (let i = 0; i < 10; i++) ctrl.recordFrame(5000);
    expect(ctrl.maxFullVfxPeers('auto')).toBe(14);
  });
});
