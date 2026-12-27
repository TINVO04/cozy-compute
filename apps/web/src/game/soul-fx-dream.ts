/** What the sleeper leaves in the air: stars, bubbles, a moon, and the shadows of its own fists. */
import { DREAM, SOUL_BLOWS } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import { clamp, play2, ring, stage, TAU, type Ink, type Spot } from './soul-fx';

const [ROSE, VIOLET, MOON, NIGHT, WHITE] = [0xf9a8d4, 0xb79cf5, 0xfff0b8, 0x2a1650, 0xffffff];

function star(g: Ink, x: number, y: number, r: number, tone: number, alpha: number) {
  if (alpha <= 0.01) return;
  g.fillStyle(tone, alpha);
  g.fillTriangle(x - r, y, x, y - r * 0.24, x, y + r * 0.24).fillTriangle(
    x + r,
    y,
    x,
    y - r * 0.24,
    x,
    y + r * 0.24,
  );
  g.fillTriangle(x, y - r, x - r * 0.24, y, x + r * 0.24, y).fillTriangle(
    x,
    y + r,
    x - r * 0.24,
    y,
    x + r * 0.24,
    y,
  );
}
/** The letter everybody knows from sleepers. */
function zed(g: Ink, x: number, y: number, s: number, alpha: number) {
  if (alpha <= 0.01) return;
  for (const [wide, tone] of [
    [0.42, NIGHT],
    [0.2, WHITE],
  ] as const) {
    g.lineStyle(s * wide, tone, alpha).beginPath();
    g.moveTo(x - s / 2, y - s / 2);
    g.lineTo(x + s / 2, y - s / 2);
    g.lineTo(x - s / 2, y + s / 2);
    g.lineTo(x + s / 2, y + s / 2);
    g.strokePath();
  }
}
function cloud(g: Ink, x: number, y: number, r: number, tone: number, alpha: number) {
  g.fillStyle(tone, alpha);
  g.fillCircle(x, y, r)
    .fillCircle(x - r * 0.95, y + r * 0.28, r * 0.68)
    .fillCircle(x + r, y + r * 0.22, r * 0.74);
  g.fillRect(x - r * 1.5, y + r * 0.3, r * 3.05, r * 0.66);
}
function moon(g: Ink, x: number, y: number, r: number, alpha: number) {
  g.fillStyle(MOON, alpha * 0.16).fillCircle(x, y, r * 1.7);
  g.fillStyle(MOON, alpha * 0.2).fillCircle(x, y, r * 1.32);
  // A crescent: out along one circle, and back along another.
  const points: Spot[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = 0.62 + (i / 28) * (TAU - 1.24);
    points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
  }
  const tip = { x: Math.cos(0.62) * r, y: Math.sin(0.62) * r };
  const [middle, inner] = [r * 0.44, Math.hypot(tip.x - r * 0.44, tip.y)];
  const turn = Math.atan2(tip.y, tip.x - middle);
  for (let i = 0; i <= 24; i++) {
    const a = TAU - turn - (i / 24) * (TAU - 2 * turn);
    points.push({ x: x + middle + Math.cos(a) * inner, y: y + Math.sin(a) * inner });
  }
  g.fillStyle(MOON, alpha).fillPoints(points as Phaser.Math.Vector2[], true);
}
/** A bubble with a shine on it. */
function bubble(g: Ink, x: number, y: number, r: number, alpha: number) {
  g.fillStyle(ROSE, 0.13 * alpha).fillCircle(x, y, r);
  g.lineStyle(Math.max(1, r * 0.05), WHITE, 0.85 * alpha).strokeCircle(x, y, r);
  g.lineStyle(Math.max(1, r * 0.09), VIOLET, 0.6 * alpha)
    .beginPath()
    .arc(x, y, r * 0.88, 0.3, 1.5)
    .strokePath();
  g.fillStyle(WHITE, 0.85 * alpha).fillEllipse(x - r * 0.42, y - r * 0.48, r * 0.34, r * 0.2);
}
/** A pane that has burst, `u` from 0 to 1. */
function shards(g: Ink, at: Spot, far: number, n: number, u: number) {
  const out = 1 - (1 - u) ** 2;
  for (let i = 0; i < n; i++) {
    const a = i * 2.399;
    const d = far * out * (0.25 + 0.75 * ((i * 0.618) % 1));
    const [x, y] = [at.x + Math.cos(a) * d, at.y + Math.sin(a) * d * 0.72 + 120 * u * u];
    const [s, b] = [(9 + (i % 5) * 6) * (1 - u * 0.5), a + u * (i % 2 ? 5 : -5)];
    g.fillStyle([ROSE, VIOLET, WHITE, MOON][i % 4]!, 0.92 * (1 - u));
    g.fillTriangle(
      x + Math.cos(b) * s,
      y + Math.sin(b) * s,
      x + Math.cos(b + 2.3) * s * 0.7,
      y + Math.sin(b + 2.3) * s * 0.7,
      x + Math.cos(b - 2.1) * s * 0.55,
      y + Math.sin(b - 2.1) * s * 0.55,
    );
  }
}

