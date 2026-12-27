/** Riddles of the old builders, solved with the same blows that fell monsters, or with a hand laid on. */
export type PuzzleKind = 'chant' | 'lamps' | 'beam' | 'steps' | 'flame';

export interface CavePuzzleView {
  kind: PuzzleKind;
  title: string;
  hint: string;
  solved: boolean;
  /** The stones are showing the order; nothing may be touched meanwhile. */
  showing?: boolean;
  /** How far one has come, of how much. */
  now: number;
  of: number;
  /** The way of the light, bend by bend, and whether it gets there. */
  beam?: { x: number; y: number }[];
  /** Where the light comes from, and where it has to go. */
  lamp?: { x: number; y: number };
  goal?: { x: number; y: number };
  /** Until when the plates that shine wait for somebody. */
  until?: number;
  /** Who carries the fire, by session, and until when it burns. */
  torch?: { sid: string; until: number };
}
export const PUZZLES: Record<PuzzleKind, { title: string; hint: string }> = {
  chant: { title: 'Bia Đá Ngân Nga', hint: 'Nhìn thứ tự bia sáng, rồi chạm lại đúng thứ tự' },
  lamps: { title: 'Đèn Liên Hoàn', hint: 'Chạm một đèn thì hai đèn bên cạnh cũng đổi. Thắp sáng hết' },
  beam: { title: 'Gương Dẫn Sáng', hint: 'Chạm để xoay gương, đưa tia sáng tới viên ngọc' },
  steps: { title: 'Dấu Chân Cổ', hint: 'Phiến nào sáng thì chạy tới đứng lên trước khi nó tắt' },
  flame: { title: 'Rước Lửa', hint: 'Lấy lửa ở đỉnh lửa, chạy đi châm ba đỉnh nguội trước khi lửa tàn' },
};

export interface PuzzlePiece {
  x: number;
  y: number;
  /** For a mirror: whether it leans like `/`; its other side is `\`. */
  leans?: boolean;
}

/** Where the stones, lamps and mirrors stand. */
export const CHANT_SPOTS: readonly PuzzlePiece[] = [
  { x: 400, y: 340 },
  { x: 550, y: 300 },
  { x: 700, y: 340 },
  { x: 640, y: 535 },
  { x: 460, y: 535 },
];
export const LAMP_SPOTS: readonly PuzzlePiece[] = Array.from({ length: 5 }, (_, i) => {
  const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
  return { x: Math.round(540 + Math.cos(a) * 180), y: Math.round(428 + Math.sin(a) * 112) };
});
/** Plates in the floor. One shines after the other, or two at once where two came along. */
export const STEP_SPOTS: readonly PuzzlePiece[] = [
  { x: 370, y: 350 },
  { x: 560, y: 335 },
  { x: 740, y: 360 },
  { x: 740, y: 535 },
  { x: 550, y: 595 },
  { x: 350, y: 525 },
  { x: 550, y: 465 },
];
export const STEP_REACH = 46;
/** The bowl that burns, and those that do not. */
export const FLAME_SPOTS: readonly PuzzlePiece[] = [
  { x: 330, y: 428 },
  { x: 620, y: 340 },
  { x: 760, y: 470 },
  { x: 600, y: 600 },
];
/** How long fire lasts in the hand, and in a bowl that has just been lit. */
export const FLAME_MS = { hand: 3800, bowl: 19_000 } as const;
/** Mirrors stand on crossings of a grid; the light runs along its lines. */
export const BEAM_FIELDS: readonly {
  lamp: { x: number; y: number };
  goal: { x: number; y: number };
  mirrors: readonly PuzzlePiece[];
}[] = [
  {
    lamp: { x: 340, y: 300 },
    goal: { x: 760, y: 540 },
    mirrors: [
      { x: 460, y: 300 },
      { x: 460, y: 420 },
      { x: 660, y: 420 },
      { x: 660, y: 540 },
      { x: 660, y: 300 },
      { x: 460, y: 540 },
    ],
  },
  {
    lamp: { x: 340, y: 540 },
    goal: { x: 730, y: 300 },
    mirrors: [
      { x: 460, y: 540 },
      { x: 460, y: 300 },
      { x: 620, y: 300 },
      { x: 620, y: 420 },
      { x: 460, y: 420 },
      { x: 700, y: 420 },
    ],
  },
  {
    lamp: { x: 340, y: 420 },
    goal: { x: 700, y: 555 },
    mirrors: [
      { x: 500, y: 420 },
      { x: 500, y: 300 },
      { x: 700, y: 300 },
      { x: 500, y: 540 },
      { x: 620, y: 540 },
    ],
  },
];

/** The way of the light: to the right out of the lamp, round every mirror it meets. */
export function beamPath(
  lamp: { x: number; y: number },
  goal: { x: number; y: number },
  mirrors: readonly PuzzlePiece[],
): { path: { x: number; y: number }[]; arrives: boolean } {
  const path = [{ ...lamp }];
  let [x, y, dx, dy] = [lamp.x, lamp.y, 1, 0];
  for (let turn = 0; turn < 12; turn++) {
    const ahead = (p: { x: number; y: number }) => (p.x - x) * dx + (p.y - y) * dy;
    const inLine = (p: { x: number; y: number }) => (dx ? p.y === y : p.x === x) && ahead(p) > 0;
    const next = mirrors.filter(inLine).sort((a, b) => ahead(a) - ahead(b))[0];
    if (inLine(goal) && (!next || ahead(goal) < ahead(next)))
      return { path: [...path, { ...goal }], arrives: true };
    if (!next) {
      path.push({ x: dx ? (dx > 0 ? 880 : 250) : x, y: dy ? (dy > 0 ? 640 : 170) : y });
      break;
    }
    path.push({ x: next.x, y: next.y });
    [x, y] = [next.x, next.y];
    // `/` sends what comes from the left upward, `\` downward.
    [dx, dy] = next.leans ? [-dy, -dx] : [dy, dx];
  }
  return { path, arrives: false };
}
