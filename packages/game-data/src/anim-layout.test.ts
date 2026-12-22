import { describe, expect, it } from 'vitest';
import {
  ANIM_LAYOUT,
  LPC_ANIM_NAMES,
  LPC_DIRECTIONS,
  LPC_DIRECTION_CODES,
  LPC_FISHING_ROD_ANIM,
  LPC_FRAME_SIZE,
  LPC_TOOL_ANIM_LAYOUT,
  lpcAnimRow,
  lpcDirectionIndex,
  type LpcAnimName,
} from './anim-layout.js';

/** Frame counts shipped by the pinned upstream pack, verified against the PNG dimensions. */
const EXPECTED_FRAMES: Record<LpcAnimName, number> = {
  spellcast: 7,
  thrust: 8,
  walk: 9,
  slash: 6,
  shoot: 13,
  hurt: 6,
  climb: 6,
  idle: 2,
  jump: 5,
  sit: 3,
  emote: 3,
  run: 8,
  combat_idle: 2,
  backslash: 13,
  halfslash: 6,
  // Custom wheelchair sheet: two frames (seat + spun wheel) reused for every direction.
  wheelchair: 2,
  // Task 54 — oversized weapon animations (128px / 192px cells), transcribed from
  // `sources/custom-animations.js` and verified against the on-disk PNG dimensions.
  walk_128: 13,
  slash_128: 6,
  backslash_128: 13,
  halfslash_128: 6,
  thrust_128: 8,
  slash_oversize: 6,
  slash_reverse_oversize: 6,
  thrust_oversize: 8,
};

/** Cell size on the sheet for every animation; standard universal sheets keep the 64px grid. */
const EXPECTED_CELLS: Partial<Record<LpcAnimName, number>> = {
  walk_128: 128,
  slash_128: 128,
  backslash_128: 128,
  halfslash_128: 128,
  thrust_128: 128,
  slash_oversize: 192,
  slash_reverse_oversize: 192,
  thrust_oversize: 192,
};

describe('ANIM_LAYOUT', () => {
  it('lists every universal animation with the upstream frame count', () => {
    expect(LPC_ANIM_NAMES).toHaveLength(24);
    for (const name of LPC_ANIM_NAMES) {
      expect(ANIM_LAYOUT[name].frameCount, name).toBe(EXPECTED_FRAMES[name]);
    }
  });

  it('ships 64px cells on standard sheets (oversized weapon sheets declare their own) and only valid play orders', () => {
    for (const name of LPC_ANIM_NAMES) {
      const spec = ANIM_LAYOUT[name];
      expect(spec.frameSize, name).toBe(EXPECTED_CELLS[name] ?? LPC_FRAME_SIZE);
      expect(spec.frameCount, name).toBeLessThanOrEqual(13); // universal sheet is 13 columns wide
      expect(spec.order.length, name).toBeGreaterThan(0);
      for (const column of spec.order) {
        expect(column, name).toBeGreaterThanOrEqual(0);
        expect(column, name).toBeLessThan(spec.frameCount);
      }
      expect(spec.frameRate, name).toBeGreaterThan(0);
      expect([-1, 0], name).toContain(spec.repeat);
    }
  });

  it('uses 4 direction rows except for the single-row hurt/climb sheets', () => {
    for (const name of LPC_ANIM_NAMES) {
      const expected = name === 'hurt' || name === 'climb' ? 1 : 4;
      expect(ANIM_LAYOUT[name].rows.length, name).toBe(expected);
    }
  });

  it('maps sheet files to the animation names written in pack item definitions', () => {
    expect(ANIM_LAYOUT.combat_idle.sheet).toBe('combat_idle');
    expect(ANIM_LAYOUT.combat_idle.defName).toBe('combat');
    expect(ANIM_LAYOUT.backslash.defName).toBe('1h_backslash');
    expect(ANIM_LAYOUT.halfslash.defName).toBe('1h_halfslash');
    expect(ANIM_LAYOUT.spellcast.defName).toBe('spellcast');
  });

  it('keeps the custom wheelchair art as a direct-file 2-frame sheet', () => {
    // The pack ships `background/<variant>.png` and `foreground/<variant>.png` with no sub-folder,
    // so an empty sheet stem is what makes the direct-file URL resolve.
    expect(ANIM_LAYOUT.wheelchair.sheet).toBe('');
    expect(ANIM_LAYOUT.wheelchair.defName).toBe('wheelchair');
    expect(ANIM_LAYOUT.wheelchair.frameCount).toBe(2);
  });

  it('walks the pack rows north → west → south → east', () => {
    expect(LPC_DIRECTIONS).toEqual(['north', 'west', 'south', 'east']);
    expect(LPC_DIRECTIONS.map(lpcDirectionIndex)).toEqual([0, 1, 2, 3]);
    expect(LPC_DIRECTIONS.map((d) => LPC_DIRECTION_CODES[d])).toEqual(['n', 'w', 's', 'e']);
    for (const [i, direction] of LPC_DIRECTIONS.entries()) {
      expect(lpcAnimRow(ANIM_LAYOUT.walk, direction)).toBe(i);
    }
  });

  it('collapses single-row animations to row 0 for every direction', () => {
    for (const name of ['hurt', 'climb'] as const) {
      for (const direction of LPC_DIRECTIONS) {
        expect(lpcAnimRow(ANIM_LAYOUT[name], direction)).toBe(0);
      }
    }
  });
});

