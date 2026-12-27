import { normalizeRodId, normalizeSwordId, type Appearance } from '@cozy/game-data';

/**
 * Something a person carries, in the hand or across the back, or wears on the head. Kept apart from the 3D code so
 * the game can name it without loading it. What is worn goes by its sprite, `kind:#colour`.
 */
export interface PersonProp {
  kind: 'sword' | 'rod' | 'paddle' | 'worn';
  id: string;
  held: boolean;
}

/** The part of a paddle that is over the side of the boat; a sheet of it shows nobody. */
export const OUTER = '-outer';

export const propKey = (props: readonly PersonProp[]): string =>
  props
    .map(({ kind, id, held }) =>
      kind === 'paddle'
        ? `paddle${id}`
        : kind === 'worn'
          ? `worn:${id}`
          : kind === 'rod'
            ? `${held ? 'rod' : 'slung'}:${normalizeRodId(id)}`
            : `${held ? 'hand' : 'back'}:${normalizeSwordId(id)}`,
    )
    .join('+');

/** Sprites the game draws round a person by itself, as light and wings. */
export const DRAWN_BY_GAME = /^(wings_|sparkle_aura|magic_orb|snowfall)/;
/** Every accessory, which all stay on whatever the hands are doing. */
export const wornProps = (a: Pick<Appearance, 'hat' | 'face' | 'back' | 'extras'>): PersonProp[] =>
  [a.hat, a.face, a.back, ...(a.extras ?? [])].flatMap((id) =>
    id && !DRAWN_BY_GAME.test(id) ? [{ kind: 'worn' as const, id, held: false }] : [],
  );
/** The aura somebody wears, by its kind. */
export const auraOf = (a: Pick<Appearance, 'extras'>): string | null =>
  a.extras?.find((id) => /^(sparkle_aura|magic_orb|snowfall)/.test(id))?.split(':')[0] ?? null;

/** All there is to see on somebody who stands about: accessories, and weapon and rod across the back. */
export const carriedProps = (
  a: Parameters<typeof wornProps>[0] & Pick<Appearance, 'sword' | 'rod'>,
): PersonProp[] => [
  // Seen in 3D, wings and auras are things like all others.
  ...[a.back, ...(a.extras ?? [])].flatMap((id) =>
    id && DRAWN_BY_GAME.test(id) ? [{ kind: 'worn' as const, id, held: false }] : [],
  ),
  ...(a.sword ? [{ kind: 'sword' as const, id: a.sword, held: false }] : []),
  ...(a.rod ? [{ kind: 'rod' as const, id: a.rod, held: false }] : []),
  ...wornProps(a),
];
