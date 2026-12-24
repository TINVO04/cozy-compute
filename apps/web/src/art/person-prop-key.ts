import { normalizeRodId, normalizeSwordId } from '@cozy/game-data';

/**
 * Something a person carries, in the hand or across the back, or wears on the head. Kept apart from the 3D code so
 * the game can name it without loading it. What is worn goes by its sprite, `kind:#colour`.
 */
export interface PersonProp {
  kind: 'sword' | 'rod' | 'paddle' | 'worn';
  id: string;
  held: boolean;
}

export const propKey = (props: readonly PersonProp[]): string =>
  props
    .map(({ kind, id, held }) =>
      kind === 'paddle'
        ? 'paddle'
        : kind === 'worn'
          ? `worn:${id}`
          : kind === 'rod'
            ? `${held ? 'rod' : 'slung'}:${normalizeRodId(id)}`
            : `${held ? 'hand' : 'back'}:${normalizeSwordId(id)}`,
    )
    .join('+');

/** Hat and face piece, which stay on whatever the hands are doing. */
export const wornProps = (a: { hat?: string | null; face?: string | null }): PersonProp[] =>
  [a.hat, a.face].flatMap((id) => (id ? [{ kind: 'worn' as const, id, held: false }] : []));

/** All there is to see on somebody who stands about: hat and face piece, and sword and rod across the back. */
export const carriedProps = (
  a: Parameters<typeof wornProps>[0] & { sword?: string | null; rod?: string | null },
): PersonProp[] => [
  ...(a.sword ? [{ kind: 'sword' as const, id: a.sword, held: false }] : []),
  ...(a.rod ? [{ kind: 'rod' as const, id: a.rod, held: false }] : []),
  ...wornProps(a),
];
