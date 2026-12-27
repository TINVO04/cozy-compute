import type { CaveThing, CaveThingKind } from '@cozy/game-data';
import {
  barrel,
  crystal,
  glow,
  oval,
  poly,
  rect,
  rock,
  stroke,
  paintCaveDecorSprite,
  type Ctx,
} from './cave-world';

function sheet(w: number, h: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  draw(c);
  return canvas;
}

/** A keg of blasting powder: red hoops, a warning on its belly, a fuse on top. */
const keg = () =>
  sheet(64, 72, (c) => {
    oval(c, '#070b1477', 32, 63, 24, 7);
    c.save();
    c.translate(32, 62);
    c.scale(1.7, 1.7);
    barrel(c, 0, 0);
    c.restore();
    for (const y of [28, 50]) {
      rect(c, '#7f1d1d', 12, y, 40, 7);
      rect(c, '#dc2626', 14, y + 1, 36, 4);
      rect(c, '#fca5a5', 16, y + 1, 12, 1);
    }
    poly(c, '#1c1917', [
      [32, 34],
      [41, 49],
      [23, 49],
    ]);
    poly(c, '#fbbf24', [
      [32, 37],
      [38, 47],
      [26, 47],
    ]);
    rect(c, '#1c1917', 31, 40, 2, 4);
    rect(c, '#1c1917', 31, 45, 2, 1);
    stroke(c, '#d6d3d1', 32, 20, 38, 10, 3);
    stroke(c, '#a8a29e', 38, 10, 45, 8, 2);
    rect(c, '#fde047', 44, 5, 4, 4);
    rect(c, '#ffffff', 45, 6, 2, 2);
  });

/** A puffball swollen with spores, of a colour nothing else in the wood has. */
const cap = () =>
  sheet(88, 92, (c) => {
    glow(c, 44, 42, '#e879f9', 42, 0.3);
    oval(c, '#070b1477', 44, 82, 26, 7);
    rect(c, '#5b4a63', 34, 48, 20, 34);
    rect(c, '#e9d5ff', 37, 48, 14, 33);
    rect(c, '#faf5ff', 39, 50, 5, 30);
    for (const x of [30, 52]) oval(c, '#a78bba', x, 80, 7, 4);
    oval(c, '#581c87', 44, 38, 38, 25);
    oval(c, '#a21caf', 44, 36, 36, 23);
    oval(c, '#d946ef', 42, 33, 32, 19);
    oval(c, '#f0abfc', 34, 25, 15, 8);
    oval(c, '#6b2178', 44, 51, 30, 7);
    for (const [x, y, r] of [
      [22, 36, 5],
      [44, 22, 6],
      [62, 32, 6],
      [50, 40, 4],
      [33, 43, 3],
    ] as const) {
      oval(c, '#86198f', x, y + 1, r + 1, r * 0.8 + 1);
      oval(c, '#fef9c3', x, y, r, r * 0.8);
      rect(c, '#ffffff', x - 2, y - 2, 2, 2);
    }
  });

/** A pane of clear ice in a ring of rime; the second beam breaks it. */
const mirror = (cracked: boolean) =>
  sheet(92, 112, (c) => {
    glow(c, 46, 56, '#7dd3fc', 44, 0.3);
    oval(c, '#070b1477', 46, 102, 34, 8);
    crystal(c, 18, 102, 26, '#7dd3fc');
    crystal(c, 76, 102, 22, '#7dd3fc');
    poly(c, '#0c4a6e', [
      [22, 100],
      [16, 34],
      [46, 6],
      [76, 34],
      [70, 100],
    ]);
    poly(c, '#38bdf8', [
      [26, 97],
      [21, 36],
      [46, 12],
      [71, 36],
      [66, 97],
    ]);
    poly(c, '#e0f2fe', [
      [31, 92],
      [27, 39],
      [46, 20],
      [65, 39],
      [61, 92],
    ]);
    poly(c, '#ffffff', [
      [33, 74],
      [30, 46],
      [44, 28],
      [48, 28],
    ]);
    poly(c, '#bae6fd', [
      [44, 92],
      [62, 52],
      [61, 74],
      [53, 92],
    ]);
    if (cracked)
      for (const [x, y, ex, ey] of [
        [46, 20, 40, 48],
        [40, 48, 54, 60],
        [40, 48, 30, 58],
        [54, 60, 48, 90],
        [54, 60, 66, 50],
      ] as const)
        stroke(c, '#0c4a6e', x, y, ex, ey, 2);
    for (let i = 0; i < 5; i++) rock(c, 18 + i * 12, 96, 14, 10, '#64748b', i + 2);
  });

