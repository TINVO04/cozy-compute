import { vi } from 'vitest';
import type { PersonClip, Sheet } from '../art/person-sheet';
import type * as Sheets from '../art/person-sheet';

/** For tests only: person sheets that need no 3D. `asked` lists every request, `ready` says whether drawing is done. */
export const studio = { asked: [] as string[], ready: true };

const real = await vi.importActual<typeof Sheets>('../art/person-sheet');
export const { AHEAD_OF_TIME, BLOWS, CLIP_SHEETS, dotsFor, PERSON_ANCHOR, PERSON_SCALE, ROOMY, sheetKey } =
  real;
export const showSheet = vi.fn();
export const leaveSheet = vi.fn();

const made = new Map<string, Sheet>();
export const requestSheet: typeof Sheets.requestSheet = (look, clip: PersonClip, props, { res = 2 } = {}) => {
  const key = sheetKey(look, clip, props, res);
  studio.asked.push(key);
  const sheet =
    made.get(key) ??
    ({
      key,
      clip,
      res,
      cell: { x: 0, y: 0, w: 64, h: 80 },
      tips: [[], [], [], []],
      roots: [[], [], [], []],
      offTips: [],
      offRoots: [],
      ...(/^cun[123]$/.test(clip) ? { nocked: 4 } : clip === 'gcun_draw' ? { nocked: 9 } : {}),
    } as unknown as Sheet);
  made.set(key, sheet);
  sheet.ready = studio.ready;
  return sheet;
};
