/** What the souls leave in the air: feathers, gusts and lances of light. Worked out from the clock, never at random. */
import { SOUL_BLOWS, type SoulAct } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';

export type Ink = Phaser.GameObjects.Graphics;
export type Spot = { x: number; y: number };
export const TAU = Math.PI * 2;
/** Where a scene keeps the zoom it has only left for a moment. */
export const STEADY_ZOOM = 'steady-zoom';
const [PALE, SKY, DEEP, GOLD] = [0xf4fcff, 0xbfe8f6, 0x6fb3cf, 0xffd98a];
export const clamp = (u: number) => Math.max(0, Math.min(1, u));
/** Up quickly, and away slowly: 0 at either end. */
export const swell = (u: number, peak = 0.25) =>
  u <= 0 || u >= 1 ? 0 : u < peak ? u / peak : 1 - (u - peak) / (1 - peak);

/** One feather, its quill at the back. `angle` is where it points. */
export function drawFeather(g: Ink, { x, y }: Spot, angle: number, long: number, alpha = 1): void {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  /** So far ahead of its middle, and to one side. */
  const at = (ahead: number, off: number) => ({
    x: x + c * ahead * long - s * off * long,
    y: y + s * ahead * long + c * off * long,
  });
  const vane = (sideways: number, tone: number, a: number) => {
    const points = [
      [0.5, 0],
      [0.3, 0.15],
      [-0.12, 0.17],
      [-0.36, 0.08],
      [-0.36, 0],
    ].map(([ahead, off]) => at(ahead!, off! * sideways));
    g.fillStyle(tone, a * alpha).fillPoints(points as Phaser.Math.Vector2[], true);
  };
  vane(1.35, DEEP, 0.85);
  vane(-1.35, DEEP, 0.85);
  vane(1, PALE, 1);
  vane(-1, SKY, 1);
  const [tail, tip] = [at(-0.56, 0), at(0.36, 0)];
  g.lineStyle(Math.max(0.8, long * 0.045), DEEP, 0.9 * alpha).lineBetween(tail.x, tail.y, tip.x, tip.y);
}

/** Feathers that have come loose and sink, rocking from side to side. `u` runs from 0 to 1. */
function sinking(g: Ink, from: Spot, seed: number, u: number, far: number, high: number) {
  const a = seed * 2.399;
  const out = far * (0.35 + 0.65 * ((seed * 0.618) % 1)) * (1 - (1 - u) ** 2);
  const rock = Math.sin(u * 7 + seed);
  drawFeather(
    g,
    {
      x: from.x + Math.cos(a) * out + rock * 5,
      y: from.y + Math.sin(a) * out * 0.55 - high * (1 - u * u) * (0.6 + 0.4 * ((seed * 0.37) % 1)),
    },
    a + rock * 0.7,
    9 + (seed % 3) * 1.5,
    clamp((1 - u) * 2.5),
  );
}

export const ring = (g: Ink, { x, y }: Spot, radius: number, width: number, tone: number, alpha: number) =>
  void (alpha > 0.01 && g.lineStyle(width, tone, alpha).strokeEllipse(x, y, radius * 2, radius * 1.16));

/** Runs `draw` with 0 to 1 for a while, on two layers: behind whoever stands there, and before them. */
export function play2(
  scene: Phaser.Scene,
  ms: number,
  draw: (u: number, under: Ink, over: Ink) => void,
): void {
  const [under, over] = [scene.add.graphics(), scene.add.graphics()];
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: ms,
    onUpdate: (tween) => {
      if (under.active && over.active) draw(tween.progress ?? 1, under.clear(), over.clear());
    },
    onComplete: () => {
      under.destroy();
      over.destroy();
    },
  });
}

