/**
 * What the rarest weapons leave in the air: a ribbon that follows the very edge of the blade, sparks or snow off its
 * point, and the secret techniques, of which those of the other weapons are in `arm-secrets.ts`. Everything is worked out from the time since the blow began, so it looks the
 * same for everybody who watches.
 */
import { SWORD_LANDS, type SwordAct } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import { ARM_SECRETS } from './arm-secrets';
import { ensureGlow, GLOW_RADIUS, OVER_NIGHT } from './glow';

export type Element =
  | 'flame'
  | 'frost'
  | 'thunder'
  | 'quake'
  | 'moon'
  | 'jade'
  | 'star'
  | 'light'
  | 'shadow'
  | 'wind'
  | 'meteor'
  | 'serpent'
  | 'aurora';
export type Spot = { x: number; y: number };

export const SWORD_ELEMENT: Record<string, Element> = {
  sword_flame: 'flame',
  sword_frost: 'frost',
  spear_dragon: 'thunder',
  axe_quake: 'quake',
  twin_moon: 'moon',
  shield_turtle: 'jade',
  staff_star: 'star',
  bow_light: 'light',
  dagger_night: 'shadow',
  boomerang_storm: 'wind',
  flail_meteor: 'meteor',
  mace_thunder: 'thunder',
  whip_jade: 'serpent',
  wand_aurora: 'aurora',
};

interface Tones {
  far: number;
  mid: number;
  core: number;
  dark: number;
}
const TONES: Record<Element, Tones> = {
  flame: { far: 0xe8401c, mid: 0xff9a2b, core: 0xfff0b0, dark: 0x6e1510 },
  frost: { far: 0x3f9fe0, mid: 0x9be3ff, core: 0xffffff, dark: 0x1f4f8a },
  thunder: { far: 0x6366f1, mid: 0xfde047, core: 0xfffde8, dark: 0x1e1b4b },
  quake: { far: 0xc2410c, mid: 0xfb923c, core: 0xffe9c2, dark: 0x292524 },
  moon: { far: 0x7c3aed, mid: 0xc4b5fd, core: 0xffffff, dark: 0x2e1065 },
  jade: { far: 0x15803d, mid: 0xfcd34d, core: 0xfefce8, dark: 0x14532d },
  star: { far: 0x3b82f6, mid: 0x93c5fd, core: 0xffffff, dark: 0x1e1b4b },
  light: { far: 0xf59e0b, mid: 0xfde68a, core: 0xffffff, dark: 0x78350f },
  shadow: { far: 0x8f1239, mid: 0xfb3f6c, core: 0xffe4ec, dark: 0x160713 },
  wind: { far: 0x0d9488, mid: 0x99f6e4, core: 0xffffff, dark: 0x134e4a },
  meteor: { far: 0xe0451c, mid: 0xffa04a, core: 0xfff1c4, dark: 0x3b1420 },
  serpent: { far: 0x15803d, mid: 0x6ee7a0, core: 0xf2fff5, dark: 0x0d2f1f },
  aurora: { far: 0x6366f1, mid: 0x6ef0d0, core: 0xf5fbff, dark: 0x1e1b4b },
};
/** Blows that end on the ground, and how hard. */
export const LANDS: Partial<Record<SwordAct, number>> = {
  fla5: 1.1,
  fla6: 1,
  fro6: 0.8,
  thu5: 0.9,
  riu3: 0.7,
  riu4: 1.25,
  dao5: 1.15,
  xic3: 1.1,
  chu3: 1.3,
};
/** Blows with the face of a shield, and how hard. */
export const BASHES: Partial<Record<SwordAct, number>> = { khi4: 1.25 };
/** Thrusts whose point goes home, and how hard. */
const PIERCES: Partial<Record<SwordAct, number>> = {
  fro5: 0.85,
  thu1: 0.7,
  thu4: 1,
  khi2: 0.55,
  gam3: 0.45,
  xic3: 1.1,
  chu3: 1.1,
};
/** The moment a blow strikes for the last time, in ms. */
const struck = (act: SwordAct) => SWORD_LANDS[act].at(-1)!;
const SECRETS: Partial<Record<SwordAct, 'flame' | 'frost'>> = { fla7: 'flame', fro8: 'frost' };
/** Down, left, right, up. */
const AHEAD: readonly Spot[] = [
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
];

const TRAIL_MS = 200;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (t: number) => t * t * (3 - 2 * t);
/** 0 before `a`, 1 after `b`, smooth between. */
export const ramp = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
/** The same number for the same `i`, so nothing jumps between redraws. */
export const luck = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A smooth way through the pictures' points, so the ribbon is round however few pictures there are. */
function along(points: readonly Spot[], at: number): Spot {
  const i = clamp(Math.floor(at), 0, points.length - 1);
  const p = (k: number) => points[clamp(i + k, 0, points.length - 1)]!;
  const u = clamp(at - i);
  const mix = (a: number, b: number, c: number, d: number) =>
    b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  return { x: mix(p(-1).x, p(0).x, p(1).x, p(2).x), y: mix(p(-1).y, p(0).y, p(1).y, p(2).y) };
}

