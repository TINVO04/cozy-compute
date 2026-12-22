import { DEFAULT_APPEARANCE, type Appearance } from '@cozy/game-data';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: { Scene: class {}, BlendModes: { ADD: 1 }, Math: { Linear: () => 0 } },
}));

import { mirrorKey, mirrorRows, mirrorZoom } from './mirror';

const look = (patch: Partial<Appearance> = {}): Appearance => ({ ...DEFAULT_APPEARANCE, ...patch });

describe('wardrobe mirror', () => {
  it('always zooms by a whole number so pixels stay square', () => {
    for (const height of [60, 108, 132, 236, 472, 531])
      for (const a of [look(), look({ back: 'magic_orb:#c084fc' })])
        expect(Number.isInteger(mirrorZoom(a, height))).toBe(true);
    expect(mirrorZoom(look(), 10)).toBe(1);
  });

  it('leaves more room for effects and for a fish held overhead', () => {
    const orb = mirrorRows(look({ back: 'magic_orb:#c084fc' }));
    expect(orb).toBeGreaterThan(mirrorRows(look()));
    expect(mirrorRows(look({ heldFish: { speciesId: 'carp', sizeCm: 40 } as never }))).toBeGreaterThan(orb);
  });

  it('refreshes for every slot that changes the picture', () => {
    const base = mirrorKey(look());
    for (const patch of [
      { back: 'magic_orb' },
      { sword: 'sword_iron' },
      { rod: 'rod_basic' },
      { hat: 'cap' },
    ])
      expect(mirrorKey(look(patch)), JSON.stringify(patch)).not.toBe(base);
  });

  it('is the only character preview: no panel paints its own LPC portrait', () => {
    const dir = fileURLToPath(new URL('../screens/panels/', import.meta.url));
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
      const source = readFileSync(dir + file, 'utf8');
      expect(source, file).not.toMatch(/lpcAvatarPortrait|avatarPortrait\(/);
    }
  });
});