/** Six wings of light, as wide as `size`, opening with `open` from 0 to 1. */
function wings(g: Ink, { x, y }: Spot, size: number, open: number, alpha: number) {
  for (const side of [-1, 1])
    for (const [lift, long] of [
      [-1.02, 1],
      [-0.42, 0.92],
      [0.16, 0.7],
    ] as const)
      for (let i = 0; i < 6; i++) {
        // Folded they all point up; the longest feather is the outermost one.
        const spread = lift + (i - 2.5) * 0.115;
        const a = -Math.PI / 2 + side * (Math.PI / 2 + spread) * (0.25 + 0.75 * open);
        const far = size * long * (0.62 + 0.38 * Math.sin((Math.PI * (i + 1)) / 7)) * (0.4 + 0.6 * open);
        const mid = { x: x + Math.cos(a) * far * 0.55, y: y + Math.sin(a) * far * 0.55 };
        drawFeather(g, mid, a, far * 0.92, alpha * (0.55 + 0.45 * (i / 5)));
      }
}

/** The camera comes closer for a moment and the hall goes dark, for whoever it is all about. */
export function stage(
  scene: Phaser.Scene,
  long: number,
  tone: number,
  deep: number,
): (u: number, depth: number) => void {
  const cam = scene.cameras.main;
  const zoom = (scene.data.get(STEADY_ZOOM) as number | undefined) ?? cam.zoom;
  // People are drawn for the zoom it comes back to.
  scene.data.set(STEADY_ZOOM, zoom);
  cam.zoomTo(zoom * 1.22, 420, 'Cubic.easeOut', true);
  scene.time.delayedCall(long * 0.72, () => cam.zoomTo(zoom, 420, 'Cubic.easeInOut', true));
  scene.time.delayedCall(long * 0.72 + 480, () => {
    cam.setZoom(zoom);
    scene.data.remove(STEADY_ZOOM);
  });
  const veil = scene.add.graphics();
  scene.time.delayedCall(long + 60, () => veil.destroy());
  return (u, depth) => {
    if (!veil.active) return;
    const { worldView: v } = cam;
    veil.clear().setDepth(depth);
    veil.fillStyle(tone, deep * Math.min(1, u * 5) * (1 - clamp((u - 0.62) / 0.38)));
    veil.fillRect(v.x - 40, v.y - 40, v.width + 80, v.height + 80);
  };
}

/** Somebody turns into a soul: feathers gather round them, and then six wings open over the hall. */
export function seraphArrives(scene: Phaser.Scene, at: () => Spot | undefined, own: boolean): void {
  const calm = useUi.getState().reducedMotion;
  const [long, opens] = [1500, 0.52];
  const dark = own && !calm ? stage(scene, long, 0x081019, 0.62) : null;
  play2(scene, long, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 4);
    over.setDepth(p.y + 40);
    const after = clamp((u - opens) / (1 - opens));
    dark?.(u, p.y - 6);
    if (after > 0) {
      const out = 1 - (1 - after) ** 3;
      ring(under, p, 175 * out, 8 * (1 - after) + 1, PALE, 0.95 * (1 - after));
      ring(under, p, 140 * out, 3, GOLD, 0.9 * (1 - after));
    }
    if (calm) return;
    // A shaft of light, widest where it stands.
    const light = swell(u, 0.45);
    for (const [wide, a] of [
      [40, 0.1],
      [25, 0.16],
      [11, 0.26],
    ] as const) {
      const w = wide * (0.4 + 0.6 * light);
      under.fillStyle(wide === 11 ? PALE : SKY, a * light);
      under.fillRect(p.x - w, p.y - 260, w * 2, 260).fillEllipse(p.x, p.y, w * 2, w * 0.9);
    }
    if (after > 0)
      wings(
        under,
        { x: p.x, y: p.y - 52 },
        168,
        Math.sin((Math.PI / 2) * clamp(after * 2.4)),
        0.95 * (1 - clamp((after - 0.45) / 0.55)),
      );
    if (u < opens) {
      // From all around, closer and closer.
      for (let i = 0; i < 22; i++) {
        const v = clamp((u / opens - (i % 6) * 0.05) / 0.72);
        const a = i * 2.399 + v * 4.2;
        const wide = 150 * (1 - v) ** 1.4 + 9;
        drawFeather(
          Math.sin(a) < 0 ? under : over,
          { x: p.x + Math.cos(a) * wide, y: p.y - 14 - v * 46 + Math.sin(a) * wide * 0.45 },
          a + Math.PI / 2 + 0.6,
          15,
          Math.min(1, v * 4),
        );
      }
    } else for (let i = 1; i <= 24; i++) sinking(over, { x: p.x, y: p.y - 24 }, i, after, 175, 70);
  });
}