/** A tear in the world, held open by two broken stones. */
const gate = () =>
  sheet(96, 120, (c) => {
    glow(c, 48, 58, '#c084fc', 48, 0.4);
    oval(c, '#070b1477', 48, 110, 36, 8);
    rock(c, 8, 66, 20, 42, '#4c1d95', 4);
    rock(c, 68, 58, 20, 50, '#4c1d95', 9);
    for (const [rx, ry, color] of [
      [27, 50, '#2e1065'],
      [23, 45, '#6d28d9'],
      [18, 38, '#a855f7'],
      [12, 28, '#e9d5ff'],
      [6, 17, '#0f0521'],
    ] as const)
      oval(c, color, 48, 58, rx, ry);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      stroke(
        c,
        '#f5d0fe',
        48 + Math.cos(a) * 20,
        58 + Math.sin(a) * 40,
        48 + Math.cos(a + 0.5) * 15,
        58 + Math.sin(a + 0.5) * 30,
        2,
      );
    }
  });

/** A round of old paving that stands a hand higher than the floor. */
const islet = () =>
  sheet(176, 118, (c) => {
    oval(c, '#07060a99', 88, 66, 84, 50);
    oval(c, '#292524', 88, 62, 80, 48);
    oval(c, '#57534e', 88, 54, 78, 47);
    oval(c, '#78716c', 88, 52, 74, 44);
    for (let ring = 0; ring < 2; ring++) {
      const [rx, ry, n] = ring ? [36, 21, 6] : [62, 37, 11];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.3;
        oval(
          c,
          i % 3 ? '#8a8178' : '#6b645d',
          88 + Math.cos(a) * rx,
          52 + Math.sin(a) * ry,
          ring ? 15 : 14,
          ring ? 9 : 8,
        );
        oval(c, '#a8a29e', 86 + Math.cos(a) * rx, 49 + Math.sin(a) * ry, 6, 3);
      }
    }
    oval(c, '#44403c', 88, 52, 17, 10);
    oval(c, '#7dd3fc', 88, 51, 11, 6);
    oval(c, '#e0f2fe', 86, 49, 5, 2);
  });

/** An old jar, sealed with wax; something rattles in it. */
const urn = () =>
  sheet(48, 56, (c) => {
    oval(c, '#070b1477', 24, 49, 17, 5);
    oval(c, '#3f2414', 24, 34, 18, 17);
    oval(c, '#9a5a2f', 24, 33, 16, 15);
    oval(c, '#c47c45', 20, 30, 10, 11);
    oval(c, '#e2a66b', 17, 26, 4, 6);
    rect(c, '#3f2414', 15, 10, 18, 10);
    rect(c, '#b06c3b', 17, 11, 14, 8);
    rect(c, '#7f1d1d', 14, 6, 20, 6);
    rect(c, '#dc2626', 16, 7, 14, 3);
    for (let i = 0; i < 5; i++) rect(c, '#fbe3b6', 9 + i * 7, 33 + (i % 2) * 3, 4, 3);
  });

/** A flower with a drop of light in it, on leaves like hands. */
const bloom = () =>
  sheet(64, 68, (c) => {
    glow(c, 32, 28, '#fb7185', 30, 0.35);
    oval(c, '#070b1477', 32, 60, 18, 5);
    stroke(c, '#14532d', 32, 60, 32, 34, 6);
    stroke(c, '#22c55e', 31, 60, 31, 34, 3);
    for (const [x, y, ex, ey] of [
      [32, 58, 12, 46],
      [32, 58, 52, 46],
      [32, 56, 20, 58],
      [32, 56, 46, 58],
    ] as const) {
      stroke(c, '#14532d', x, y, ex, ey, 7);
      stroke(c, '#4ade80', x, y, ex, ey, 4);
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
      oval(c, '#881337', 32 + Math.cos(a) * 13, 27 + Math.sin(a) * 11, 9, 8);
      oval(c, i % 2 ? '#fb7185' : '#f43f5e', 32 + Math.cos(a) * 12, 26 + Math.sin(a) * 10, 7, 6);
    }
    oval(c, '#be123c', 32, 26, 9, 8);
    oval(c, '#fecdd3', 32, 25, 6, 5);
    oval(c, '#ffffff', 30, 23, 2, 2);
  });

