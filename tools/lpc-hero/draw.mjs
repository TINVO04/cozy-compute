// Turns the 3D model into crisp pixel art: one decision per sprite pixel, never a blurry downscale.
import { CONE, camera, coneHat, headModel, longHair, tousledHair, trace } from './model.mjs';

export const CELL = 64;
/** Skull centre inside the 64px cell per direction, measured on the LPC human head. */
const CENTRE = [
  [32, 25.4],
  [32.5, 25.4],
  [31.5, 25.4],
  [32, 25.4],
];
const SAMPLES = 5;
/** Grey levels the ramp dye understands (0 = ink outline, 255 = brightest highlight). */
const TONES = [70, 105, 140, 172, 204, 230, 255];
const INK = 0;
const CREASE = 44;

/**
 * Renders one model from one side into a map of grey tones (-1 = empty) plus depth. `solid` hides
 * whatever lies behind it: hair on the far side of the skull must not show through the face.
 */
export function renderTones(model, dir, { solid, ...options } = {}) {
  const cam = camera(dir);
  const [cx, cy] = CENTRE[dir];
  const tone = new Float32Array(CELL * CELL).fill(-1);
  const depth = new Float32Array(CELL * CELL).fill(-1e9);
  const covered = new Uint8Array(CELL * CELL);
  for (let y = 4; y < 54; y++)
    for (let x = 12; x < 52; x++) {
      let hits = 0;
      let sum = 0;
      let near = 0;
      for (let j = 0; j < SAMPLES; j++)
        for (let i = 0; i < SAMPLES; i++) {
          const sx = x + (i + 0.5) / SAMPLES - cx;
          const sy = y + (j + 0.5) / SAMPLES - cy;
          const r = trace(model, cam, sx, sy, options);
          const wall = solid && trace(solid, cam, sx, sy);
          if (wall) covered[y * CELL + x] = 1;
          if (!r || (wall && wall.depth > r.depth)) continue;
          hits++;
          sum += r.tone;
          near += r.depth;
        }
      if (hits * 2 < SAMPLES * SAMPLES) continue;
      tone[y * CELL + x] = sum / hits;
      depth[y * CELL + x] = near / hits;
    }
  return { tone, depth, covered };
}