describe('LPC_TOOL_ANIM_LAYOUT.tool_rod', () => {
  it('describes the 128px 13-frame cast animation from tools/fishing_rod', () => {
    const rod = LPC_FISHING_ROD_ANIM;
    expect(rod.itemId).toBe('tools/tool_rod');
    expect(rod.frameSize).toBe(128);
    expect(rod.frameCount).toBe(13);
    expect(rod.planes).toEqual(['bg', 'fg']);
    expect(rod.directions).toEqual(['north', 'west', 'south', 'east']);
    expect(LPC_TOOL_ANIM_LAYOUT.tool_rod).toBe(rod);
  });

  it('drives every rod frame from a valid columns of the thrust animation', () => {
    const rod = LPC_FISHING_ROD_ANIM;
    const thrust = ANIM_LAYOUT[rod.bodyAnim];
    expect(rod.bodyAnim).toBe('thrust');
    expect(rod.bodyFrames).toHaveLength(rod.frameCount);
    for (const column of rod.bodyFrames) {
      expect(column).toBeGreaterThanOrEqual(0);
      expect(column).toBeLessThan(thrust.frameCount);
    }
    // Upstream holds the cast pose then snaps back, so the remap is not the identity.
    expect(rod.bodyFrames).not.toEqual(thrust.order);
    expect(rod.bodyFrames[6]).toBe(rod.bodyFrames[7]);
  });

  it('never repeats the whole cast (Task 55): gameplay drives pose phases instead', () => {
    const rod = LPC_FISHING_ROD_ANIM;
    expect(rod.repeat).toBe(0);
    const { phases } = rod;
    // Cast sweeps frames 2..5 exactly once at 8fps (~500ms of readable wind-up + launch); the
    // pack's thrust art starts at column 2, so the old `from: 0` began with two rod-less frames.
    expect(phases.cast).toEqual({ from: 2, to: 5, frameRate: 8, repeat: 0 });
    expect(((phases.cast.to - phases.cast.from + 1) / phases.cast.frameRate) * 1000).toBe(500);
    // Hold bobs on the extended pose (columns 6..7 at 4fps) while waiting for a bite.
    expect(phases.hold).toEqual({ from: 6, to: 7, frameRate: 4, repeat: -1 });
    // Bite strains on the two heavy bends (columns 10..11) for as long as the fish fights.
    expect(phases.bite).toEqual({ from: 10, to: 11, frameRate: 6, repeat: -1 });
    // Reel plays the pull-back stroke (frames 10..12) once.
    expect(phases.reel).toEqual({ from: 10, to: 12, frameRate: rod.frameRate, repeat: 0 });
    // Every phase stays inside the 13-frame sheet and is ordered correctly.
    for (const phase of Object.values(phases)) {
      expect(phase.from).toBeGreaterThanOrEqual(0);
      expect(phase.to).toBeLessThan(rod.frameCount);
      expect(phase.from).toBeLessThanOrEqual(phase.to);
    }
  });
});
