import { normalizeRodId, normalizeSwordId } from '@cozy/game-data';

/** What a person carries in a picture. Kept apart from the 3D code so the game can name it without loading it. */
export type PersonProp = { kind: 'sword'; id: string; held: boolean } | { kind: 'rod'; id: string };

export const propKey = (p: PersonProp | null): string => {
  if (!p) return '';
  if (p.kind === 'rod') return `rod:${normalizeRodId(p.id)}`;
  return `${p.held ? 'hand' : 'back'}:${normalizeSwordId(p.id)}`;
};
