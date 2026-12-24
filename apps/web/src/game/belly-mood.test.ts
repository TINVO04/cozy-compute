import { describe, expect, it } from 'vitest';
import { moodFace } from './belly-mood';

describe('the face over the head', () => {
  it('gets worse towards the bang and better after it', () => {
    expect([0, 2500, 5900, 60_000].map((t) => moodFace('urgent', t))).toEqual(['😣', '😖', '🥵', '🥵']);
    expect([0, 9000, 19_000].map((t) => moodFace('stinky', t))).toEqual(['😵', '😭', '😅']);
  });
  it('keeps taking turns next to somebody who smells', () => {
    expect([0, 1700, 3300, 5000].map((t) => moodFace('grossed', t))).toEqual(['🤢', '😷', '🤢', '😷']);
  });
});