/** Night falls, a moon comes up, and somebody steps out of a bubble. */
export function dreamArrives(scene: Phaser.Scene, at: () => Spot | undefined, own: boolean): void {
  const calm = useUi.getState().reducedMotion;
  const [long, pops] = [1600, 0.49];
  const dark = own && !calm ? stage(scene, long, NIGHT, 0.72) : null;
  play2(scene, long, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 4);
    over.setDepth(p.y + 40);
    dark?.(u, p.y - 6);
    const after = clamp((u - pops) / (1 - pops));
    const night = Math.min(1, u * 4) * (1 - clamp((u - 0.74) / 0.26));
    if (!calm) {
      moon(under, p.x + 96, p.y - 150 + 40 * (1 - Math.min(1, u * 3)), 46, night);
      for (let i = 0; i < 26; i++) {
        const [a, d] = [i * 2.399, 90 + 210 * ((i * 0.618) % 1)];
        const blink = 0.55 + 0.45 * Math.sin(u * 22 + i * 1.7);
        star(
          under,
          p.x + Math.cos(a) * d,
          p.y - 70 + Math.sin(a) * d * 0.62,
          4 + (i % 4) * 2.4,
          i % 3 ? WHITE : ROSE,
          night * blink,
        );
      }
      for (const [i, [x, y, r]] of (
        [
          [-130, 12, 25],
          [128, 20, 29],
          [-54, 36, 21],
          [60, 38, 23],
        ] as const
      ).entries())
        cloud(under, p.x + x + (i % 2 ? 24 : -24) * u, p.y + y, r, i % 2 ? VIOLET : ROSE, 0.92 * night);
    }
    if (u < pops) {
      const grow = Math.sin((Math.PI / 2) * clamp(u / 0.32));
      bubble(over, p.x, p.y - 40, 62 * grow + 2.5 * Math.sin(u * 60), 1);
      for (let i = 0; i < 3; i++) {
        const v = (u * 2.6 + i / 3) % 1;
        zed(over, p.x + 50 + 26 * v, p.y - 84 - 52 * v, 9 + 9 * v, Math.sin(Math.PI * v));
      }
    } else {
      const out = 1 - (1 - after) ** 3;
      ring(under, p, 175 * out, 8 * (1 - after) + 1, ROSE, 1 - after);
      ring(under, p, 138 * out, 4, WHITE, 0.9 * (1 - after));
      if (!calm) shards(over, { x: p.x, y: p.y - 40 }, 180, 40, after);
    }
  });
}
export function dreamLeaves(scene: Phaser.Scene, at: () => Spot | undefined): void {
  play2(scene, 800, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 2);
    over.setDepth(p.y + 40);
    ring(under, p, 20 + 80 * Math.sqrt(u), 4 * (1 - u), VIOLET, 1 - u);
    if (!useUi.getState().reducedMotion) shards(over, { x: p.x, y: p.y - 40 }, 90, 20, u);
  });
}
/** Gone here and there again; what stays behind is only a dream. */
export function blinks(scene: Phaser.Scene, from: Spot, to: Spot): void {
  if (useUi.getState().reducedMotion) return;
  play2(scene, 460, (u, _under, over) => {
    over.setDepth(Math.max(from.y, to.y) + 30);
    for (const [k, p] of [from, to].entries()) {
      const v = clamp(u * 1.3 - k * 0.2);
      if (!v || v >= 1) continue;
      bubble(over, p.x, p.y - 36, 12 + 40 * v, 1 - v);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + k;
        star(
          over,
          p.x + Math.cos(a) * 52 * v,
          p.y - 36 + Math.sin(a) * 46 * v,
          8 * (1 - v) + 2,
          i % 2 ? ROSE : WHITE,
          1 - v,
        );
      }
    }
  });
}
/** Where a fist has landed. */
export function pow(scene: Phaser.Scene, at: Spot, big: boolean): void {
  if (useUi.getState().reducedMotion) return;
  const p = { x: at.x, y: at.y };
  const r = big ? 74 : 26;
  play2(scene, big ? 520 : 240, (u, _under, over) => {
    over.setDepth(p.y + 60);
    const points = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.2;
      const d = r * (i % 2 ? 0.46 : 1) * (0.5 + 0.7 * Math.sqrt(u));
      points.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.86 });
    }
    over.fillStyle(ROSE, 0.9 * (1 - u)).fillPoints(points as Phaser.Math.Vector2[], true);
    over.fillStyle(WHITE, 1 - u).fillCircle(p.x, p.y, r * 0.36 * (1 - u));
    if (!big) return;
    // Up it goes.
    over.fillStyle(VIOLET, 0.34 * (1 - u)).fillRect(p.x - 26 * (1 - u), p.y - 230, 52 * (1 - u), 230);
    for (let i = 0; i < 12; i++)
      star(over, p.x + Math.sin(i * 2.1) * 40, p.y - 210 * ((i / 12 + u) % 1), 9, i % 2 ? MOON : ROSE, 1 - u);
  });
}

