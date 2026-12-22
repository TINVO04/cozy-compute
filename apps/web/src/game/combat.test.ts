/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { emitSwingFx, RARITY_FX_COLOR, weaponFxColor } from './combat';
import type { SwingFxKind } from '@cozy/game-data';

describe('weaponFxColor', () => {
  it('maps every rarity to a distinct accent', () => {
    const colors = Object.values(RARITY_FX_COLOR);
    expect(new Set(colors).size).toBe(colors.length);
    expect(weaponFxColor('legendary')).toBe(RARITY_FX_COLOR.legendary);
    expect(weaponFxColor('sovereign')).toBe(RARITY_FX_COLOR.sovereign);
  });

  it('falls back to a neutral steel arc for unknown tiers', () => {
    expect(weaponFxColor(null)).toBe(0x93c5fd);
    expect(weaponFxColor('mythic')).toBe(0x93c5fd);
  });
});

interface OpCounts {
  clear: number;
  strokeCircle: number;
  fillCircle: number;
  arc: number;
  destroyed: number;
}

/** Minimal Phaser stand-in exposing only the seams `emitSwingFx` touches, with op counters. */
function stubScene() {
  const ops: OpCounts = { clear: 0, strokeCircle: 0, fillCircle: 0, arc: 0, destroyed: 0 };
  const graphics: any = {
    setDepth: () => graphics,
    setPosition: () => graphics,
    clear: () => {
      ops.clear++;
      return graphics;
    },
    fillStyle: () => graphics,
    lineStyle: () => graphics,
    fillCircle: () => {
      ops.fillCircle++;
      return graphics;
    },
    strokeCircle: () => {
      ops.strokeCircle++;
      return graphics;
    },
    beginPath: () => graphics,
    arc: () => {
      ops.arc++;
      return graphics;
    },
    closePath: () => graphics,
    fillPath: () => graphics,
    strokePath: () => graphics,
    lineBetween: () => graphics,
    destroy: () => {
      ops.destroyed++;
    },
  };
  const tweens: any[] = [];
  const scene: any = {
    add: { graphics: () => graphics },
    tweens: {
      addCounter: (config: any) => {
        tweens.push(config);
        return config;
      },
    },
  };
  return { scene, ops, tweens };
}

const KINDS: SwingFxKind[] = ['arc', 'crescent', 'impact', 'burst', 'spin'];

describe('emitSwingFx', () => {
  it('paints every swing flavour and destroys its graphics on completion', () => {
    for (const kind of KINDS) {
      const { scene, ops, tweens } = stubScene();
      emitSwingFx(scene, { x: 10, y: 20, dir: 2, kind, color: 0xa855f7 });
      expect(tweens, kind).toHaveLength(1);
      tweens[0].onUpdate({ getValue: () => 0.5 });
      tweens[0].onComplete();
      expect(ops.clear, kind).toBeGreaterThan(0);
      expect(ops.destroyed, kind).toBe(1);
    }
  });

  it('draws an extra shockwave ring for a heavy finisher', () => {
    const light = stubScene();
    const heavy = stubScene();
    emitSwingFx(light.scene, { x: 0, y: 0, dir: 0, kind: 'impact', color: 0xffffff });
    emitSwingFx(heavy.scene, { x: 0, y: 0, dir: 0, kind: 'impact', color: 0xffffff, heavy: true });
    light.tweens[0].onUpdate({ getValue: () => 0.4 });
    heavy.tweens[0].onUpdate({ getValue: () => 0.4 });
    expect(heavy.ops.strokeCircle).toBeGreaterThan(light.ops.strokeCircle);
  });

  it('accepts every facing direction without throwing', () => {
    for (const dir of [0, 1, 2, 3, 9]) {
      const { scene, tweens } = stubScene();
      expect(() => emitSwingFx(scene, { x: 0, y: 0, dir, kind: 'arc', color: 0x38bdf8 })).not.toThrow();
      expect(tweens).toHaveLength(1);
    }
  });
});
