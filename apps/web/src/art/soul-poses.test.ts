import { SOUL_ACTS, SOUL_BLOWS } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { CLIP_SHEETS } from './person-sheet';
import type { SoulPose } from './soul-kit';
import { SOUL_CLIP_SECONDS, soulPose, type SoulClip } from './soul-poses';

const numbers = (v: unknown): number[] =>
  typeof v === 'number' ? [v] : Object.values(v as object).flatMap(numbers);
const apart = (a: SoulPose, b: SoulPose) => {
  const [x, y] = [numbers(a), numbers(b)];
  return Math.max(...x.map((n, i) => Math.abs(n - y[i]!)));
};
const clips = Object.keys(SOUL_CLIP_SECONDS) as SoulClip[];

describe('how a soul moves', () => {
  it.each(clips)('%s never leaves out a number, nor sinks into the ground', (clip) => {
    for (const dir of [0, 1, 2, 3])
      for (let t = 0; t <= SOUL_CLIP_SECONDS[clip]; t += 0.02) {
        const pose = soulPose(clip, t, dir);
        expect(numbers(pose).every(Number.isFinite)).toBe(true);
        if (clip.includes('ser')) expect(pose.up).toBeGreaterThan(0);
      }
  });
  it.each(clips.filter((clip) => clip.startsWith('g')))('%s goes round without a jump', (clip) => {
    expect(apart(soulPose(clip, 0), soulPose(clip, SOUL_CLIP_SECONDS[clip] - 1e-6))).toBeLessThan(0.001);
  });
  it.each(SOUL_ACTS)('%s begins and ends at rest, and is drawn at the moment it strikes', (act) => {
    const { seconds, hits } = SOUL_BLOWS[act];
    // Whoever has turned right round is where they were, and a ball never stands still.
    const end = soulPose(act, seconds);
    const whole = 2 * Math.PI;
    const wound = { ...end, turn: end.turn - whole * Math.round(end.turn / whole) };
    if (act !== 'bao7' && act !== 'ser2') expect(apart(soulPose(act, 0), wound)).toBeLessThan(0.05);
    const { at, count } = CLIP_SHEETS[act];
    expect(at).toHaveLength(count);
    expect([...at!].sort((a, b) => a - b)).toEqual(at);
    expect(at).toContain(hits[0]! / seconds);
    expect(at!.at(-1)).toBeCloseTo(1);
  });
  it.each(['ser1', 'ser2', 'ser3', 'dre1', 'dre2'] as const)(
    '%s goes down the picture towards the viewer, and up it away from them',
    (act) => {
      const at = SOUL_BLOWS[act].hits[0]!;
      const [towards, aside, away] = [0, 2, 3].map((dir) => soulPose(act, at, dir));
      expect(towards!.lean).toBeGreaterThan(aside!.lean);
      expect(away!.lean).toBeLessThan(aside!.lean);
    },
  );
  it('has a picture for every blow of a flurry', () => {
    for (const act of ['dre4', 'dre5', 'ser5', 'bao5'] as const)
      for (const hit of SOUL_BLOWS[act].hits)
        expect(CLIP_SHEETS[act].at, `${act} ${hit}`).toContain(hit / SOUL_BLOWS[act].seconds);
  });
});
