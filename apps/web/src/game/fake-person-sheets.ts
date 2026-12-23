import { vi } from 'vitest';
import type { PersonClip, Sheet } from '../art/person-sheet';
import type * as Sheets from '../art/person-sheet';

/** For tests only: person sheets that need no 3D. `asked` lists every request, `ready` says whether drawing is done. */
export const studio = { asked: [] as string[], ready: true };

const real = await vi.importActual<typeof Sheets>('../art/person-sheet');
export const { CLIP_SHEETS, PERSON_ANCHOR, PERSON_SCALE, sheetKey } = real;
export const showSheet = vi.fn();
export const leaveSheet = vi.fn();

const made = new Map<string, Sheet>();
export const requestSheet: typeof Sheets.requestSheet = (look, clip: PersonClip, prop, { res = 3 } = {}) => {
  const key = sheetKey(look, clip, prop, res);
  studio.asked.push(key);
  const sheet = made.get(key) ?? ({ key, clip, res, tips: [[], [], [], []] } as unknown as Sheet);
  made.set(key, sheet);
  sheet.ready = studio.ready;
  return sheet;
};
