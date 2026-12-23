import { normalizeRodId, normalizeSwordId } from '@cozy/game-data';

/**
 * Something a person carries, in the hand or across the back. Kept apart from the 3D code so the game
 * can name it without loading it.
 */
export interface PersonProp {
  kind: 'sword' | 'rod' | 'paddle';
  id: string;
  held: boolean;
}

export const propKey = (props: readonly PersonProp[]): string =>
  props
    .map(({ kind, id, held }) =>
      kind === 'paddle'
        ? 'paddle'
        : kind === 'rod'
          ? `${held ? 'rod' : 'slung'}:${normalizeRodId(id)}`
          : `${held ? 'hand' : 'back'}:${normalizeSwordId(id)}`,
    )
    .join('+');
