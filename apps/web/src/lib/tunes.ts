/**
 * The music of the cave, written down as steps of a scale. Nothing here makes a sound: `music.ts` plays what `barOf` says.
 * Every region has a tune of its own; its guardian takes the same scale and drives it.
 */
export type Voice = 'pad' | 'bass' | 'lead' | 'bell' | 'drum' | 'tick' | 'clink';
export interface Note {
  voice: Voice;
  /** When it begins and how long it lasts, in steps of the bar. */
  at: number;
  long: number;
  /** In Hz; drums have none. */
  pitch: number;
  /** 0 to 1. */
  loud: number;
}
export interface Tune {
  /** Beats a minute; there are four to a bar and four steps to a beat. */
  beat: number;
  /** The lowest note, in Hz, and the steps of the scale above it in half tones. */
  root: number;
  scale: readonly number[];
  /** One step of the scale for each bar, on which bass and pad stand. */
  ground: readonly number[];
  /** Two melodies of four bars: 16 steps a bar, `.` holds or rests, 0 to 9 and a to e climb the scale. */
  lead: readonly [readonly string[], readonly string[]];
  voice: 'lead' | 'bell';
  /** Where the bass strikes, and what beats along with it once there is a fight. */
  bass: string;
  drums: { drum: string; tick: string; clink?: string };
  /** How dark it sounds, in Hz: everything above is held back. */
  dark: number;
}

const PENTA = [0, 2, 4, 7, 9] as const;
const MINOR = [0, 3, 5, 7, 10] as const;
const RAY = [0, 2, 3, 5, 7, 9, 10] as const;
const LYD = [0, 2, 4, 6, 7, 9, 11] as const;
const PHRY = [0, 1, 4, 5, 7, 8, 10] as const;
const HARM = [0, 2, 3, 5, 7, 8, 11] as const;

export type TuneId = 'camp' | `region-${number}` | `boss-${number}`;

export const TUNES: Record<string, Tune> = {
  camp: {
    beat: 76,
    root: 146.8,
    scale: PENTA,
    ground: [0, 3, 1, 3, 0, 4, 3, 0],
    lead: [
      ['5...7...8...7...', '5.......3.......', '4...5...7...5...', '3...............'],
      ['8...7.8.a.......', '8...7...5.......', '7...5.4.3...4...', '5...............'],
    ],
    voice: 'lead',
    bass: 'x.......x.......',
    drums: { drum: '................', tick: '................' },
    dark: 2600,
  },
  'region-1': {
    beat: 84,
    root: 146.8,
    scale: RAY,
    ground: [0, 0, 3, 3, 4, 4, 0, 6],
    lead: [
      ['7.....9...b.....', '9...7...........', '6.....7...9.....', '4...............'],
      ['b.....c...b.9...', '7.......9.......', '6...7...6...4...', '0...............'],
    ],
    voice: 'bell',
    bass: 'x.....x...x.....',
    drums: { drum: 'x.......x.x.....', tick: '..x...x...x...x.' },
    dark: 2200,
  },
  'region-2': {
    beat: 94,
    root: 130.8,
    scale: MINOR,
    ground: [0, 0, 3, 0, 2, 2, 3, 0],
    lead: [
      ['5.5...7...8...7.', '5.......3.......', '5.5...7...a...8.', '7...............'],
      ['a...8.7...5.....', '7...5.3.........', '2...3...5...3...', '0...............'],
    ],
    voice: 'lead',
    bass: 'x..x..x.x..x..x.',
    drums: { drum: 'x.....x.x.......', tick: 'x.x.x.x.x.x.x.x.', clink: '....x.......x...' },
    dark: 1900,
  },
  'region-3': {
    beat: 78,
    root: 164.8,
    scale: LYD,
    ground: [0, 1, 0, 1, 4, 1, 0, 0],
    lead: [
      ['7..9..b...a.....', '9.......8.......', '7..9..b...c.....', 'b...............'],
      ['e.....c...b.....', 'a...9...7.......', '8.....9...6.....', '7...............'],
    ],
    voice: 'bell',
    bass: 'x.......x...x...',
    drums: { drum: 'x.........x.....', tick: '...x..x....x..x.' },
    dark: 2800,
  },
  'region-4': {
    beat: 70,
    root: 185,
    scale: PENTA,
    ground: [4, 4, 0, 0, 3, 3, 4, 4],
    lead: [
      ['9.......a.......', 'c...............', 'a.......9...7...', '8...............'],
      ['c...a...c...e...', 'c...............', '9...8...7.......', '9...............'],
    ],
    voice: 'bell',
    bass: 'x...............',
    drums: { drum: 'x.......x.......', tick: '....x.......x..x' },
    dark: 4200,
  },
  'region-5': {
    beat: 102,
    root: 123.5,
    scale: PHRY,
    ground: [0, 0, 1, 0, 0, 0, 1, 4],
    lead: [
      ['7...8...7...4...', '5.......4.......', '7...8...a...8...', '7...............'],
      ['a.8.7...8.7.4...', '5...4...1.......', '4...5...4...1...', '0...............'],
    ],
    voice: 'lead',
    bass: 'x..x..x...x.x...',
    drums: { drum: 'x..x..x.x..x..x.', tick: '....x.......x...', clink: '......x.......x.' },
    dark: 1700,
  },
  'region-6': {
    beat: 80,
    root: 138.6,
    scale: HARM,
    ground: [0, 5, 0, 4, 0, 5, 3, 4],
    lead: [
      ['7.......b.......', 'a...9...8.......', '9.......7...6...', '4...............'],
      ['e.....d...b.....', 'c.......b.......', '8...7...6...4...', '7...............'],
    ],
    voice: 'bell',
    bass: 'x.........x.....',
    drums: { drum: 'x.....x.........', tick: '..x..x..x..x..x.' },
    dark: 2000,
  },
};
/** The guardian of a region: the same scale a step faster, the ground hammered out and a call that comes again and again. */
const CALLS: readonly (readonly [readonly string[], readonly string[]])[] = [
  [
    ['7.7.9.7.b...9...', '7.7.6.4.6.......', '7.7.9.7.c...b...', '9.b.9.7.........'],
    ['e...c...b.9.b...', 'c...b...9.7.....', '4.6.7.9.b.9.7.6.', '7...............'],
  ],
  [
    ['5..5..5.7...8...', '7..5..3.5.......', '5..5..5.8...a...', '8..7..5.7.......'],
    ['a.a.8.a.c...a...', '8.8.7.5.7.......', '3.5.7.8.7.5.3.2.', '0...............'],
  ],
  [
    ['7.b.9.b.a...7...', '8.c.a.c.b.......', '7.b.9.b.e...c...', 'b.a.9.8.7.......'],
    ['e.d.c.b.a...e...', 'd.c.b.a.9.......', '7.8.9.a.b.c.d.e.', 'b...............'],
  ],
  [
    ['9...9.a.c...a...', '9...8.7.9.......', '9...9.a.e...c...', 'a.c.a.9.8.......'],
    ['e...c.e.c.a.9...', 'c...a.c.a.9.8...', '7.8.9.a.c.a.9.8.', '9...............'],
  ],
  [
    ['7.8.7.4.7.8.a...', '8.7.4.1.4.......', '7.8.7.4.a.b.c...', 'b.a.8.7.........'],
    ['c...b.a.b...8...', 'a...8.7.8...4...', '1.4.5.7.8.7.5.4.', '0...............'],
  ],
  [
    ['7.6.7.9.b...9...', '8.7.6.4.6.......', '7.6.7.9.d...b...', 'c.b.9.8.7.......'],
    ['e.d.b.d.e...b...', 'c.b.9.b.c...8...', '4.6.7.8.9.b.d.b.', '7...............'],
  ],
];
CALLS.forEach((lead, i) => {
  const own = TUNES[`region-${i + 1}`]!;
  TUNES[`boss-${i + 1}`] = {
    ...own,
    beat: Math.round(112 + i * 4),
    root: own.root * (i % 2 ? 1 : 0.94387),
    lead,
    voice: 'lead',
    bass: i % 2 ? 'x.xxx.xxx.xxx.xx' : 'x.x.xxx.x.x.xxx.',
    drums: {
      drum: ['x...x.x.x...x.x.', 'x..x..x.x..x.xx.', 'x.x...x.x.x...xx'][i % 3]!,
      tick: 'x.xxx.xxx.xxx.xx',
      clink: '....x.......x...',
    },
    dark: own.dark * 1.35,
  };
});