/** The whole hall is asleep: a sky over it, and a letter over everybody who dreams. Ends by itself, or when they wake. */
export class DreamSky {
  private readonly under: Ink;
  private readonly over: Ink;
  /** The clouds, thin all together and not one by one. */
  private readonly mist: Ink;
  private readonly since: number;
  constructor(
    scene: Phaser.Scene,
    now: number,
    private readonly foes: () => readonly Spot[],
  ) {
    this.since = now + SOUL_BLOWS.dre6.hits[0]! * 1000;
    this.under = scene.add.graphics();
    this.over = scene.add.graphics();
    this.mist = scene.add.graphics();
  }
  /** False once it is over. */
  update(time: number, view: Phaser.Geom.Rectangle): boolean {
    const t = time - this.since;
    const { under, over } = this;
    if (t > DREAM.ms + 400) return false;
    const there = clamp((t + 700) / 700) * (1 - clamp((t - DREAM.ms) / 300));
    const calm = useUi.getState().reducedMotion;
    under.clear().setDepth(2);
    over.clear().setDepth(1200);
    const mist = this.mist
      .clear()
      .setDepth(1190)
      .setAlpha(0.42 * there);
    // On the ground, so that what matters stays easy to see.
    under.fillStyle(NIGHT, 0.5 * there).fillRect(view.x - 40, view.y - 40, view.width + 80, view.height + 80);
    under.fillStyle(ROSE, 0.13 * there).fillRect(view.x - 40, view.y - 40, view.width + 80, view.height + 80);
    moon(under, view.centerX + view.width * 0.24, view.y + view.height * 0.24, 70, 0.9 * there);
    for (let i = 0; i < 46; i++) {
      const blink = calm ? 0.8 : 0.5 + 0.5 * Math.sin(time / 260 + i * 1.9);
      star(
        under,
        view.x + ((i * 0.7548) % 1) * view.width,
        view.y + ((i * 0.5698) % 1) * view.height,
        3.4 + (i % 4) * 2.2,
        i % 4 ? WHITE : ROSE,
        blink * there,
      );
    }
    for (let i = 0; i < 6; i++) {
      const go = calm ? 0 : time / (90 + i * 26);
      const x = view.x - 120 + ((i * 260 + go) % (view.width + 240));
      cloud(mist, x, view.y + 46 + (i % 3) * 34, 30 + (i % 3) * 9, i % 2 ? VIOLET : ROSE, 1);
      cloud(
        mist,
        view.right - (x - view.x),
        view.bottom - 26 - (i % 3) * 20,
        32 + (i % 3) * 8,
        i % 2 ? ROSE : VIOLET,
        1,
      );
    }
    if (t < 0) return true;
    for (const [k, f] of this.foes().entries()) {
      if (calm) {
        zed(over, f.x + 18, f.y - 74, 15, there);
        continue;
      }
      for (let i = 0; i < 3; i++) {
        const v = (time / 1500 + i / 3 + k * 0.21) % 1;
        zed(
          over,
          f.x + 12 + 24 * v + 5 * Math.sin(v * 8),
          f.y - 58 - 46 * v,
          9 + 11 * v,
          Math.sin(Math.PI * v) * there,
        );
      }
    }
    return true;
  }
  destroy(): void {
    this.under.destroy();
    this.over.destroy();
    this.mist.destroy();
  }
}
/** The dream breaks, over everybody who was in it. */
export function wakes(scene: Phaser.Scene, foes: readonly Spot[]): void {
  const calm = useUi.getState().reducedMotion;
  const { worldView: v } = scene.cameras.main;
  const middle = { x: v.centerX, y: v.centerY };
  play2(scene, 1100, (u, under, over) => {
    under.setDepth(3);
    over.setDepth(1350);
    for (const f of foes) {
      ring(under, f, 70 * Math.sqrt(u), 7 * (1 - u) + 1, ROSE, 1 - u);
      if (calm) continue;
      // Cracks first, then everything flies apart.
      const crack = 1 - clamp(u / 0.3);
      over.lineStyle(3, WHITE, crack);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + 0.3;
        over.lineBetween(f.x, f.y - 26, f.x + Math.cos(a) * 60, f.y - 26 + Math.sin(a) * 52);
      }
      shards(over, { x: f.x, y: f.y - 26 }, 110, 12, u);
    }
    if (calm) return;
    shards(over, middle, v.width * 0.62, 90, u);
    over
      .fillStyle(WHITE, 0.34 * (1 - clamp(u / 0.18)))
      .fillRect(v.x - 40, v.y - 40, v.width + 80, v.height + 80);
  });
}