/** Themselves again. When the wings have `saved` them they close round them once more. */
export function seraphLeaves(scene: Phaser.Scene, at: () => Spot | undefined, saved = false): void {
  const calm = useUi.getState().reducedMotion;
  play2(scene, saved ? 1100 : 700, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 2);
    over.setDepth(p.y + 40);
    ring(under, p, (saved ? 30 : 16) + 88 * Math.sqrt(u), 3 * (1 - u) + 0.6, saved ? GOLD : SKY, 1 - u);
    if (calm) return;
    if (saved)
      wings(over, { x: p.x, y: p.y - 34 }, 96, 0.15 + 0.85 * u * u, 0.95 * (1 - clamp((u - 0.4) / 0.6)));
    for (let i = 0; i < 14; i++) sinking(over, { x: p.x, y: p.y - 18 }, i + 1, u, 60, 52);
  });
}

/** A leap on the wing: a line of light, and feathers that are left behind. */
export function seraphLeap(scene: Phaser.Scene, from: Spot, to: Spot): void {
  if (useUi.getState().reducedMotion) return;
  const way = Math.atan2(to.y - from.y, to.x - from.x);
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  play2(scene, 620, (u, under, over) => {
    under.setDepth(Math.min(from.y, to.y) - 2);
    over.setDepth(Math.max(from.y, to.y) + 30);
    const head = clamp(u / 0.34);
    const tail = clamp((u - 0.22) / 0.6);
    const on = (v: number, up: number) => ({
      x: from.x + (to.x - from.x) * v,
      y: from.y + (to.y - from.y) * v - up,
    });
    for (const [wide, tone, a, up] of [
      [16, SKY, 0.2, 40],
      [7, SKY, 0.5, 44],
      [2.4, PALE, 0.95, 46],
    ] as const) {
      const [p, q] = [on(tail, up), on(head, up)];
      if (head > tail)
        under.lineStyle(wide * (1 - u * 0.6), tone, a * (1 - u)).lineBetween(p.x, p.y, q.x, q.y);
    }
    const n = Math.round(far / 20);
    for (let i = 0; i < n; i++) {
      const v = (i + 0.5) / n;
      const since = clamp((u - v * 0.34) / (1 - v * 0.34));
      if (!since) continue;
      const p = on(v, 40 - since * 34);
      drawFeather(
        over,
        { x: p.x, y: p.y + (i % 2 ? 9 : -9) * (1 + since) },
        way + Math.PI + (i % 2 ? 0.7 : -0.7) * since,
        12,
        1 - since,
      );
    }
  });
}

/** Feathers tear themselves out of whoever they were in, and fly home. */
export function plumesHome(
  scene: Phaser.Scene,
  from: readonly { x: number; y: number; n: number }[],
  at: () => Spot | undefined,
): void {
  const calm = useUi.getState().reducedMotion;
  play2(scene, 560, (u, under, over) => {
    const home = at();
    if (!home) return;
    under.setDepth(home.y - 3);
    over.setDepth(home.y + 70);
    for (const f of from) {
      const mid = { x: f.x, y: f.y - 24 };
      const all = f.n >= 6;
      // The wound: one long cut for every feather.
      const cut = clamp(u / 0.4);
      if (cut < 1)
        for (let i = 0; i < f.n; i++) {
          const a = i * 2.399 + 0.4;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          const r = (all ? 46 : 30) * (0.4 + 0.6 * Math.sqrt(cut));
          over.lineStyle((all ? 4 : 2.6) * (1 - cut) + 0.4, i % 2 ? PALE : all ? GOLD : SKY, 1 - cut);
          over.lineBetween(mid.x - c * r, mid.y - s * r, mid.x + c * r, mid.y + s * r);
        }
      if (calm) continue;
      for (let i = 0; i < f.n; i++) {
        const v = clamp((u - 0.05 - i * 0.03) / 0.72);
        if (v <= 0 || v >= 1) continue;
        // Each on a curve of its own, faster and faster.
        const e = v * v;
        const bend = (i - (f.n - 1) / 2) * 26 * Math.sin(Math.PI * e);
        const way = Math.atan2(home.y - 46 - mid.y, home.x - mid.x);
        const spot = (w: number) => ({
          x: mid.x + (home.x - mid.x) * w - Math.sin(way) * bend,
          y: mid.y + (home.y - 46 - mid.y) * w + Math.cos(way) * bend,
        });
        const [p, q] = [spot(e), spot(Math.max(0, e - 0.16))];
        over.lineStyle(3, SKY, 0.45).lineBetween(q.x, q.y, p.x, p.y);
        over.lineStyle(1.2, PALE, 0.9).lineBetween(q.x, q.y, p.x, p.y);
        drawFeather(over, p, Math.atan2(p.y - q.y, p.x - q.x), 26);
      }
    }
  });
}

