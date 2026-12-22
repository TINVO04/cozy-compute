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

/** Minimal Phaser stand-in that records which baked sheets were played. */
function stubScene() {
  const played: { key: string; x: number; y: number; depth: number; tint?: number; gone: boolean }[] = [];
  const scene: any = {
    textures: { exists: () => true },
    anims: { exists: () => false, create: () => {}, generateFrameNumbers: () => [] },
    add: {
      sprite: (x: number, y: number, key: string) => {
        const entry: any = { key: key.replace('pixelfx:', ''), x, y, depth: 0, gone: false };
        played.push(entry);
        const sprite: any = {
          setOrigin: () => sprite,
          setFlipX: () => sprite,
          setRotation: () => sprite,
          setDepth: (d: number) => ((entry.depth = d), sprite),
          setTint: (c: number) => ((entry.tint = c), sprite),
          once: (_event: string, done: () => void) => ((entry.finish = done), sprite),
          destroy: () => (entry.gone = true),
          play: () => sprite,
        };
        return sprite;
      },
    },
  };
  return { scene, played: played as (typeof played)[number][] & { finish?: () => void }[] };
}

const swing = (over: Partial<Parameters<typeof emitSwingFx>[1]> = {}) => {
  const { scene, played } = stubScene();
  emitSwingFx(scene, { x: 100, y: 100, dir: 2, kind: 'arc', color: 0xa855f7, ...over });
  return played;
};

describe('emitSwingFx', () => {
  it('plays a sheet for every kind of hit and removes it afterwards', () => {
    const kinds: SwingFxKind[] = ['arc', 'crescent', 'impact', 'burst', 'spin'];
    expect(kinds.map((kind) => swing({ kind })[0]!.key)).toEqual([
      'slash',
      'slash',
      'smash',
      'magic',
      'spin',
    ]);
    const [slash] = swing() as any[];
    slash.finish();
    expect(slash.gone).toBe(true);
  });

  it('tints the blade with the weapon colour and lands a heavy blow with dust', () => {
    expect(swing()[0]!.tint).toBe(0xa855f7);
    expect(swing().map((p) => p.key)).toEqual(['slash']);
    expect(swing({ heavy: true }).map((p) => p.key)).toEqual(['slash', 'smash']);
  });

  it('lands in front of the attacker, and passes behind them when they face away', () => {
    const at = (dir: number) => swing({ dir, kind: 'impact' })[0]!;
    expect(at(1).x).toBeLessThan(100);
    expect(at(2).x).toBeGreaterThan(100);
    expect(at(0).y).toBeGreaterThan(100);
    expect(at(3).y).toBeLessThan(100);
    expect(swing({ dir: 3 })[0]!.depth).toBeLessThan(100);
    expect(swing({ dir: 0 })[0]!.depth).toBeGreaterThan(100);
    expect(() => swing({ dir: 9 })).not.toThrow();
  });
});