interface Speck extends Spot {
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  tone: number;
}

export interface BladePath {
  tips: readonly Spot[];
  roots: readonly Spot[];
  /** Length of the whole blow in ms. */
  long: number;
  /** When each point is reached, 0 to 1, and when the way back to the guard begins. */
  at: readonly number[];
  link: number;
  /** The blade in the other hand. */
  other?: { tips: readonly Spot[]; roots: readonly Spot[] };
}
interface Pass {
  t: number;
  root: Spot;
  tip: Spot;
  fast: number;
}

export class SwordFx {
  readonly air: Phaser.GameObjects.Graphics;
  readonly floor: Phaser.GameObjects.Graphics;
  /** Behind the body, for what winds round it. */
  readonly behind: Phaser.GameObjects.Graphics;
  /** After dark: the light the blade throws on everything around. */
  private readonly shine: Phaser.GameObjects.Image | null = null;
  readonly tones: Tones;
  /** One ribbon for each blade. */
  private readonly trails: Pass[][] = [[], []];
  private readonly done = new Set<string>();
  private specks: Speck[] = [];
  private last = 0;
  private drawnTo = 0;
  /** The picture shown at `drawnTo`. */
  private near = 0;
  private landed = false;
  private readonly secret: 'flame' | 'frost' | NonNullable<(typeof ARM_SECRETS)[SwordAct]> | undefined;
  private readonly end: number;
  private readonly calm = useUi.getState().reducedMotion;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly element: Element,
    private readonly act: SwordAct,
    private readonly path: BladePath,
    private start: number,
    private readonly dir: number,
    /** Where the sprite's anchor and the feet are now. */
    readonly place: () => { anchor: Spot; feet: Spot },
    /** How dark it is, from 0 to 1. */
    private readonly night = 0,
  ) {
    this.tones = TONES[element];
    this.secret = SECRETS[act] ?? ARM_SECRETS[act];
    this.end =
      typeof this.secret === 'object'
        ? Math.max(path.long, this.secret.until)
        : path.long + (this.secret ? (this.secret === 'flame' ? 2100 : 950) : 420);
    const { feet } = this.place();
    this.floor = scene.add.graphics().setDepth(-1);
    this.behind = scene.add.graphics().setDepth(feet.y - 1);
    // Seen from behind, the blade is beyond the body.
    const dark = night > 0.2;
    this.air = scene.add
      .graphics()
      .setDepth(dark ? OVER_NIGHT + 1 : feet.y + (dir === 3 && !this.secret ? -1 : 46));
    if (dark && !this.calm)
      this.shine = scene.add
        .image(feet.x, feet.y - 24, ensureGlow(scene))
        .setDepth(OVER_NIGHT)
        .setBlendMode('ADD')
        .setTint(this.tones.mid)
        .setScale((this.secret ? 300 : 120) / GLOW_RADIUS, (this.secret ? 210 : 90) / GLOW_RADIUS)
        .setAlpha(0);
  }

  /** Where the blow goes: down, left, right or up. */
  get way(): Spot {
    return AHEAD[this.dir]!;
  }

  /** Something of it stays about its master after the blow, whatever they do next. */
  get lasting(): boolean {
    return this.act === 'khi5';
  }

  /** True the first time it is asked for `what`. */
  once(what: string): boolean {
    if (this.done.has(what)) return false;
    this.done.add(what);
    return true;
  }

  /** The blow stands still for `ms`, as a bow does that is held drawn. */
  wait(ms: number): void {
    this.start += ms;
  }

  /** Draws the moment `now`; false once it is all over. */
  update(now: number): boolean {
    const t = now - this.start;
    if (t > this.end) {
      this.destroy();
      return false;
    }
    const dt = Math.min(60, now - (this.last || now)) / 1000;
    this.last = now;
    if (this.lasting) {
      // Its master walks about with it.
      const { y } = this.place().feet;
      this.behind.setDepth(y - 1);
      if (!this.shine) this.air.setDepth(y + 46);
    }
    this.air.clear();
    this.floor.clear();
    this.behind.clear();
    if (this.calm) return true;
    const { feet } = this.place();
    const lit = ramp(t, 0, 160) * (1 - ramp(t, this.end - 420, this.end));
    this.shine?.setPosition(feet.x, feet.y - 24).setAlpha(lit * 0.32 * this.night);
    this.followBlade(t);
    for (const trail of this.trails) this.drawTrail(t, trail);
    if (this.secret === 'flame') this.dragon(t / this.path.long);
    else if (this.secret === 'frost') this.thousandSwords(t / this.path.long);
    else if (this.secret) this.secret.draw(this, t);
    else {
      this.land(t);
      this.pierce(t);
      this.bash(t);
    }
    this.drawSpecks(t, dt);
    return true;
  }

  destroy(): void {
    this.air.destroy();
    this.shine?.destroy();
    this.floor.destroy();
    this.behind.destroy();
  }

  private followBlade(t: number): void {
    const { tips, roots, long, at: when, link, other } = this.path;
    if (!tips.length) return;
    const until = Math.min(t, long);
    for (; this.drawnTo < until; this.drawnTo += 6) {
      const u = this.drawnTo / long;
      while (this.near < when.length - 2 && when[this.near + 1]! <= u) this.near++;
      const [from, to] = [when[this.near]!, when[this.near + 1] ?? 1];
      const at = this.near + clamp((u - from) / Math.max(1e-3, to - from));
      this.pass(this.trails[0]!, along(tips, at), along(roots, at), u > link + 0.05);
      if (other?.tips.length)
        this.pass(this.trails[1]!, along(other.tips, at), along(other.roots, at), u > link + 0.05);
    }
    for (const trail of this.trails) while (trail.length && trail[0]!.t < t - TRAIL_MS) trail.shift();
  }

  private pass(trail: Pass[], tip: Spot, root: Spot, home: boolean): void {
    const { anchor } = this.place();
    const before = trail.at(-1);
    const world = { x: anchor.x + tip.x, y: anchor.y + tip.y };
    const speed = before ? Math.hypot(world.x - before.tip.x, world.y - before.tip.y) / 6 : 0;
    // Only a real swing leaves something behind, not the way back to the guard.
    const fast = home ? 0 : clamp((speed - 0.32) / 0.5);
    trail.push({
      t: this.drawnTo,
      root: { x: anchor.x + root.x, y: anchor.y + root.y },
      tip: world,
      fast,
    });
    if (fast > 0.35 && trail.length % 2 === 0) this.shed(world, this.drawnTo);
  }

  /** Embers climb, snow sinks. */
  private shed(at: Spot, t: number): void {
    const i = this.specks.length + t;
    const falls = this.element === 'frost' || this.element === 'quake';
    this.specks.push({
      x: at.x + (luck(i) - 0.5) * 8,
      y: at.y + (luck(i + 1) - 0.5) * 8,
      vx: (luck(i + 2) - 0.5) * 34,
      vy: falls ? 10 + luck(i + 3) * 22 : -18 - luck(i + 3) * 38,
      born: t,
      life: 320 + luck(i + 4) * 380,
      size: 1 + Math.round(luck(i + 5) * 1.4),
      tone: luck(i + 6) > 0.45 ? this.tones.mid : this.tones.core,
    });
  }

  private drawTrail(t: number, trail: readonly Pass[]): void {
    const g = this.air;
    const at = (p: { root: Spot; tip: Spot }, k: number): Spot => ({
      x: p.root.x + (p.tip.x - p.root.x) * k,
      y: p.root.y + (p.tip.y - p.root.y) * k,
    });
    for (let i = 1; i < trail.length; i++) {
      const [a, b] = [trail[i - 1]!, trail[i]!];
      const young = 1 - (t - b.t) / TRAIL_MS;
      const alpha = Math.min(a.fast, b.fast) * young;
      if (alpha < 0.03) continue;
      // The ribbon narrows towards its outer edge as it fades.
      const inner = 0.15 + (1 - young) * 0.6;
      for (const [from, tone, strength] of [
        [inner, this.tones.far, 0.42],
        [inner + (1 - inner) * 0.45, this.tones.mid, 0.6],
        [inner + (1 - inner) * 0.82, this.tones.core, 0.9],
      ] as const) {
        const [p, q, r, s] = [at(a, from), at(a, 1), at(b, 1), at(b, from)];
        g.fillStyle(tone, alpha * strength);
        g.beginPath()
          .moveTo(p.x, p.y)
          .lineTo(q.x, q.y)
          .lineTo(r.x, r.y)
          .lineTo(s.x, s.y)
          .closePath()
          .fillPath();
      }
    }
  }

  private drawSpecks(t: number, dt: number): void {
    this.specks = this.specks.filter((p) => t - p.born < p.life);
    for (const p of this.specks) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const left = 1 - (t - p.born) / p.life;
      this.air.fillStyle(p.tone, Math.min(1, left * 1.6));
      this.air.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }

  burst(at: Spot, count: number, speed: number, t: number, up = 0): void {
    for (let i = 0; i < count; i++) {
      const a = luck(i + t) * Math.PI * 2;
      const v = speed * (0.4 + luck(i + 40) * 0.8);
      this.specks.push({
        x: at.x,
        y: at.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.6 - up,
        born: t,
        life: 380 + luck(i + 80) * 520,
        size: 1 + Math.round(luck(i + 9) * 2),
        tone: i % 3 ? this.tones.mid : this.tones.core,
      });
    }
  }

  /** The end of a strong blow: the ground answers. */
  private land(t: number): void {
    const size = LANDS[this.act];
    if (!size) return;
    const past = t - struck(this.act);
    if (past < 0) return;
    const { feet } = this.place();
    const way = AHEAD[this.dir]!;
    const at = { x: feet.x + way.x * 40, y: feet.y + way.y * 26 };
    if (!this.landed) {
      this.landed = true;
      this.burst(at, Math.round(16 * size), 80 * size, t, 40);
    }
    const u = past / 520;
    if (u < 1) this.ring(at, 12 + 46 * size * ease(u), 1 - u);
    this.marks(at, size, past, 640);
  }

  /** The board hits home: the air is pushed ahead of it in bows, wider and wider, and what was in the way flies along. */
  private bash(t: number): void {
    const size = BASHES[this.act];
    if (!size) return;
    const past = t - struck(this.act);
    if (past < 0 || past > 420) return;
    const { feet } = this.place();
    const way = AHEAD[this.dir]!;
    const turn = Math.atan2(way.y, way.x);
    const [x, y] = [feet.x + way.x * 24, feet.y - 28 + way.y * 12];
    if (!this.landed) {
      this.landed = true;
      for (let i = 0; i < 26 * size; i++) {
        const a = turn + (luck(i + 3) - 0.5) * 1.9;
        const speed = 90 + 230 * luck(i + 7);
        this.specks.push({
          x: x + way.x * 8,
          y: y + (luck(i) - 0.5) * 26,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed * 0.6,
          born: t,
          life: 180 + 260 * luck(i + 11),
          size: 1 + Math.round(luck(i + 5) * 2),
          tone: i % 3 ? this.tones.mid : this.tones.core,
        });
      }
    }
    const g = this.air;
    // One bright moment where board and body meet.
    const flash = 1 - clamp(past / 90);
    if (flash > 0)
      g.fillStyle(this.tones.core, 0.85 * flash).fillEllipse(
        x + way.x * 8,
        y,
        (way.x ? 12 : 34) * size,
        (way.x ? 40 : 14) * size,
      );
    for (let i = 0; i < 3; i++) {
      const own = clamp((past - i * 45) / 280);
      if (own <= 0 || own >= 1) continue;
      const out = ease(own);
      const [far, wide] = [(8 + 62 * out) * size, (16 + 20 * out) * size];
      for (const [line, tone, alpha] of [
        [7, this.tones.far, 0.35],
        [3.4, this.tones.mid, 0.75],
        [1.4, this.tones.core, 1],
      ] as const) {
        g.lineStyle(line * (1 - own * 0.7), tone, alpha * (1 - own));
        g.beginPath();
        for (let k = -8; k <= 8; k++) {
          const a = (k / 8) * 1.15;
          const [ahead, off] = [far + Math.cos(a) * wide * 0.6, Math.sin(a) * wide];
          // From the front, what goes ahead comes down the screen and looks shorter.
          const [px, py] = way.x ? [x + way.x * ahead, y + off] : [x + off * 1.2, y + way.y * ahead * 0.72];
          if (k === -8) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.strokePath();
      }
    }
  }

  /** A thrust with the whole body behind it: the cold runs on past the point, and the air it went through rings. */
  private pierce(t: number): void {
    const size = PIERCES[this.act];
    if (!size) return;
    const past = t - struck(this.act);
    if (past < 0 || past > 380) return;
    const { feet } = this.place();
    const way = AHEAD[this.dir]!;
    const side = { x: -way.y, y: way.x };
    const from = { x: feet.x + way.x * 30, y: feet.y - 30 + way.y * 14 };
    // Seen from the front, what goes ahead comes down the screen and looks shorter.
    const far = way.x ? 1 : 0.72;
    const on = (d: number, off: number): Spot => ({
      x: from.x + way.x * d * far + side.x * off,
      y: from.y + way.y * d * far + side.y * off,
    });
    if (!this.landed) {
      this.landed = true;
      for (let i = 0; i < 22 * size; i++) {
        const speed = 120 + 260 * luck(i + 3);
        const spread = (luck(i + 7) - 0.5) * 90;
        const at = on(30 + 70 * luck(i), 0);
        this.specks.push({
          ...at,
          vx: way.x * speed + side.x * spread,
          vy: way.y * speed * far + side.y * spread,
          born: t,
          life: 200 + 260 * luck(i + 11),
          size: 1 + Math.round(luck(i + 5) * 2),
          tone: i % 3 ? this.tones.mid : this.tones.core,
        });
      }
    }
    const g = this.air;
    const out = ease(clamp(past / 90));
    const fade = 1 - ramp(past, 120, 380);
    const tail = ramp(past, 60, 300) * 70 * size;
    const head = (40 + 105 * out) * size;
    for (const [wide, tone, alpha] of [
      [15, this.tones.far, 0.4],
      [8, this.tones.mid, 0.7],
      [3, this.tones.core, 1],
    ] as const) {
      const w = wide * size * (0.4 + 0.6 * fade);
      const [a, b, c, d] = [
        on(tail, 0),
        on(tail + (head - tail) * 0.55, w),
        on(head, 0),
        on(tail + (head - tail) * 0.55, -w),
      ];
      g.fillStyle(tone, alpha * fade);
      g.beginPath()
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .lineTo(c.x, c.y)
        .lineTo(d.x, d.y)
        .closePath()
        .fillPath();
    }
    // Rings the point went through, standing across its way and opening one after the other.
    for (let i = 0; i < 3; i++) {
      const own = clamp((past - i * 35) / 260);
      if (own <= 0 || own >= 1) continue;
      const at = on((34 + i * 32) * size, 0);
      const r = (9 + 17 * ease(own)) * size * (1 - i * 0.2);
      g.lineStyle(2.2 * (1 - own) + 0.6, i % 2 ? this.tones.core : this.tones.mid, (1 - own) * 0.95);
      if (way.x) g.strokeEllipse(at.x, at.y, r * 0.7, r * 2);
      else g.strokeEllipse(at.x, at.y, r * 2, r * 0.9);
    }
  }

  ring(at: Spot, r: number, alpha: number): void {
    for (const [grow, tone, width, a] of [
      [1, this.tones.far, 5, 0.45],
      [0.94, this.tones.mid, 3, 0.7],
      [0.88, this.tones.core, 1.4, 0.95],
    ] as const) {
      this.floor.lineStyle(width, tone, alpha * a);
      this.floor.strokeEllipse(at.x, at.y, r * 2 * grow, r * grow);
    }
  }

  /** Glowing cracks, or a star of ice, that cool away. */
  private marks(at: Spot, size: number, past: number, life: number): void {
    const left = 1 - past / life;
    if (left <= 0) return;
    const out = ease(clamp(past / 110));
    const spikes = this.element === 'frost';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + luck(i) * 0.5;
      const long = (16 + luck(i + 3) * 26) * size * out;
      const [c, s] = [Math.cos(a), Math.sin(a) * 0.5];
      if (spikes) {
        const h = (9 + luck(i + 7) * 13) * size * out;
        const [x, y] = [at.x + c * long * 0.8, at.y + s * long * 0.8];
        this.crystal(this.air, x, y, h, c * 0.5, left);
      } else {
        // A crack runs crooked and thins out to nothing.
        const steps = 4;
        const way = (k: number): Spot => {
          const off = (luck(i * 5 + k) - 0.5) * 13 * (k / steps);
          return {
            x: at.x + (c * long * k) / steps - s * off * 2,
            y: at.y + (s * long * k) / steps + c * off * 0.6,
          };
        };
        for (const [w, tone, k] of [
          [3.4, this.tones.dark, 0.75],
          [1.9, this.tones.far, 0.95],
          [0.8, this.tones.core, 1],
        ] as const) {
          this.floor.fillStyle(tone, k * left);
          for (let n = 0; n < steps; n++) {
            const [p, q] = [way(n), way(n + 1)];
            const [a, b] = [w * size ** 0.5 * (1 - n / steps), w * size ** 0.5 * (1 - (n + 1) / steps)];
            const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const [nx, ny] = [-(q.y - p.y) / l, (q.x - p.x) / l];
            this.floor.fillTriangle(
              p.x + nx * a,
              p.y + ny * a,
              p.x - nx * a,
              p.y - ny * a,
              q.x + nx * b,
              q.y + ny * b,
            );
            this.floor.fillTriangle(
              p.x - nx * a,
              p.y - ny * a,
              q.x + nx * b,
              q.y + ny * b,
              q.x - nx * b,
              q.y - ny * b,
            );
          }
        }
      }
    }
  }

  /** A shard of ice standing on `(x, y)`, `h` tall, leaning by `lean`. */
  private crystal(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    h: number,
    lean: number,
    alpha: number,
  ): void {
    const w = Math.max(2, h * 0.24);
    const top = { x: x + lean * h, y: y - h };
    g.fillStyle(this.tones.far, alpha * 0.85);
    g.fillTriangle(x - w, y, x + w, y, top.x, top.y);
    g.fillStyle(this.tones.mid, alpha * 0.9);
    g.fillTriangle(x - w, y, x, y, top.x, top.y);
    g.fillStyle(this.tones.core, alpha);
    g.fillTriangle(x - w * 0.5, y, x - w * 0.1, y, top.x, top.y);
  }

  /** A circle of signs drawn on the ground, turning slowly. */
  circle(at: Spot, r: number, turn: number, alpha: number): void {
    const g = this.floor;
    const point = (a: number, k: number): Spot => ({
      x: at.x + Math.cos(a) * r * k,
      y: at.y + Math.sin(a) * r * k * 0.5,
    });
    g.fillStyle(this.tones.far, alpha * 0.16);
    g.fillEllipse(at.x, at.y, r * 2, r);
    for (const [k, w, tone] of [
      [1, 2.4, this.tones.far],
      [0.96, 1, this.tones.core],
      [0.72, 1.4, this.tones.mid],
    ] as const) {
      g.lineStyle(w, tone, alpha * 0.9);
      g.strokeEllipse(at.x, at.y, r * 2 * k, r * k);
    }
    const arms = this.element === 'frost' ? 6 : 8;
    g.lineStyle(1.4, this.tones.mid, alpha * 0.9);
    for (let i = 0; i < arms; i++) {
      const a = turn + (i / arms) * Math.PI * 2;
      if (this.element === 'frost') {
        const [p, q] = [point(a, 0.1), point(a, 0.7)];
        g.lineBetween(p.x, p.y, q.x, q.y);
        for (const s of [-0.22, 0.22]) {
          const [m, n] = [point(a, 0.44), point(a + s, 0.62)];
          g.lineBetween(m.x, m.y, n.x, n.y);
        }
      } else {
        const [p, q, n] = [point(a, 0.72), point(a + 0.39, 0.96), point(a + 0.785 * 3, 0.72)];
        g.lineBetween(p.x, p.y, q.x, q.y);
        g.lineBetween(p.x, p.y, n.x, n.y);
      }
    }
  }

  /** Xích Long Phần Thiên: fire gathers round the raised blade, the blade brings it down, and a dragon breaks out of the ground. */
  private dragon(u: number): void {
    const { feet } = this.place();
    const way = AHEAD[this.dir]!;
    const t = u * this.path.long;
    const gather = ramp(u, 0.02, 0.4);
    const fade = 1 - ramp(u, 0.74, 0.86);
    if (gather > 0 && fade > 0) this.circle(feet, 20 + 48 * gather, u * 5, gather * fade);
    if (u < 0.68) {
      // Embers are drawn in from all round.
      for (let i = 0; i < 26; i++) {
        const own = (u * 3.2 + luck(i)) % 1;
        const a = luck(i + 9) * Math.PI * 2 + own * 3;
        const r = 92 * (1 - own);
        this.air.fillStyle(i % 3 ? this.tones.mid : this.tones.core, own * gather);
        this.air.fillRect(
          Math.round(feet.x + Math.cos(a) * r),
          Math.round(feet.y - 46 * own - 6 + Math.sin(a) * r * 0.5),
          2,
          2,
        );
      }
    }
    // A crown of fire turns about the raised blade.
    const crown = ramp(u, 0.44, 0.52) * (1 - ramp(u, 0.68, 0.76));
    if (crown > 0) {
      const over = { x: feet.x, y: feet.y - 92 };
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + u * 40;
        const r = 40 + 7 * Math.sin(i * 2.4 + u * 90);
        const [x, y] = [over.x + Math.cos(a) * r, over.y + Math.sin(a) * r * 0.42];
        this.flame(x, y, 3.5 + 3 * luck(i), crown);
      }
    }
    const strike = 0.785;
    const past = (u - strike) * this.path.long;
    if (past < 0) return;
    const at = { x: feet.x + way.x * 40, y: feet.y + way.y * 26 };
    if (!this.landed) {
      this.landed = true;
      this.burst(at, 60, 170, t, 90);
    }
    for (const [late, size] of [
      [0, 120],
      [130, 90],
    ] as const) {
      const k = (past - late) / 620;
      if (k > 0 && k < 1) this.ring(at, 14 + size * ease(k), 1 - k);
    }
    this.marks(at, 2.1, past, 1250);
    // Pillars run ahead of the blow, one after the other.
    for (let i = 0; i < 5; i++) {
      const own = (past - 60 - i * 75) / 520;
      if (own <= 0 || own >= 1) continue;
      const [x, y] = [at.x + way.x * (26 + i * 34), at.y + way.y * (18 + i * 26)];
      const h = (34 + 18 * luck(i)) * Math.sin(Math.min(1, own * 1.5) * Math.PI * 0.62);
      for (let j = 0; j < 3; j++)
        this.flame(x + (j - 1) * 9, y - 5 + (j % 2) * 4, (h / 5) * (j === 1 ? 1 : 0.7), 1 - own);
    }
    this.serpent(at, way, past);
  }

  /** A tongue of fire standing on `(x, y)`. */
  private flame(x: number, y: number, r: number, alpha: number): void {
    const lick = Math.sin(this.last * 0.02 + x) * r * 0.5;
    for (const [k, tone, a] of [
      [1, this.tones.far, 0.75],
      [0.64, this.tones.mid, 0.95],
      [0.32, this.tones.core, 1],
    ] as const) {
      const w = r * k;
      this.air.fillStyle(tone, alpha * a);
      this.air.fillTriangle(x - w * 0.92, y - w * 0.3, x + w * 0.92, y - w * 0.3, x + lick * k, y - w * 2.7);
      this.air.fillCircle(x, y, w);
    }
  }

  /** The dragon: out of the ground, twice round its master, then away over the roofs. */
  private serpent(at: Spot, way: Spot, past: number): void {
    const life = 2250;
    const t = past / life;
    if (t <= 0 || t >= 1) return;
    const { feet } = this.place();
    const alpha = Math.min(1, (1 - t) * 5);
    const first = Math.atan2((at.y - feet.y) * 2, at.x - feet.x);
    const turning = way.x < 0 || way.y < 0 ? -1 : 1;
    const TURNS = 1.55;
    const where = (s: number): Spot & { far: boolean } => {
      const round = Math.min(1, s);
      const a = first + turning * round * TURNS * Math.PI * 2;
      const r = 40 + 34 * Math.sin(round * Math.PI * 0.62);
      const up = Math.max(0, s - 1);
      return {
        x: feet.x + Math.cos(a) * r + way.x * up * 260 - Math.sin(a) * turning * up * 60,
        y: feet.y + Math.sin(a) * r * 0.46 - 6 - 138 * round ** 1.15 - up * 330 + way.y * up * 60,
        far: Math.sin(a) < 0 && s < 1,
      };
    };
    const head = ease(Math.min(1, t * 1.12)) * 0.35 + t * 1.25;
    const BODY = 46;
    const long = 0.46;
    const parts: { p: Spot & { far: boolean }; r: number; i: number; dx: number; dy: number }[] = [];
    for (let i = BODY; i >= 1; i--) {
      const s = head - (i / BODY) * long;
      if (s < 0) continue;
      const p = where(s);
      const q = where(s + 0.01);
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      parts.push({
        p,
        i,
        r: 9.5 * Math.sin(Math.min(1, (1 - i / BODY) * 1.5 + 0.1) * Math.PI * 0.5) + 1,
        dx: (q.x - p.x) / l,
        dy: (q.y - p.y) / l,
      });
    }
    // Whole layers one over the other, so the body reads as one and not as beads.
    for (const [grow, shift, tone] of [
      [1.28, 0, this.tones.dark],
      [1, 0, this.tones.far],
      [0.66, 0.24, this.tones.mid],
      [0.3, 0.5, this.tones.core],
    ] as const) {
      for (const { p, r, i, dx, dy } of parts) {
        const g = p.far ? this.behind : this.air;
        g.fillStyle(tone, alpha);
        // The pale belly is on the lower side.
        const down = dx >= 0 ? 1 : -1;
        g.fillCircle(p.x - dy * r * shift * down, p.y + dx * r * shift * down, r * grow);
        if (grow === 1 && i % 3 === 0) {
          const [nx, ny] = [dy * down, -dx * down];
          g.fillStyle(this.tones.mid, alpha);
          g.fillTriangle(
            p.x - dx * 5 + nx * r * 0.7,
            p.y - dy * 5 + ny * r * 0.7,
            p.x + dx * 4 + nx * r * 0.7,
            p.y + dy * 4 + ny * r * 0.7,
            p.x - dx * 8 + nx * r * 2.1,
            p.y - dy * 8 + ny * r * 2.1,
          );
        }
      }
    }
    if (parts.length % 2 && head < 1.4)
      this.shed(where(Math.max(0, head - long * luck(past))), past + this.path.long);
    const h = where(head);
    const back = where(head - 0.02);
    const a = Math.atan2(h.y - back.y, h.x - back.x);
    const flip = Math.cos(a) < 0 ? -1 : 1;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const g = h.far ? this.behind : this.air;
    const shape = (tone: number, ...points: [number, number][]) => {
      g.fillStyle(tone, alpha).beginPath();
      points.forEach(([u, v], i) => {
        const [x, y] = [u * 0.95, v * 0.95 * flip];
        if (i) g.lineTo(h.x + c * x - s * y, h.y + s * x + c * y);
        else g.moveTo(h.x + c * x - s * y, h.y + s * x + c * y);
      });
      g.closePath().fillPath();
    };
    const wag = Math.sin(past * 0.02) * 3;
    // Mane, horns, a dark edge, upper jaw, lower jaw, teeth, whisker, eye.
    shape(this.tones.far, [-30, -18 + wag], [-10, -13], [2, -4], [-8, 11], [-28, 17 - wag], [-16, 1]);
    shape(this.tones.mid, [-22, -10 + wag], [-6, -9], [0, 0], [-8, 8], [-20, 9 - wag], [-12, 0]);
    shape(this.tones.core, [-5, -9], [-26, -25], [0, -12]);
    shape(this.tones.core, [2, -10], [-14, -29], [7, -11]);
    shape(
      this.tones.dark,
      [-11, -13],
      [8, -14],
      [18, -9],
      [31, -8],
      [31, 0],
      [6, 5],
      [25, 12],
      [22, 16],
      [2, 15],
      [-11, 9],
    );
    shape(this.tones.mid, [-9, -11], [8, -12], [18, -7], [29, -6], [28, -1], [4, 2], [-9, 4]);
    shape(this.tones.mid, [-8, 5], [4, 6], [22, 13], [4, 13], [-9, 8]);
    shape(this.tones.core, [11, 1], [14, 6], [18, 0]);
    shape(this.tones.core, [21, 0], [24, 5], [27, -1]);
    shape(this.tones.core, [24, -7], [34, -20 - wag], [27, -6]);
    shape(this.tones.dark, [4, -8], [11, -7], [5, -4]);
    shape(this.tones.core, [6, -7], [9, -6.6], [6, -5]);
  }

  /** Hàn Sương Vạn Kiếm: blades of ice gather behind the back and fly where the sword points. */
  private thousandSwords(u: number): void {
    const { feet } = this.place();
    const way = AHEAD[this.dir]!;
    const long = this.path.long;
    const t = u * long;
    const gather = ramp(u, 0.02, 0.32);
    const fade = 1 - ramp(u, 0.86, 1.1);
    if (gather * fade > 0) this.circle(feet, 24 + 54 * gather, -u * 2.4, gather * fade);
    // Snow hangs in the air while the blades form.
    for (let i = 0; i < 30; i++) {
      const own = (u * 1.7 + luck(i)) % 1;
      const r = 26 + 80 * luck(i + 20);
      const a = luck(i + 40) * Math.PI * 2 + u * 2;
      this.air.fillStyle(this.tones.core, gather * fade * (1 - Math.abs(own * 2 - 1)));
      const [x, y] = [
        Math.round(feet.x + Math.cos(a) * r),
        Math.round(feet.y - 100 * own + Math.sin(a) * r * 0.4),
      ];
      this.air.fillRect(x - 1, y, 3, 1);
      this.air.fillRect(x, y - 1, 1, 3);
    }
    const COUNT = 13;
    const loose = 0.725;
    const aim = Math.atan2(way.y, way.x);
    for (let i = 0; i < COUNT; i++) {
      const fan = i / (COUNT - 1) - 0.5;
      const grown = ramp(u, 0.3 + Math.abs(fan) * 0.18, 0.44 + Math.abs(fan) * 0.18);
      if (grown <= 0) continue;
      const a = -Math.PI / 2 + fan * 2.7;
      const home = { x: feet.x + Math.cos(a) * 62, y: feet.y - 62 + Math.sin(a) * 56 };
      const side = { x: -way.y, y: way.x };
      const row = i % 3;
      const goal = {
        x: feet.x + way.x * (92 + row * 40) + side.x * fan * 110,
        y: feet.y + way.y * (66 + row * 28) + side.y * fan * 76,
      };
      const leave = (loose + ((i * 5) % COUNT) * 0.0075) * long;
      const fly = clamp((t - leave) / 170);
      const turn = ramp(u, 0.6, 0.71);
      const flight = Math.atan2(goal.y - 14 - home.y, goal.x - home.x);
      if (fly < 1) {
        const at = {
          x: home.x + (goal.x - home.x) * fly * fly,
          y: home.y + (goal.y - 14 - home.y) * fly * fly,
        };
        const point = a + angleBetween(a, fly > 0 ? flight : aim) * turn;
        if (fly > 0) {
          this.air.lineStyle(5, this.tones.far, 0.35);
          this.air.lineBetween(home.x + (at.x - home.x) * 0.45, home.y + (at.y - home.y) * 0.45, at.x, at.y);
          this.air.lineStyle(2, this.tones.core, 0.7);
          this.air.lineBetween(home.x + (at.x - home.x) * 0.7, home.y + (at.y - home.y) * 0.7, at.x, at.y);
        }
        this.iceSword(at, point, 34 * grown, grown);
        continue;
      }
      // Stuck in the ground, then it breaks.
      const stuck = t - leave - 170;
      const whole = 1 - ramp(stuck, 620, 760);
      if (stuck < 340) this.ring(goal, 6 + 20 * ease(stuck / 340), 1 - stuck / 340);
      if (whole > 0) {
        this.crystal(this.air, goal.x - 7, goal.y + 2, 12, -0.4, whole);
        this.crystal(this.air, goal.x + 7, goal.y + 2, 10, 0.4, whole);
        this.iceSword({ x: goal.x, y: goal.y - 14 }, Math.PI / 2 + fan * 0.5, 34, whole);
      } else if (stuck < 1000) {
        const k = (stuck - 760) / 240;
        for (let j = 0; j < 7; j++) {
          const b = luck(i * 7 + j) * Math.PI * 2;
          this.air.fillStyle(j % 2 ? this.tones.mid : this.tones.core, 1 - clamp(k));
          this.air.fillRect(
            goal.x + Math.cos(b) * 24 * k,
            goal.y - 14 + Math.sin(b) * 16 * k + 14 * k * k,
            2,
            2,
          );
        }
      }
    }
  }

  /** A blade of ice with its middle at `at`, pointing along `angle`. */
  private iceSword(at: Spot, angle: number, long: number, alpha: number): void {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const on = (x: number, y: number): Spot => ({ x: at.x + c * x - s * y, y: at.y + s * x + c * y });
    const shape = (tone: number, k: number, points: [number, number][]) => {
      this.air.fillStyle(tone, alpha * k).beginPath();
      points.forEach(([x, y], i) => {
        const p = on(x, y);
        if (i) this.air.lineTo(p.x, p.y);
        else this.air.moveTo(p.x, p.y);
      });
      this.air.closePath().fillPath();
    };
    const h = long / 2;
    shape(this.tones.dark, 0.5, [
      [-h * 0.55, -4.2],
      [h * 0.7, -4.2],
      [h + 3, 0],
      [h * 0.7, 4.2],
      [-h * 0.55, 4.2],
    ]);
    shape(this.tones.mid, 0.95, [
      [-h * 0.5, -3],
      [h * 0.7, -3],
      [h, 0],
      [h * 0.7, 3],
      [-h * 0.5, 3],
    ]);
    shape(this.tones.core, 1, [
      [-h * 0.5, -1.2],
      [h * 0.75, -1.2],
      [h * 0.9, 0],
      [-h * 0.5, 0.6],
    ]);
    shape(this.tones.far, 1, [
      [-h * 0.62, -7],
      [-h * 0.48, -7],
      [-h * 0.48, 7],
      [-h * 0.62, 7],
    ]);
    shape(this.tones.dark, 1, [
      [-h, -1.4],
      [-h * 0.6, -1.4],
      [-h * 0.6, 1.4],
      [-h, 1.4],
    ]);
  }
}

/** The short way round from `a` to `b`. */
function angleBetween(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