/** The last of the ultimate: one lance as tall as the hall, on whoever is strongest. */
export function greatLance(scene: Phaser.Scene, to: Spot, from?: Spot): void {
  const calm = useUi.getState().reducedMotion;
  const hand = from ? { x: from.x, y: from.y - 96 } : { x: to.x, y: to.y - 200 };
  const [dx, dy] = [to.x - hand.x, to.y - 10 - hand.y];
  const way = Math.max(1, Math.hypot(dx, dy));
  const [c, s] = [dx / way, dy / way];
  play2(scene, 1000, (u, under, over) => {
    under.setDepth(to.y - 3);
    over.setDepth(Math.max(to.y, from?.y ?? 0) + 50);
    const down = clamp(u / 0.09);
    const fade = 1 - clamp((u - 0.45) / 0.35);
    /** So far back from the point, and to one side. */
    const on = (back: number, off: number) => ({
      x: hand.x + dx * down - c * back - s * off,
      y: hand.y + dy * down - s * back + c * off,
    });
    if (fade > 0) {
      const [long, wide] = [Math.min(230, way + 60), 17];
      for (const [w, tone, a] of [
        [1.7, SKY, 0.22],
        [1, DEEP, 0.85],
        [0.72, SKY, 1],
        [0.32, PALE, 1],
      ] as const) {
        const [tip, l, r, end] = [on(0, 0), on(44, -wide * w), on(44, wide * w), on(long, 0)];
        over.fillStyle(tone, a * fade);
        over.fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
        over.fillTriangle(l.x, l.y, r.x, r.y, end.x, end.y);
      }
      const [l, r, knot] = [on(60, -32), on(60, 32), on(60, 0)];
      over.lineStyle(6, GOLD, fade).lineBetween(l.x, l.y, r.x, r.y);
      over.fillStyle(GOLD, fade).fillCircle(knot.x, knot.y, 7);
      over.fillStyle(PALE, fade).fillCircle(knot.x, knot.y, 3.4);
    }
    const v = clamp((u - 0.09) / 0.8);
    if (!v) return;
    const out = 1 - (1 - v) ** 3;
    ring(under, to, 120 * out, 8 * (1 - v) + 1, PALE, 1 - v);
    ring(under, to, 88 * out, 4 * (1 - v) + 1, GOLD, 1 - v);
    if (calm) return;
    // Cracks of light in the ground.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      let p = { x: to.x, y: to.y };
      under.lineStyle(3.4 * (1 - v) + 0.4, i % 2 ? GOLD : PALE, 1 - v);
      for (let k = 1; k <= 4; k++) {
        const b = a + ((i * 7 + k * 3) % 5) * 0.13 - 0.26;
        const r = 21 * k * out;
        const q = { x: to.x + Math.cos(b) * r, y: to.y + Math.sin(b) * r * 0.58 };
        under.lineBetween(p.x, p.y, q.x, q.y);
        p = q;
      }
    }
    for (let i = 1; i <= 14; i++) sinking(over, to, i, v, 110, 84);
  });
}