/** Quantises tones to the ramp, inks the silhouette and creases where one lock overlaps another. */
export function toPixels({ tone, depth, covered }, { crease = 1.5 } = {}) {
  const out = new Int16Array(CELL * CELL).fill(-1);
  for (let y = 1; y < CELL - 1; y++)
    for (let x = 1; x < CELL - 1; x++) {
      const i = y * CELL + x;
      if (tone[i] < 0) continue;
      const around = [i - 1, i + 1, i - CELL, i + CELL];
      const open = around.filter((n) => tone[n] < 0);
      if (open.some((n) => !covered[n])) out[i] = INK;
      else if (open.length) out[i] = CREASE;
      else if (around.some((n) => depth[n] - depth[i] > crease)) out[i] = CREASE;
      else out[i] = TONES[Math.min(TONES.length - 1, Math.floor(tone[i] * TONES.length))];
    }
  return out;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Feature palettes. These pixels are coloured, so the skin dye leaves them alone. */
const FACES = {
  male: {
    L: '#33202c',
    D: '#173a5c',
    I: '#2f86c8',
    i: '#8fdcff',
    H: '#ffffff',
    W: '#eef4fb',
    B: '#4a2f35',
    M: '#a34a48',
    R: '#f0a08e',
  },
  female: {
    L: '#3a1c33',
    D: '#4a226b',
    I: '#9850d8',
    i: '#e6b0ff',
    H: '#ffffff',
    W: '#f7f1fb',
    B: '#6b4148',
    M: '#c4485c',
    R: '#ff9aa2',
  },
};
// Rows from the brow down; x is the cell column of the first character.
const FRONT = {
  male: [
    [25, 25, '.BBB......BBB.'],
    [25, 27, '.LLLL....LLLL.'],
    [25, 28, '.WHDD....HDDW.'],
    [25, 29, '.WDDI....DDIW.'],
    [25, 30, '.WIiI....IiIW.'],
    [25, 32, 'RR..........RR'],
    [25, 33, '......MM......'],
  ],
  female: [
    [25, 25, '..BB......BB..'],
    [25, 27, 'LLLLL....LLLLL'],
    [25, 28, 'LWHDD....HDDWL'],
    [25, 29, '.WDDI....DDIW.'],
    [25, 30, '.WIii....iiIW.'],
    [25, 31, '..II......II..'],
    [25, 32, 'RR..........RR'],
    [25, 33, '......MM......'],
  ],
};
// Facing left; the right-facing head is this picture mirrored.
const SIDE = {
  male: [
    [24, 25, '.BBB'],
    [24, 27, '.LLLL'],
    [24, 28, '.DHW'],
    [24, 29, '.DDW'],
    [24, 30, '.IiW'],
    [24, 32, '...RR'],
    [24, 33, '.MM'],
  ],
  female: [
    [24, 25, '.BB'],
    [24, 27, '.LLLLL'],
    [24, 28, '.DHWL'],
    [24, 29, '.DDW'],
    [24, 30, '.IiW'],
    [24, 31, '..I'],
    [24, 32, '...RR'],
    [24, 33, '.MM'],
  ],
};

/** An RGBA cell from grey pixels, plus the painted face when `gender` is given. */
export function toCell(pixels, gender, dir) {
  const cell = new Uint8ClampedArray(CELL * CELL * 4);
  const set = (x, y, [r, g, b]) => cell.set([r, g, b, 255], (y * CELL + x) * 4);
  for (let i = 0; i < pixels.length; i++)
    if (pixels[i] >= 0) set(i % CELL, Math.floor(i / CELL), [pixels[i], pixels[i], pixels[i]]);
  const rows = !gender || dir === 3 ? [] : dir === 0 ? FRONT[gender] : SIDE[gender];
  for (const [x0, y, text] of rows)
    [...text].forEach((key, k) => {
      if (key === '.') return;
      const x = dir === 2 ? CELL - 1 - (x0 + k) : x0 + k;
      if (pixels[y * CELL + x] > 0) set(x, y, hex(FACES[gender][key]));
    });
  return cell;
}

/** Palm-leaf ramp, darkest first, and the paint on top of it. */
const STRAW = ['#a8762c', '#c6933f', '#dcae58', '#ecc877', '#f6dd9a', '#fcebbc', '#fff8dc'];
const PAINT = {
  ink: '#6b4518',
  hoop: '#b98434',
  river: '#2492c4',
  foam: '#9fe4f2',
  petal: '#ec5f94',
  petalLight: '#ffb3cf',
  leaf: '#4f9a58',
  strap: '#e76d9d',
};
/** The lotus on the front, one character per sprite pixel around its centre. */
const LOTUS = ['..p..', '.pPp.', 'pPpPp', '.lll.'];
/** Silk chin strap, as pixels: from under the rim to the chin. */
const STRAP = {
  front: [
    [23, 26],
    [23, 27],
    [23, 28],
    [23, 29],
    [23, 30],
    [24, 31],
    [24, 32],
    [25, 33],
    [26, 34],
    [27, 35],
  ],
  side: [
    [35, 26],
    [35, 27],
    [34, 28],
    [34, 29],
    [33, 30],
    [33, 31],
    [32, 32],
    [31, 33],
    [30, 34],
    [29, 35],
  ],
};

/** The conical hat with its woven hoops, river ribbon and lotus painted round the cone. */
export function paintConeHat(dir) {
  const model = coneHat();
  const cam = camera(dir);
  const [cx, cy] = CENTRE[dir];
  const { tone } = renderTones(model, dir);
  const cell = new Uint8ClampedArray(CELL * CELL * 4);
  const set = (x, y, color) => cell.set([...hex(color), 255], (y * CELL + x) * 4);
  for (let y = 1; y < CELL - 1; y++)
    for (let x = 1; x < CELL - 1; x++) {
      const i = y * CELL + x;
      if (tone[i] < 0) continue;
      if ([i - 1, i + 1, i - CELL, i + CELL].some((n) => tone[n] < 0)) {
        set(x, y, PAINT.ink);
        continue;
      }
      const level = Math.min(STRAW.length - 1, Math.floor(Math.min(1, tone[i] * 0.92) * STRAW.length));
      let color = STRAW[level];
      const hit = trace(model, cam, x + 0.5 - cx, y + 0.5 - cy);
      if (hit) {
        const [px, py, pz] = hit.point;
        const down = (py - CONE.apex) / (CONE.rim - CONE.apex);
        const around = Math.atan2(px, pz);
        const wave = down + Math.sin(around * 7) * 0.035;
        if ([0.26, 0.46].some((hoop) => Math.abs(down - hoop) < 0.035)) color = PAINT.hoop;
        if (wave > 0.76 && wave < 0.85) color = PAINT.river;
        else if (wave >= 0.85 && wave < 0.91 && Math.sin(around * 14) > 0) color = PAINT.foam;
      }
      set(x, y, color);
    }
  if (dir === 0)
    LOTUS.forEach((row, dy) =>
      [...row].forEach((key, dx) => {
        const color = { p: PAINT.petal, P: PAINT.petalLight, l: PAINT.leaf }[key];
        if (color) set(30 + dx - 1, 14 + dy, color);
      }),
    );
  if (dir !== 3)
    for (const [x, y] of dir === 0 ? STRAP.front : STRAP.side)
      for (const at of dir === 0 ? [x, CELL - 1 - x] : [dir === 2 ? CELL - 1 - x : x])
        if (!cell[(y * CELL + at) * 4 + 3]) set(at, y, PAINT.strap);
  return cell;
}

/** Everything above the rim: hair there is under the hat, so `lpc-avatar.ts` trims it away. */
function hatMask(hat) {
  const widths = Array.from({ length: CELL }, (_, y) => {
    let n = 0;
    for (let x = 0; x < CELL; x++) if (hat[(y * CELL + x) * 4 + 3]) n++;
    return n;
  });
  const rim = widths.lastIndexOf(Math.max(...widths));
  const cell = new Uint8ClampedArray(CELL * CELL * 4);
  cell.fill(255, 0, rim * CELL * 4);
  return cell;
}

/** Every drawn part: name → four RGBA cells in S, W, E, N order. */
export function drawParts() {
  const dirs = [0, 1, 2, 3];
  const head = (gender, jaw) => {
    const model = headModel({ jaw });
    return dirs.map((d) => toCell(toPixels(renderTones(model, d), { crease: 9 }), gender, d));
  };
  const skull = headModel({ jaw: 7 });
  const hair = (model, d, solid = skull) => toCell(toPixels(renderTones(model, d, { strands: true, solid })));
  const tousled = tousledHair();
  const long = longHair();
  const whole = (x, y, z) => Math.min(long.front(x, y, z), long.back(x, y, z));
  const nonLa = dirs.map(paintConeHat);
  const blank = () => new Uint8ClampedArray(CELL * CELL * 4);
  return {
    'head/male': head('male', 7.4),
    'head/female': head('female', 6.6),
    'hair/tousled/fg': dirs.map((d) => hair(tousled.front, d)),
    // Loose hair falls behind the shoulders from the front, and over the back from anywhere else.
    'hair/long/fg': dirs.map((d) => hair(d === 0 ? long.front : whole, d)),
    'hat/non_la': nonLa,
    'hat/non_la/mask': nonLa.map(hatMask),
    'hair/long/bg': dirs.map((d) => (d === 0 ? hair(long.back, d, null) : blank())),
  };
}