/** A stone that a storm got into. */
const spark = () =>
  sheet(60, 72, (c) => {
    glow(c, 30, 36, '#facc15', 32, 0.35);
    oval(c, '#070b1477', 30, 64, 20, 6);
    rock(c, 10, 64, 40, 20, '#475569', 5);
    poly(c, '#422006', [
      [30, 4],
      [47, 30],
      [38, 58],
      [21, 58],
      [13, 28],
    ]);
    poly(c, '#ca8a04', [
      [30, 8],
      [43, 30],
      [36, 55],
      [23, 55],
      [17, 29],
    ]);
    poly(c, '#fde047', [
      [30, 8],
      [31, 32],
      [23, 55],
      [17, 29],
    ]);
    poly(c, '#ffffff', [
      [33, 18],
      [25, 33],
      [31, 33],
      [27, 47],
      [38, 29],
      [32, 29],
    ]);
  });

/** Holes in a slab; and what comes out of them. */
const spikes = (out: boolean) =>
  sheet(104, 84, (c) => {
    oval(c, '#04070daa', 52, 56, 50, 26);
    oval(c, '#3b3230', 52, 53, 48, 25);
    oval(c, '#57494a', 52, 51, 45, 22);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 4 + (i % 2); j++) {
        const [x, y] = [24 + j * 18 - (i % 2) * 9, 42 + i * 10];
        oval(c, '#120d0d', x, y, 5, 3);
        if (!out) {
          rect(c, '#b91c1c', x - 1, y - 2, 2, 3);
          continue;
        }
        poly(c, '#1e293b', [
          [x - 5, y + 1],
          [x, y - 31],
          [x + 5, y + 1],
        ]);
        poly(c, '#cbd5e1', [
          [x - 3, y],
          [x, y - 28],
          [x + 3, y],
        ]);
        poly(c, '#ffffff', [
          [x - 3, y],
          [x, y - 28],
          [x - 1, y],
        ]);
      }
  });

const SIGNS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [
    [0, -10, 9, 7],
    [9, 7, -9, 7],
    [-9, 7, 0, -10],
  ],
  [
    [-8, -8, 8, 8],
    [8, -8, -8, 8],
  ],
  [
    [0, -10, 0, 10],
    [-9, 0, 9, 0],
  ],
  [
    [-8, -9, 8, -9],
    [8, -9, -8, 9],
    [-8, 9, 8, 9],
  ],
  [
    [0, -10, 9, 0],
    [9, 0, 0, 10],
    [0, 10, -9, 0],
    [-9, 0, 0, -10],
  ],
];
/** A standing stone with a sign on it that can shine. */
const rune = (sign: number, lit: boolean) =>
  sheet(76, 100, (c) => {
    if (lit) glow(c, 38, 46, '#a5b4fc', 38, 0.6);
    oval(c, '#070b1477', 38, 90, 28, 8);
    poly(c, '#0f172a', [
      [12, 90],
      [16, 22],
      [38, 6],
      [60, 22],
      [64, 90],
    ]);
    poly(c, lit ? '#6366f1' : '#475569', [
      [16, 88],
      [20, 25],
      [38, 11],
      [56, 25],
      [60, 88],
    ]);
    poly(c, lit ? '#a5b4fc' : '#64748b', [
      [16, 88],
      [20, 25],
      [38, 11],
      [36, 26],
      [26, 32],
      [24, 88],
    ]);
    for (const [x, y, ex, ey] of SIGNS[sign % SIGNS.length]!) {
      stroke(c, '#0b1120', 40 + x * 1.2, 50 + y * 1.4, 40 + ex * 1.2, 50 + ey * 1.4, 7);
      stroke(c, lit ? '#ffffff' : '#94a3b8', 40 + x * 1.2, 50 + y * 1.4, 40 + ex * 1.2, 50 + ey * 1.4, 4);
    }
    for (let i = 0; i < 4; i++) rock(c, 10 + i * 15, 94, 16, 11, '#475569', i + 8);
  });