/** Feathers that stay in the foes until they are called: everybody sees their own. */
export class PlumeMarks {
  /** One picture for each foe, so that whoever stands in front of one also covers its feathers. */
  private readonly inks = new Map<string, Ink>();
  constructor(private readonly scene: Phaser.Scene) {}
  update(plumes: Record<string, number>, placeOf: (id: string) => Spot | undefined, time: number): void {
    for (const [id, g] of this.inks)
      if (!plumes[id]) {
        g.destroy();
        this.inks.delete(id);
      }
    const calm = useUi.getState().reducedMotion;
    for (const [id, n] of Object.entries(plumes)) {
      if (!n) continue;
      let g = this.inks.get(id);
      if (!g) this.inks.set(id, (g = this.scene.add.graphics()));
      g.clear();
      const at = placeOf(id);
      if (!at) continue;
      g.setDepth(at.y + 45);
      const all = n >= 6;
      if (all) {
        const beat = calm ? 0.8 : 0.65 + 0.35 * Math.sin(time / 110);
        ring(g, at, 34, 2.4, GOLD, beat);
        ring(g, at, 28, 1.2, PALE, beat * 0.8);
      }
      for (let i = 0; i < n; i++) {
        // Fanned out over the upper half, the points inside.
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.42 + (calm ? 0 : Math.sin(time / 260 + i) * 0.03);
        drawFeather(
          g,
          { x: at.x + Math.cos(a) * 29, y: at.y - 28 + Math.sin(a) * 29 },
          a + Math.PI,
          all ? 34 : 29,
        );
      }
    }
  }
  destroy(): void {
    for (const g of this.inks.values()) g.destroy();
    this.inks.clear();
  }
}

/** What goes about with a soul for as long as it is there: a wheel of light under it, and feathers it sheds. */
export class SeraphAura {
  private readonly under: Ink;
  private readonly over: Ink;
  private shed: { x: number; y: number; at: number; seed: number }[] = [];
  private next = 0;
  private seed = 0;
  constructor(scene: Phaser.Scene) {
    this.under = scene.add.graphics();
    this.over = scene.add.graphics();
  }
  update(time: number, { x, y }: Spot, moving: boolean): void {
    const { under, over } = this;
    const calm = useUi.getState().reducedMotion;
    under.clear().setDepth(y - 1.5);
    over.clear().setDepth(y + 12);
    const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(time / 420);
    under.fillStyle(SKY, 0.1 + 0.05 * beat).fillEllipse(x, y, 92, 53);
    under.fillStyle(PALE, 0.1 + 0.05 * beat).fillEllipse(x, y, 54, 31);
    ring(under, { x, y }, 38, 1.8, GOLD, 0.75);
    ring(under, { x, y }, 32, 1, PALE, 0.55);
    // Six marks for six wings.
    const turn = calm ? 0 : time / 1400;
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a) * 0.58];
      under.fillStyle(i % 2 ? PALE : GOLD, 0.95);
      under.fillTriangle(
        x + c * 46,
        y + s * 46,
        x + c * 37 - s * 5,
        y + s * 37 + c * 3,
        x + c * 37 + s * 5,
        y + s * 37 - c * 3,
      );
    }
    if (calm) return;
    if (time > this.next) {
      this.next = time + (moving ? 90 : 420);
      this.shed.push({ x: x + Math.sin(this.seed * 5.1) * 26, y, at: time, seed: ++this.seed });
    }
    this.shed = this.shed.filter((f) => time - f.at < 1100);
    for (const f of this.shed) {
      const u = (time - f.at) / 1100;
      drawFeather(
        over,
        { x: f.x + Math.sin(u * 6 + f.seed) * 7, y: f.y - 52 * (1 - u * u) },
        f.seed * 1.7 + Math.sin(u * 6 + f.seed) * 0.6,
        10,
        Math.min(1, (1 - u) * 2),
      );
    }
  }
  destroy(): void {
    this.under.destroy();
    this.over.destroy();
  }
}