/** Stars and letters about the sleeper, and a small moon for every shadow that waits for the call. */
export class DreamAura {
  private readonly under: Ink;
  private readonly over: Ink;
  constructor(scene: Phaser.Scene) {
    this.under = scene.add.graphics();
    this.over = scene.add.graphics();
  }
  update(time: number, { x, y }: Spot, moving: boolean, share: number): void {
    const { under, over } = this;
    const calm = useUi.getState().reducedMotion;
    under.clear().setDepth(y - 1.5);
    over.clear().setDepth(y + 12);
    under.fillStyle(VIOLET, 0.16).fillEllipse(x, y, 92, 53);
    ring(under, { x, y }, 38, 2, ROSE, 0.8);
    const turn = calm ? 0 : time / 700;
    const n = Math.round(6 * share);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / 6) * TAU;
      const [px, py] = [x + Math.cos(a) * 44, y - 34 + Math.sin(a) * 17];
      const g = Math.sin(a) < 0 ? under : over;
      g.fillStyle(n >= 6 ? MOON : ROSE, 0.3).fillCircle(px, py, 10);
      g.fillStyle(n >= 6 ? MOON : ROSE, 1).fillCircle(px, py, 5.6);
      g.fillStyle(WHITE, 0.95).fillCircle(px - 1.6, py - 1.8, 2);
    }
    if (calm) return;
    if (!moving)
      for (let i = 0; i < 3; i++) {
        const v = (time / 2100 + i / 3) % 1;
        zed(over, x + 12 + 22 * v + 4 * Math.sin(v * 8), y - 84 - 40 * v, 6 + 8 * v, Math.sin(Math.PI * v));
      }
    for (let i = 0; i < 7; i++) {
      const v = (time / 1300 + i / 7) % 1;
      const a = i * 2.4;
      star(over, x + Math.cos(a) * 32, y - 6 - 62 * v, 4.6, i % 2 ? ROSE : MOON, Math.sin(Math.PI * v) * 0.9);
    }
  }
  destroy(): void {
    this.under.destroy();
    this.over.destroy();
  }
}