export const BARS = 16;
export const STEPS = 16;
const step = (tune: Tune, n: number): number => {
  const { scale, root } = tune;
  return (
    root *
    2 ** (Math.floor(n / scale.length) + scale[((n % scale.length) + scale.length) % scale.length]! / 12)
  );
};
const hits = (pattern: string) => [...pattern].flatMap((c, i) => (c === 'x' ? [i] : []));

/**
 * All that sounds in one bar. The two melodies go A A B A over sixteen bars, and the last time round A only its second
 * half is played, so there is room to breathe. `fight` brings in the drums.
 */
export function barOf(tune: Tune, bar: number, fight: boolean): Note[] {
  const at = ((bar % BARS) + BARS) % BARS;
  const part = Math.floor(at / 4);
  const out: Note[] = [];
  const ground = tune.ground[at % tune.ground.length]!;
  // A chord of every other step above the ground.
  for (const [i, k] of [0, 2, 4].entries())
    out.push({ voice: 'pad', at: 0, long: STEPS, pitch: step(tune, ground + k), loud: i ? 0.5 : 0.7 });
  for (const s of hits(tune.bass))
    out.push({ voice: 'bass', at: s, long: 2.4, pitch: step(tune, ground) / 2, loud: s % 8 ? 0.62 : 0.9 });
  const resting = !fight && part === 3 && at % 4 < 2;
  if (!resting) {
    const line = tune.lead[part === 2 ? 1 : 0][at % 4]!;
    const sung = [...line].flatMap((c, i) => (c === '.' ? [] : [{ i, n: parseInt(c, 16) }]));
    sung.forEach(({ i, n }, k) => {
      const long = (sung[k + 1]?.i ?? STEPS) - i;
      const pitch = step(tune, n);
      out.push({ voice: tune.voice, at: i, long: Math.min(long, 10), pitch, loud: i % 4 ? 0.7 : 0.9 });
      // An answer from far away, when there is time for one.
      if (tune.voice === 'bell' && long >= 6)
        out.push({ voice: 'bell', at: i + 3, long: 4, pitch: pitch * 2, loud: 0.22 });
    });
  }
  if (!fight) return out;
  for (const voice of ['drum', 'tick', 'clink'] as const)
    for (const s of hits(tune.drums[voice] ?? ''))
      out.push({ voice, at: s, long: 1, pitch: 0, loud: s % 8 ? 0.6 : 1 });
  // A roll into the next part.
  if (at % 4 === 3)
    for (const s of [13, 14, 15])
      out.push({ voice: 'drum', at: s, long: 1, pitch: 0, loud: 0.5 + (s - 13) * 0.15 });
  return out;
}