/** When the last of a blow has faded, in ms from its start. */
const LASTS: Partial<Record<SoulAct, number>> = { ser4: 1500, ser5: 3300 };
/** How many blades of light leave the wheel at once, how far they get, and how long it takes them. */
const BLADES = 14;
const BLADES_REACH = 300;
const BLADES_MS = 460;

/** The heavy blow and the ultimate. The feathers that are thrown are shots, see `shots.ts`. */
export class SoulFx {
  readonly lasting = false;
  private readonly under: Ink;
  private readonly over: Ink;
  private readonly calm = useUi.getState().reducedMotion;
  /** Everybody stays where they are for it, and so does what they called up. */
  private readonly at: Spot;

  /** Null for a blow that leaves nothing of this kind. */
  static for(scene: Phaser.Scene, act: SoulAct, start: number, at: Spot): SoulFx | null {
    return LASTS[act] ? new SoulFx(scene, act, start, at) : null;
  }
  private constructor(
    scene: Phaser.Scene,
    private readonly act: SoulAct,
    private start: number,
    { x, y }: Spot,
  ) {
    this.at = { x, y };
    this.under = scene.add.graphics().setDepth(y - 60);
    this.over = scene.add.graphics().setDepth(y + 60);
  }

  wait(ms: number): void {
    this.start += ms;
  }
  destroy(): void {
    this.under.destroy();
    this.over.destroy();
  }
  update(now: number): boolean {
    const t = now - this.start;
    if (t > LASTS[this.act]! || !this.under.active) {
      this.destroy();
      return false;
    }
    this.under.clear();
    this.over.clear();
    if (this.act === 'ser4') this.gust(t);
    else this.glory(t);
    return true;
  }

