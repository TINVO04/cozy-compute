import { describe, expect, it } from 'vitest';
import { barOf, BARS, STEPS, TUNES } from './tunes';

const all = Object.entries(TUNES);
describe('the music of the cave', () => {
  it('has a tune for the camp, for every region and for every guardian', () => {
    expect(all.map(([id]) => id).sort()).toEqual(
      ['camp', ...[1, 2, 3, 4, 5, 6].flatMap((r) => [`region-${r}`, `boss-${r}`])].sort(),
    );
  });
  it('is written in whole bars', () => {
    for (const [id, tune] of all) {
      for (const bars of tune.lead) {
        expect(bars, id).toHaveLength(4);
        for (const bar of bars) expect(bar, id).toMatch(/^[0-9a-e.]{16}$/);
      }
      for (const beat of [tune.bass, ...Object.values(tune.drums)]) expect(beat, id).toHaveLength(STEPS);
    }
  });
  it('keeps every note where one can hear it, in its own scale and inside its bar', () => {
    for (const [id, tune] of all)
      for (let bar = 0; bar < BARS; bar++)
        for (const note of barOf(tune, bar, true)) {
          expect(note.at, id).toBeLessThan(STEPS);
          expect(note.loud, id).toBeLessThanOrEqual(1);
          if (!note.pitch) continue;
          expect(note.pitch, id).toBeGreaterThan(50);
          expect(note.pitch, id).toBeLessThan(3600);
          const half = ((Math.round(12 * Math.log2(note.pitch / tune.root)) % 12) + 12) % 12;
          expect(tune.scale, id).toContain(half);
        }
  });
  it('drums only while there is a fight, and leaves a breath when there is none', () => {
    const tune = TUNES['region-2']!;
    const voices = (fight: boolean) => new Set(barOf(tune, 0, fight).map((n) => n.voice));
    expect(voices(true)).toContain('drum');
    expect(voices(false)).not.toContain('drum');
    expect(barOf(tune, 12, false).some((n) => n.voice === tune.voice)).toBe(false);
    expect(barOf(tune, 12, true).some((n) => n.voice === tune.voice)).toBe(true);
  });
});