/** A lamp of stone, burning or not. */
/** A slab in the floor with a foot worn into it. */
const plate = (sign: number, lit: boolean) =>
  sheet(112, 78, (c) => {
    if (lit) glow(c, 56, 39, '#5eead4', 54, 0.65);
    oval(c, '#0b1120', 56, 41, 48, 31);
    oval(c, lit ? '#0f766e' : '#334155', 56, 38, 46, 29);
    oval(c, lit ? '#2dd4bf' : '#475569', 56, 36, 42, 25);
    oval(c, lit ? '#99f6e4' : '#56657a', 54, 34, 36, 20);
    // The print: a sole and five toes, turned a little differently on each.
    const lean = ((sign * 37) % 9) - 4;
    const dark = lit ? '#115e59' : '#2b3648';
    oval(c, dark, 54 + lean * 0.4, 41, 8, 8);
    oval(c, dark, 55 + lean, 31, 10, 7);
    for (let i = 0; i < 5; i++)
      oval(c, dark, 43 + lean * 1.4 + i * 6, 22 - (i === 0 ? 0 : i < 3 ? 2 : i - 3), i ? 2.3 : 3.2, 2.4);
  });
/** A bowl of iron on three feet, cold or burning. */
const bowl = (lit: boolean) =>
  sheet(84, 104, (c) => {
    if (lit) glow(c, 42, 38, '#fb923c', 44, 0.75);
    oval(c, '#070b1477', 42, 95, 28, 8);
    for (const [x, ex] of [
      [28, 20],
      [42, 42],
      [56, 64],
    ] as const) {
      stroke(c, '#0f172a', x, 62, ex, 94, 9);
      stroke(c, '#7c6f64', x, 62, ex, 93, 5);
    }
    poly(c, '#0f172a', [
      [10, 46],
      [74, 46],
      [62, 70],
      [22, 70],
    ]);
    poly(c, '#8b7a68', [
      [14, 48],
      [70, 48],
      [60, 67],
      [24, 67],
    ]);
    poly(c, '#b7a48d', [
      [14, 48],
      [30, 48],
      [32, 67],
      [24, 67],
    ]);
    oval(c, '#1c1917', 42, 47, 29, 7);
    if (lit) {
      oval(c, '#c2410c', 42, 34, 18, 20);
      oval(c, '#f97316', 42, 34, 15, 17);
      oval(c, '#fde047', 42, 38, 10, 12);
      oval(c, '#ffffff', 42, 43, 5, 5);
    } else for (const x of [30, 42, 53]) oval(c, '#44403c', x, 45, 7, 3);
  });
const lamp = (lit: boolean) =>
  sheet(72, 96, (c) => {
    if (lit) glow(c, 36, 30, '#fbbf24', 38, 0.7);
    oval(c, '#070b1477', 36, 87, 24, 7);
    rect(c, '#0f172a', 27, 44, 18, 40);
    rect(c, '#64748b', 29, 44, 14, 40);
    rect(c, '#94a3b8', 29, 44, 4, 40);
    rect(c, '#0f172a', 18, 78, 36, 10);
    rect(c, '#64748b', 20, 79, 32, 6);
    poly(c, '#0f172a', [
      [12, 32],
      [60, 32],
      [48, 50],
      [24, 50],
    ]);
    poly(c, '#7c8aa0', [
      [16, 34],
      [56, 34],
      [46, 48],
      [26, 48],
    ]);
    if (lit) {
      oval(c, '#c2410c', 36, 26, 13, 15);
      oval(c, '#f97316', 36, 25, 11, 13);
      oval(c, '#fde047', 36, 27, 7, 9);
      oval(c, '#ffffff', 36, 30, 3, 4);
    } else {
      oval(c, '#1c1917', 36, 33, 15, 5);
      oval(c, '#44403c', 34, 32, 8, 2);
    }
  });

