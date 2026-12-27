/** Which soul moves how: every clip by its name. The poses are in `soul-seraph.ts` and its neighbours. */
import { isSoulAct, SOUL_ACTS, SOUL_BLOWS, SOUL_GUARDS, type SoulAct, type SoulGuard } from '@cozy/game-data';
import { BAO } from './soul-bao';
import { DREAM_MOVES } from './soul-dream';
import type { SoulPose } from './soul-kit';
import { SERAPH } from './soul-seraph';

export type SoulClip = SoulGuard | `${SoulGuard}_walk` | `${SoulGuard}_run` | SoulAct;
const MOVES = { gser: SERAPH, gbao: BAO, gdre: DREAM_MOVES } satisfies Record<SoulGuard, unknown>;
const BLOWS = { ...SERAPH.blows, ...BAO.blows, ...DREAM_MOVES.blows } satisfies Record<
  SoulAct,
  (t: number, dir: number) => SoulPose
>;
const gaitOf = (clip: SoulClip) => {
  const [guard, gait = 'stand'] = clip.split('_') as [SoulGuard, ('walk' | 'run')?];
  return MOVES[guard][gait];
};

export const SOUL_CLIP_SECONDS = Object.fromEntries([
  ...SOUL_GUARDS.flatMap((g) =>
    ([g, `${g}_walk`, `${g}_run`] as const).map((clip) => [clip, gaitOf(clip).seconds] as const),
  ),
  ...SOUL_ACTS.map((act) => [act, SOUL_BLOWS[act].seconds] as const),
]) as Record<SoulClip, number>;

/** What the figure looks like `t` seconds into a clip. Some blows are struck differently towards the viewer and away. */
export function soulPose(clip: SoulClip, t: number, dir = 2): SoulPose {
  const long = SOUL_CLIP_SECONDS[clip];
  return isSoulAct(clip)
    ? BLOWS[clip](Math.max(0, Math.min(long, t)), dir)
    : gaitOf(clip).pose((t / long) % 1);
}
