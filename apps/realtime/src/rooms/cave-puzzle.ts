import {
  BEAM_FIELDS,
  beamPath,
  CHANT_SPOTS,
  FLAME_MS,
  FLAME_SPOTS,
  STEP_REACH,
  STEP_SPOTS,
  LAMP_SPOTS,
  PUZZLES,
  type CaveEffect,
  type CavePuzzleView,
  type CaveThing,
  type PuzzleKind,
} from '@cozy/game-data';

export interface PuzzleHost {
  readonly region: number;
  /** Everybody who can run, and by what name the browser knows them. */
  here?(): readonly { sid: string; x: number; y: number }[];
  rng(): number;
  effect(effect: CaveEffect): void;
  /** A wrong move stings, but never kills. */
  sting(): void;
}

const KINDS: readonly PuzzleKind[] = ['chant', 'lamps', 'beam', 'steps', 'flame'];
/** A piece answers only once to a blow that lands more than once. */
const REST_MS = 420;
/** So long a plate waits, near the way in and further down, and how often one has to be there in time. */
const STEP = { waits: 3000, waitsDeep: 2500, first: 2200, between: 350, times: 5 } as const;
const SHOW = { first: 900, on: 520, each: 760 } as const;

/** One of the old builders' riddles. It knows nothing of the room but its own pieces. */
export class CavePuzzle {
  readonly kind: PuzzleKind;
  readonly pieces: CaveThing[];
  solved = false;
  private readonly rests = new Map<string, number>();
  /** The song of the stones, how far it has been sung back, and since when they show it. */
  private readonly song: number[] = [];
  private sung = 0;
  private showsFrom = 0;
  private readonly field: (typeof BEAM_FIELDS)[number];
  /** Plates: how often somebody was in time, which shine now and until when, and when the next do. */
  private stood = 0;
  private until = 0;
  private nextAt = 0;
  private torch: { sid: string; until: number } | null = null;
  private readonly burnsUntil = new Map<string, number>();

  constructor(
    private readonly host: PuzzleHost,
    now: number,
    kind?: PuzzleKind,
  ) {
    const roll = (n: number) => Math.floor(host.rng() * n);
    this.kind = kind ?? KINDS[roll(KINDS.length)]!;
    this.field = BEAM_FIELDS[roll(BEAM_FIELDS.length)]!;
    const piece = (what: CaveThing['kind'], at: { x: number; y: number }, i: number): CaveThing => ({
      id: `piece-${i}`,
      kind: what,
      x: at.x,
      y: at.y,
      hp: 1,
      sign: i,
    });
    if (this.kind === 'chant') {
      this.pieces = CHANT_SPOTS.map((at, i) => piece('rune', at, i));
      while (this.song.length < (host.region >= 4 ? 5 : 4)) {
        const next = roll(CHANT_SPOTS.length);
        if (next !== this.song.at(-1)) this.song.push(next);
      }
      this.showsFrom = now + 1500;
    } else if (this.kind === 'lamps') {
      this.pieces = LAMP_SPOTS.map((at, i) => ({ ...piece('lamp', at, i), lit: true }));
      // Turned about from the answer, so there always is one.
      const turns = new Set<number>();
      while (turns.size < (host.region >= 4 ? 3 : 2)) turns.add(roll(this.pieces.length));
      for (const i of turns) this.turn(i);
    } else if (this.kind === 'steps') {
      this.pieces = STEP_SPOTS.map((at, i) => piece('plate', at, i));
      this.nextAt = now + STEP.first;
    } else if (this.kind === 'flame') {
      this.pieces = FLAME_SPOTS.map((at, i) => ({ ...piece('bowl', at, i), lit: i === 0 }));
    } else {
      this.pieces = this.field.mirrors.map((at, i) => ({
        ...piece('prism', at, i),
        leans: host.rng() < 0.5,
      }));
      for (let i = 0; this.light().arrives && i < 8; i++)
        this.pieces[i % this.pieces.length]!.leans = !this.pieces[i % this.pieces.length]!.leans;
    }
  }

  private turn(i: number) {
    const n = this.pieces.length;
    for (const j of [i, (i + 1) % n, (i + n - 1) % n]) this.pieces[j]!.lit = !this.pieces[j]!.lit;
  }
  private light() {
    return beamPath(
      this.field.lamp,
      this.field.goal,
      this.pieces.map((p) => ({ x: p.x, y: p.y, leans: Boolean(p.leans) })),
    );
  }
  private showing(now: number): boolean {
    return this.showsFrom > 0 && now < this.showsFrom + this.song.length * SHOW.each;
  }

  hold(ms: number) {
    if (this.showsFrom) this.showsFrom += ms;
    this.until += ms;
    this.nextAt += ms;
    if (this.torch) this.torch.until += ms;
    for (const [id, until] of this.burnsUntil) this.burnsUntil.set(id, until + ms);
  }