  /** The air that six wings push away from them. */
  private gust(t: number) {
    const u = (t - SOUL_BLOWS.ser4.hits[0]! * 1000) / 760;
    if (u < 0 || u >= 1) return;
    const out = 1 - (1 - u) ** 3;
    ring(this.under, this.at, 165 * out, 7 * (1 - u) + 1, PALE, 0.85 * (1 - u));
    ring(this.under, this.at, 128 * out, 3 * (1 - u) + 0.8, SKY, 0.8 * (1 - u));
    if (this.calm) return;
    // Streaks of wind, bent the way they turn.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.2;
      const r = 40 + 120 * out;
      this.under.lineStyle(2.4 * (1 - u) + 0.4, i % 2 ? SKY : PALE, 0.75 * (1 - u)).beginPath();
      for (let k = 0; k <= 6; k++) {
        const [b, d] = [a + k * 0.045, r - k * 4.5];
        const [x, y] = [this.at.x + Math.cos(b) * d, this.at.y + Math.sin(b) * d * 0.58];
        if (k) this.under.lineTo(x, y);
        else this.under.moveTo(x, y);
      }
      this.under.strokePath();
    }
    for (let i = 1; i <= 14; i++) sinking(this.over, this.at, i, u, 150, 30);
  }

  /**
   * Six wings of light go round close to the ground, and with every round blades leave them for all sides. At the end a
   * lance is there in the raised hand; where that goes, the room says.
   */
  private glory(t: number) {
    const { hits } = SOUL_BLOWS.ser5;
    const [first, last] = [hits[0]! * 1000, hits.at(-1)! * 1000];
    const [from, to] = [first - 220, hits.at(-2)! * 1000 + 140];
    const { x, y } = this.at;
    const middle = { x, y: y - 30 };
    const there = swell((t - from + 120) / (to - from + 420), 0.2);
    if (there > 0) {
      const a = Math.min(1, there * 1.8);
      const u = clamp((t - from) / (to - from));
      const spun = this.calm ? 0.4 : 2 * TAU * u;
      ring(this.under, this.at, 104, 3, GOLD, 0.7 * a);
      ring(this.under, this.at, 84, 1.4, PALE, 0.7 * a);
      // Three wings of light, broad where they lead and drawn out thin behind.
      for (let k = 0; k < 3; k++) {
        const lead = spun + (k * TAU) / 3;
        for (const [wide, tone, alpha] of [
          [1, SKY, 0.4],
          [0.62, PALE, 0.75],
          [0.2, GOLD, 0.9],
        ] as const) {
          const g = Math.sin(lead - 0.5) < 0 ? this.under : this.over;
          const edge = (inner: boolean) =>
            Array.from({ length: 13 }, (_, i) => {
              const b = lead - (i / 12) * 1.5;
              const r = 126 - (inner ? 74 * wide * (1 - i / 12) ** 0.8 : 0);
              return { x: middle.x + Math.cos(b) * r, y: middle.y + 14 + Math.sin(b) * r * 0.52 };
            });
          g.fillStyle(tone, alpha * a);
          g.fillPoints([...edge(false), ...edge(true).reverse()] as Phaser.Math.Vector2[], true);
        }
      }
    }
    hits.slice(0, -1).forEach((hit, wave) => {
      const u = (t - hit * 1000) / BLADES_MS;
      if (u < 0 || u >= 1) return;
      const out = 1 - (1 - u) ** 2;
      ring(this.under, this.at, BLADES_REACH * out, 7 * (1 - u) + 1, wave % 2 ? GOLD : PALE, 0.9 * (1 - u));
      if (this.calm) return;
      for (let i = 0; i < BLADES; i++) {
        // Curved, as whatever leaves a wheel is.
        const a = ((i + (wave % 2) / 2) / BLADES) * TAU + out * 0.5;
        const d = 60 + (BLADES_REACH - 60) * out;
        const p = { x: middle.x + Math.cos(a) * d, y: middle.y + Math.sin(a) * d * 0.62 };
        const way = Math.atan2(Math.sin(a + 0.45) * 0.62, Math.cos(a + 0.45));
        const tail = { x: p.x - Math.cos(way) * 44, y: p.y - Math.sin(way) * 44 };
        this.over.lineStyle(3, SKY, 0.4 * (1 - u)).lineBetween(tail.x, tail.y, p.x, p.y);
        drawFeather(this.over, p, way, 38, Math.min(1, 2.4 * (1 - u)));
      }
    });
    // Light runs together over its hand.
    const grows = clamp((t - to) / (last - to));
    if (t < last && grows > 0) {
      const p = { x: x - 6, y: y - 108 };
      const long = 74 * grows;
      this.over
        .lineStyle(9, DEEP, 0.5 * grows)
        .lineBetween(p.x - long / 2, p.y - long * 0.3, p.x + long / 2, p.y + long * 0.3);
      this.over
        .lineStyle(4, PALE, grows)
        .lineBetween(p.x - long / 2, p.y - long * 0.3, p.x + long / 2, p.y + long * 0.3);
      if (!this.calm)
        for (let i = 0; i < 10; i++) {
          const b = i * 0.628 + t / 160;
          const d = 46 * (1 - grows) + 5;
          this.over.fillStyle(i % 2 ? GOLD : PALE, 0.9);
          this.over.fillRect(p.x + Math.cos(b) * d - 1.5, p.y + Math.sin(b) * d - 1.5, 3, 3);
        }
    }
    if (this.calm) return;
    for (let i = 1; i <= 16; i++)
      sinking(this.over, this.at, i, clamp((t - first + i * 30) / 1900), 190, 150);
  }
}