/** A mirror on a turning stone, leaning one way or the other. */
const prism = (leans: boolean, lit: boolean) =>
  sheet(84, 92, (c) => {
    glow(c, 42, 50, lit ? '#fef08a' : '#7dd3fc', 40, lit ? 0.5 : 0.25);
    oval(c, '#070b1477', 42, 76, 32, 12);
    oval(c, '#1e293b', 42, 68, 30, 16);
    oval(c, '#64748b', 42, 64, 28, 14);
    oval(c, '#475569', 42, 64, 20, 10);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      oval(c, '#cbd5e1', 42 + Math.cos(a) * 24, 64 + Math.sin(a) * 12, 2, 2);
    }
    const [x, ex] = leans ? [18, 66] : [66, 18];
    // The pane itself runs just as the light sees it.
    for (const [w, color] of [
      [17, '#0c4a6e'],
      [12, '#38bdf8'],
      [7, '#e0f2fe'],
      [2, '#ffffff'],
    ] as const)
      stroke(c, color, x, 70, ex, 30, w);
    for (const [px, py] of [
      [x, 70],
      [ex, 30],
    ] as const) {
      oval(c, '#713f12', px, py, 7, 7);
      oval(c, '#fbbf24', px, py - 1, 5, 5);
    }
  });

/** What of a piece changes how it looks. */
export const thingLook = (t: CaveThing): string =>
  t.kind === 'mirror'
    ? String(Math.max(1, t.hp))
    : t.kind === 'rune'
      ? `${t.sign ?? 0}${t.lit ? 'l' : ''}`
      : t.kind === 'plate'
        ? `${t.sign ?? 0}${t.lit ? 'l' : ''}`
        : t.kind === 'lamp' || t.kind === 'bowl'
          ? t.lit
            ? 'l'
            : ''
          : t.kind === 'prism'
            ? `${t.leans ? 'a' : 'b'}${t.lit ? 'l' : ''}`
            : '';

/** Where each stands on its feet, as a share of the picture's height. */
export const THING_FOOT: Record<CaveThingKind, number> = {
  cart: 0.84,
  keg: 0.88,
  cap: 0.9,
  mirror: 0.92,
  gate: 0.92,
  islet: 0.45,
  urn: 0.88,
  bloom: 0.88,
  spark: 0.88,
  spikes: 0.62,
  rune: 0.9,
  lamp: 0.9,
  prism: 0.7,
  plate: 0.48,
  bowl: 0.9,
};
/** What to do with it, for whoever comes near. */
export const THING_WORDS: Record<CaveThingKind, string> = {
  cart: 'Đánh để đẩy xe',
  keg: 'Đánh cho nổ, rồi tránh xa',
  cap: 'Đánh cho nấm bung',
  mirror: 'Đứng sau để dội tia',
  gate: 'Khe nứt [E]',
  islet: '',
  urn: 'Đập vỡ xem có gì',
  bloom: 'Đánh để hoa hồi máu quanh đây',
  spark: 'Đánh cho sét nổ, thêm nội lực',
  spikes: 'Bẫy chông! Dụ quái giẫm vào',
  rune: 'Chạm vào bia [E]',
  lamp: 'Chạm vào đèn [E]',
  prism: 'Xoay gương [E]',
  plate: '',
  bowl: 'Lấy lửa, châm lửa [E]',
};

export const paintSpikesOut = () => spikes(true);

export function paintCaveThing(t: CaveThing): HTMLCanvasElement {
  switch (t.kind) {
    case 'urn':
      return urn();
    case 'bloom':
      return bloom();
    case 'spark':
      return spark();
    case 'spikes':
      return spikes(false);
    case 'rune':
      return rune(t.sign ?? 0, Boolean(t.lit));
    case 'lamp':
      return lamp(Boolean(t.lit));
    case 'plate':
      return plate(t.sign ?? 0, Boolean(t.lit));
    case 'bowl':
      return bowl(Boolean(t.lit));
    case 'prism':
      return prism(Boolean(t.leans), Boolean(t.lit));
    case 'cart':
      return paintCaveDecorSprite({ kind: 'minecart', x: 0, y: 0 })!.canvas;
    case 'keg':
      return keg();
    case 'cap':
      return cap();
    case 'mirror':
      return mirror(t.hp < 2);
    case 'gate':
      return gate();
    case 'islet':
      return islet();
  }
}