  /** A blow, or a hand laid on. True when that was the last of it. */
  touch(piece: CaveThing, now: number, sid = ''): boolean {
    if (this.kind === 'steps' || this.solved || now < (this.rests.get(piece.id) ?? 0)) return false;
    this.rests.set(piece.id, now + REST_MS);
    const { host } = this;
    const i = piece.sign ?? 0;
    const chime = (color: number, amount = i) =>
      host.effect({ kind: 'chime', x: piece.x, y: piece.y, color, count: amount });
    if (this.kind === 'chant') {
      if (this.showing(now)) return false;
      if (this.song[this.sung] === i) {
        this.sung++;
        chime(0x818cf8);
        this.solved = this.sung === this.song.length;
      } else {
        this.sung = 0;
        chime(0xf87171, -1);
        host.sting();
        this.showsFrom = now + SHOW.first;
      }
    } else if (this.kind === 'lamps') {
      this.turn(i);
      chime(0xfbbf24);
      this.solved = this.pieces.every((p) => p.lit);
    } else if (this.kind === 'flame') {
      if (piece.lit) {
        // From any bowl that burns.
        this.torch = { sid, until: now + FLAME_MS.hand };
        chime(0xf97316, 0);
      } else if (this.torch?.sid === sid) {
        piece.lit = true;
        this.burnsUntil.set(piece.id, now + FLAME_MS.bowl);
        this.torch = null;
        chime(0xfbbf24);
      }
      this.solved = this.pieces.every((p) => p.lit);
    } else {
      piece.leans = !piece.leans;
      chime(0x7dd3fc);
      this.solved = this.light().arrives;
    }
    if (this.solved) for (const p of this.pieces) p.lit = true;
    return this.solved;
  }

  /** Which plates shine is chosen anew; with two about, two at once. */
  private shine(now: number) {
    const many = Math.min(2, this.host.here?.().length || 1);
    const dark = this.pieces.filter((p) => !p.lit);
    for (const p of this.pieces) p.lit = false;
    for (let i = 0; i < many; i++) dark.splice(Math.floor(this.host.rng() * dark.length), 1)[0]!.lit = true;
    this.until = now + (this.host.region >= 4 ? STEP.waitsDeep : STEP.waits);
  }
  private steps(now: number): boolean {
    const lit = this.pieces.filter((p) => p.lit);
    if (!lit.length || !this.until) {
      if (now < this.nextAt) return false;
      this.shine(now);
      return true;
    }
    const on = (p: CaveThing) =>
      this.host.here?.().some((h) => Math.hypot(h.x - p.x, (h.y - p.y) * 1.3) <= STEP_REACH) ?? false;
    const all = lit.every(on);
    if (!all && now < this.until) return false;
    for (const p of lit)
      this.host.effect({
        kind: 'chime',
        x: p.x,
        y: p.y,
        color: all ? 0x5eead4 : 0xf87171,
        count: all ? this.stood : -1,
      });
    // Too late only costs the last one.
    this.stood = all ? this.stood + 1 : Math.max(0, this.stood - 1);
    this.solved = this.stood >= STEP.times;
    this.until = 0;
    this.nextAt = now + STEP.between;
    // It goes out, but the next will not be the same.
    if (this.solved) for (const p of this.pieces) p.lit = true;
    return true;
  }
  private fires(now: number): boolean {
    let any = false;
    if (
      this.torch &&
      (now >= this.torch.until || !this.host.here?.().some((h) => h.sid === this.torch!.sid))
    ) {
      this.torch = null;
      any = true;
    }
    for (const p of this.pieces) {
      const until = this.burnsUntil.get(p.id);
      if (!until || now < until) continue;
      this.burnsUntil.delete(p.id);
      p.lit = false;
      any = true;
      this.host.effect({ kind: 'chime', x: p.x, y: p.y, color: 0xf87171, count: -1 });
    }
    return any;
  }

  /** True, once, when standing or running and no touch was the last of it. */
  get justSolved(): boolean {
    if (!this.solved || this.told) return false;
    this.told = true;
    return true;
  }
  private told = false;

  /** What the riddle does by itself. True when something changed to look at. */
  update(now: number): boolean {
    if (this.solved) return false;
    if (this.kind === 'steps') return this.steps(now);
    if (this.kind === 'flame') return this.fires(now);
    if (this.kind !== 'chant') return false;
    const step = Math.floor((now - this.showsFrom) / SHOW.each);
    const on =
      this.showsFrom > 0 && now >= this.showsFrom && (now - this.showsFrom) % SHOW.each < SHOW.on
        ? this.song[step]
        : undefined;
    let any = false;
    this.pieces.forEach((p, i) => {
      const lit = this.showing(now) ? i === on : false;
      if (lit && !p.lit) this.host.effect({ kind: 'chime', x: p.x, y: p.y, color: 0x818cf8, count: i });
      any ||= Boolean(p.lit) !== lit;
      p.lit = lit;
    });
    return any;
  }

  view(now: number): CavePuzzleView {
    const { title, hint } = PUZZLES[this.kind];
    const beam = this.kind === 'beam' ? this.light() : null;
    return {
      kind: this.kind,
      title,
      hint,
      solved: this.solved,
      ...(this.kind === 'chant' && this.showing(now) ? { showing: true } : {}),
      now:
        this.kind === 'chant'
          ? this.sung
          : this.kind === 'steps'
            ? this.stood
            : this.kind === 'lamps' || this.kind === 'flame'
              ? this.pieces.filter((p) => p.lit).length - Number(this.kind === 'flame')
              : 0,
      of:
        this.kind === 'chant'
          ? this.song.length
          : this.kind === 'steps'
            ? STEP.times
            : this.kind === 'lamps'
              ? this.pieces.length
              : this.kind === 'flame'
                ? this.pieces.length - 1
                : 0,
      ...(this.kind === 'steps' && this.until && !this.solved ? { until: this.until } : {}),
      ...(this.torch ? { torch: { ...this.torch } } : {}),
      ...(beam ? { beam: beam.path, lamp: this.field.lamp, goal: this.field.goal } : {}),
    };
  }
}