/** The gate of heaven stands over the hall, and it rains feathers on everybody in it. */
export function heavensGate(scene: Phaser.Scene, at: Spot, foes: () => readonly Spot[]): void {
  const calm = useUi.getState().reducedMotion;
  const { hits } = SOUL_BLOWS.ser6;
  const long = 3300;
  const { worldView: v } = scene.cameras.main;
  const gate = { x: at.x, y: Math.max(v.y + 150, at.y - 190) };
  play2(scene, long, (u, under, over) => {
    const t = (u * long) / 1000;
    under.setDepth(at.y - 8);
    over.setDepth(1400);
    const there = Math.min(1, u * 5) * (1 - clamp((u - 0.78) / 0.22));
    const { worldView: w } = scene.cameras.main;
    under.fillStyle(0x0b1a2b, 0.5 * there).fillRect(w.x - 40, w.y - 40, w.width + 80, w.height + 80);
    const open = clamp((t - 0.35) / 0.75);
    // Light falls out of the gate as it opens, wider and wider.
    for (const [wide, tone, a] of [
      [1.7, SKY, 0.1],
      [1, SKY, 0.16],
      [0.45, PALE, 0.3],
    ] as const) {
      const [top, foot] = [58 * open * wide, 360 * open * wide];
      under.fillStyle(tone, a * there);
      under.fillPoints(
        [
          { x: gate.x - top, y: gate.y },
          { x: gate.x + top, y: gate.y },
          { x: gate.x + foot, y: gate.y + 560 },
          { x: gate.x - foot, y: gate.y + 560 },
        ] as Phaser.Math.Vector2[],
        true,
      );
    }
    // Two wings of a door, an arch, and rays behind it.
    if (!calm)
      for (let i = 0; i < 18; i++) {
        const a = Math.PI + (i / 17) * Math.PI;
        const r = 128 + (i % 2) * 34 + 6 * Math.sin(t * 3 + i);
        under.lineStyle(i % 2 ? 5 : 3, i % 2 ? GOLD : PALE, 0.5 * there);
        under.lineBetween(
          gate.x + Math.cos(a) * 96,
          gate.y - 44 + Math.sin(a) * 96,
          gate.x + Math.cos(a) * r,
          gate.y - 44 + Math.sin(a) * r,
        );
      }
    under
      .lineStyle(10, GOLD, there)
      .beginPath()
      .arc(gate.x, gate.y - 44, 82, Math.PI, 0)
      .strokePath();
    under
      .lineStyle(3, PALE, there)
      .beginPath()
      .arc(gate.x, gate.y - 44, 82, Math.PI, 0)
      .strokePath();
    for (const side of [-1, 1]) {
      under.fillStyle(GOLD, there).fillRect(gate.x + side * 82 - 6, gate.y - 46, 12, 62);
      under.fillStyle(PALE, there).fillRect(gate.x + side * 82 - 2, gate.y - 46, 4, 62);
      const leaf = 78 * (1 - 0.82 * open);
      under.fillStyle(SKY, 0.85 * there);
      under.fillRect(side < 0 ? gate.x - 78 : gate.x + 78 - leaf, gate.y - 60, leaf, 76);
    }
    wings(under, { x: gate.x, y: gate.y - 62 }, 200, open, 0.55 * there);
    if (calm) return;
    // Everywhere at once.
    for (let i = 0; i < 90; i++) {
      const start = 0.95 + ((i * 0.618) % 1) * 1.5;
      const s = clamp((t - start) / 0.42);
      if (s <= 0 || s >= 1) continue;
      const x = w.x + ((i * 0.7548) % 1) * w.width;
      const y = w.y + (((i * 0.5698) % 1) * 0.9 + 0.1) * w.height;
      const p = { x: x + 90 * (1 - s), y: y - 420 * (1 - s) };
      over.lineStyle(2, SKY, 0.35).lineBetween(p.x, p.y, p.x + 14, p.y - 64);
      drawFeather(over, p, Math.PI - 1.36, 24);
    }
    // And one for everybody who is meant.
    for (const [i, hit] of hits.entries()) {
      const s = (t - hit + 0.16) / 0.16;
      const after = clamp((t - hit) / 0.4);
      if (s <= 0 || after >= 1) continue;
      for (const f of foes()) {
        const d = clamp(s) ** 2;
        const p = { x: f.x + 60 * (1 - d) + (i - 1) * 9, y: f.y - 26 - 320 * (1 - d) };
        over.lineStyle(5, SKY, 0.5 * (1 - after)).lineBetween(p.x, p.y, p.x + 22, p.y - 120);
        drawFeather(over, p, Math.PI - 1.36, 44, 1 - after);
        if (after > 0) ring(over, f, 46 * Math.sqrt(after), 4 * (1 - after), i % 2 ? GOLD : PALE, 1 - after);
      }
    }
  });
}
