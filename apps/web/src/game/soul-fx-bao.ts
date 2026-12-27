/** What the bun leaves in the air: steam, flour, a bamboo steamer, and another bun, much larger. */
import { SOUL_BLOWS } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import { clamp, play2, ring, stage, swell, TAU, type Ink, type Spot } from './soul-fx';

const [STEAM, DOUGH, CRUST, BROWN, INK, RED, GOLD] = [
  0xfffaf0, 0xf3d9ab, 0xd9ad70, 0x9c6a3c, 0x3a2016, 0xd23a2c, 0xf6b83a,
];

/** A puff of steam: three circles that lean on one another. */
function puff(g: Ink, x: number, y: number, r: number, alpha: number) {
  if (alpha <= 0.01) return;
  g.fillStyle(0xe6d3bd, alpha * 0.5).fillCircle(x + r * 0.15, y + r * 0.2, r);
  g.fillStyle(STEAM, alpha).fillCircle(x, y, r * 0.86);
  g.fillCircle(x - r * 0.62, y + r * 0.22, r * 0.55).fillCircle(x + r * 0.6, y + r * 0.12, r * 0.6);
}
/** Steam that breaks out all round and rises. `u` from 0 to 1. */
function burst(g: Ink, at: Spot, u: number, far: number, n: number, size: number) {
  const out = 1 - (1 - u) ** 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.399;
    const d = far * out * (0.45 + 0.55 * ((i * 0.618) % 1));
    puff(
      g,
      at.x + Math.cos(a) * d,
      at.y + Math.sin(a) * d * 0.58 - 70 * u * u,
      size * (0.55 + 0.75 * u) * (0.7 + 0.3 * ((i * 0.37) % 1)),
      0.85 * (1 - u) ** 1.2,
    );
  }
}
/** The ground gives way: a ring, cracks, and flour. */
export function thud(scene: Phaser.Scene, at: Spot, far: number): void {
  const calm = useUi.getState().reducedMotion;
  const p = { x: at.x, y: at.y };
  play2(scene, 620, (u, under, over) => {
    under.setDepth(p.y - 4);
    over.setDepth(p.y + 24);
    const out = 1 - (1 - u) ** 3;
    ring(under, p, far * out, 9 * (1 - u) + 1, DOUGH, 0.95 * (1 - u));
    ring(under, p, far * 0.76 * out, 4 * (1 - u) + 1, STEAM, 0.9 * (1 - u));
    if (calm) return;
    under.lineStyle(3.2 * (1 - u) + 0.4, INK, 0.75 * (1 - u));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.2;
      const at1 = (r: number, b: number) => ({
        x: p.x + Math.cos(a + b) * r,
        y: p.y + Math.sin(a + b) * r * 0.58,
      });
      const [q, s, e] = [at1(far * 0.12, 0), at1(far * 0.34 * out, 0.12), at1(far * 0.58 * out, -0.04)];
      under.lineBetween(q.x, q.y, s.x, s.y).lineBetween(s.x, s.y, e.x, e.y);
    }
    burst(over, p, u, far * 0.8, 12, 15);
  });
}
/** The flat of a hand goes by. */
export function slap(scene: Phaser.Scene, at: Spot, angle: number, from: number): void {
  if (useUi.getState().reducedMotion) return;
  const p = { x: at.x, y: at.y - 34 };
  play2(scene, 260, (u, _under, over) => {
    over.setDepth(at.y + 40);
    for (let k = 0; k < 4; k++) {
      over.lineStyle((12 - k * 2.6) * (1 - u), [CRUST, DOUGH, STEAM, STEAM][k]!, 0.85 * (1 - u)).beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = angle + from * (1.1 - (2.1 * i * Math.min(1, u * 2.4)) / 10);
        const r = 88 - k * 5;
        const [x, y] = [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.66];
        if (i) over.lineTo(x, y);
        else over.moveTo(x, y);
      }
      over.strokePath();
    }
  });
}
/** All that steam at last. `share` is how full it was. */
export function vent(scene: Phaser.Scene, at: Spot, share: number): void {
  const calm = useUi.getState().reducedMotion;
  const p = { x: at.x, y: at.y };
  const far = 120 + 90 * share;
  play2(scene, 820, (u, under, over) => {
    under.setDepth(p.y - 4);
    over.setDepth(p.y + 60);
    const out = 1 - (1 - u) ** 3;
    ring(under, p, far * out, (6 + 10 * share) * (1 - u) + 1, STEAM, 1 - u);
    ring(under, p, far * 0.7 * out, 5 * (1 - u) + 1, GOLD, 0.9 * (1 - u));
    if (calm) return;
    burst(over, { x: p.x, y: p.y - 20 }, u, far, Math.round(14 + 22 * share), 17 + 15 * share);
    // Straight up, like a kettle.
    const up = clamp(u / 0.5);
    for (let i = 0; i < 6; i++)
      puff(
        over,
        p.x + (i % 2 ? 9 : -9) * up,
        p.y - 60 - (40 + i * 24) * up,
        (9 + i * 3) * (0.6 + share),
        (1 - up) * 0.8,
      );
  });
}

/** One bun, as wide as `r` says, `squash` flatter than it should be, with its face to whoever looks. */
function drawBun(g: Ink, { x, y }: Spot, r: number, squash: number, alpha = 1) {
  const [w, h] = [r * (1 + 0.55 * squash), r * 0.84 * (1 - squash)];
  const cy = y - h;
  g.fillStyle(INK, alpha).fillEllipse(x, cy, w * 2 + r * 0.07, h * 2 + r * 0.07);
  g.fillStyle(CRUST, alpha).fillEllipse(x, cy, w * 2, h * 2);
  g.fillStyle(DOUGH, alpha).fillEllipse(x - w * 0.04, cy - h * 0.07, w * 1.88, h * 1.84);
  g.fillStyle(0xfbe9c6, alpha).fillEllipse(x - w * 0.22, cy - h * 0.36, w * 1.05, h * 0.86);
  // Pleats, all to the knot on top.
  const knot = { x, y: cy - h * 0.84 };
  g.lineStyle(Math.max(2, r * 0.032), CRUST, alpha);
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.06 + (0.88 * i) / 8);
    const e = { x: x - Math.cos(a) * w * 0.82, y: cy - h * 0.62 + Math.sin(a) * h * 0.36 };
    const m = { x: (knot.x + e.x) / 2 + Math.cos(a) * w * 0.1, y: (knot.y + e.y) / 2 - h * 0.08 };
    g.lineBetween(knot.x, knot.y, m.x, m.y).lineBetween(m.x, m.y, e.x, e.y);
  }
  g.fillStyle(CRUST, alpha).fillEllipse(knot.x, knot.y, w * 0.34, h * 0.2);
  // The same worried face.
  g.fillStyle(INK, alpha);
  for (const s of [-1, 1]) {
    g.fillEllipse(x + s * w * 0.36, cy + h * 0.2, w * 0.15, h * 0.2);
    g.fillRect(x + s * w * 0.36 - w * 0.11, cy - h * 0.03, w * 0.22, h * 0.07);
  }
  g.fillEllipse(x, cy + h * 0.46, w * 0.34, h * 0.17);
}

/** A steamer of bamboo comes down, the lid flies off, and there it is. */
export function baoArrives(scene: Phaser.Scene, at: () => Spot | undefined, own: boolean): void {
  const calm = useUi.getState().reducedMotion;
  const long = 1600;
  const [lands, opens] = [0.22, 0.49];
  const dark = own && !calm ? stage(scene, long, 0x1c0f08, 0.6) : null;
  play2(scene, long, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 4);
    over.setDepth(p.y + 40);
    dark?.(u, p.y - 6);
    const after = clamp((u - opens) / (1 - opens));
    const shut = u < opens + 0.03;
    if (!calm && u < 0.72) {
      const down = clamp(u / lands);
      const high = 420 * (1 - down * down);
      // It cannot keep the lid on much longer.
      const rattle =
        u > lands + 0.06 && shut ? Math.sin(u * 190) * 3 * clamp((u - lands) / (opens - lands)) : 0;
      const fade = 1 - clamp((u - 0.56) / 0.16);
      const y = p.y - high + 4;
      const x = p.x + rattle;
      const g = shut ? over : under;
      for (const [k, tone] of [
        [0, BROWN],
        [1, 0xc9975a],
      ] as const) {
        g.fillStyle(INK, fade)
          .fillEllipse(x, y, 122, 64)
          .fillRect(x - 61, y - 46, 122, 46);
        g.fillStyle(tone, fade).fillEllipse(x, y, 116 - k * 8, 58 - k * 6);
        g.fillRect(x - 58 + k * 4, y - 46, 116 - k * 8, 46);
      }
      g.lineStyle(3, BROWN, fade);
      for (const band of [8, 34])
        g.beginPath()
          .arc(x, y - band - 34, 62, 0.98, Math.PI - 0.98)
          .strokePath();
      for (let i = -4; i <= 4; i++)
        g.lineBetween(x + i * 12.6, y - 46 + 4, x + i * 12.6, y + 22 - Math.abs(i) * 3.4);
      // The lid: on, and then a long way up.
      const fly = clamp((u - opens) / 0.2);
      const [lx, ly] = [x + 130 * fly, y - 50 - 300 * fly + 130 * fly * fly];
      over.fillStyle(INK, 1 - fly * 0.6).fillEllipse(lx, ly, 128, 52);
      over.fillStyle(0xd9ad70, 1 - fly * 0.6).fillEllipse(lx, ly - 2, 120, 45);
      over.fillStyle(0xeac88f, 1 - fly * 0.6).fillEllipse(lx - 8, ly - 8, 84, 26);
      over.fillStyle(BROWN, 1 - fly * 0.6).fillEllipse(lx, ly - 13, 20, 12);
      if (u > lands && shut)
        for (let i = 0; i < 8; i++) {
          const v = (u * 6 + i / 8) % 1;
          puff(over, p.x + (i % 2 ? 1 : -1) * (58 + 26 * v), p.y - 46 - 22 * v, 5 + 9 * v, 0.7 * (1 - v));
        }
    }
    const hit = clamp((u - lands) / 0.24);
    if (hit > 0 && hit < 1) ring(under, p, 60 + 60 * hit, 6 * (1 - hit), DOUGH, 1 - hit);
    if (after > 0) {
      const out = 1 - (1 - after) ** 3;
      ring(under, p, 175 * out, 10 * (1 - after) + 1, STEAM, 1 - after);
      ring(under, p, 140 * out, 4, GOLD, 0.9 * (1 - after));
      if (!calm) burst(over, { x: p.x, y: p.y - 26 }, after, 190, 34, 30);
    }
    // Rays, as behind anything freshly made.
    if (after > 0 && !calm) {
      const light = swell(after, 0.2);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + after * 0.5;
        under.fillStyle(i % 2 ? GOLD : RED, 0.42 * light);
        under.fillTriangle(
          p.x,
          p.y - 40,
          p.x + Math.cos(a - 0.09) * 210,
          p.y - 40 + Math.sin(a - 0.09) * 210,
          p.x + Math.cos(a + 0.09) * 210,
          p.y - 40 + Math.sin(a + 0.09) * 210,
        );
      }
    }
  });
}
export function baoLeaves(scene: Phaser.Scene, at: () => Spot | undefined): void {
  play2(scene, 800, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 2);
    over.setDepth(p.y + 40);
    ring(under, p, 20 + 80 * Math.sqrt(u), 4 * (1 - u), STEAM, 1 - u);
    if (!useUi.getState().reducedMotion) burst(over, { x: p.x, y: p.y - 22 }, u, 80, 16, 20);
  });
}
/** A bite out of itself, and crumbs. */
export function bite(scene: Phaser.Scene, at: () => Spot | undefined): void {
  play2(scene, 700, (u, under, over) => {
    const p = at();
    if (!p) return;
    under.setDepth(p.y - 2);
    over.setDepth(p.y + 50);
    ring(under, p, 24 + 60 * Math.sqrt(u), 5 * (1 - u), 0x86efac, 1 - u);
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI * (0.1 + 0.8 * ((i * 0.618) % 1));
      const d = 62 * Math.sqrt(u);
      over.fillStyle(i % 3 ? DOUGH : CRUST, 1 - u);
      over.fillCircle(p.x + Math.cos(a) * d, p.y - 44 + Math.sin(a) * d + 70 * u * u, 3 + (i % 3));
    }
  });
}
/** Dust behind something that rolls. */
export function rolls(scene: Phaser.Scene, from: Spot, to: Spot): void {
  if (useUi.getState().reducedMotion) return;
  play2(scene, 760, (u, _under, over) => {
    over.setDepth(Math.max(from.y, to.y) + 6);
    for (let i = 0; i < 9; i++) {
      const v = i / 8;
      const since = clamp((u - v * 0.5) / 0.5);
      if (!since || since >= 1) continue;
      puff(
        over,
        from.x + (to.x - from.x) * v + (i % 2 ? 7 : -7),
        from.y + (to.y - from.y) * v - 6 - 16 * since,
        8 + 12 * since,
        0.75 * (1 - since),
      );
    }
  });
}

/** The shadow comes first, then what throws it: a bun as wide as half the hall. */
export function greatBun(scene: Phaser.Scene, at: Spot): void {
  const calm = useUi.getState().reducedMotion;
  const hit = SOUL_BLOWS.bao6.hits[0]! * 1000;
  const long = hit + 1500;
  const { worldView: v } = scene.cameras.main;
  // Over the middle of what is seen, but never far from whoever called it.
  const p = { x: (v.centerX + at.x) / 2, y: (v.centerY + 90 + at.y) / 2 };
  const size = 225;
  play2(scene, long, (u, under, over) => {
    const t = u * long;
    under.setDepth(3);
    over.setDepth(1300);
    const { worldView: w } = scene.cameras.main;
    const there = Math.min(1, t / 400) * (1 - clamp((t - hit - 700) / 700));
    under.fillStyle(0x1c0f08, 0.42 * there).fillRect(w.x - 40, w.y - 40, w.width + 80, w.height + 80);
    const near = clamp((t - 350) / (hit - 350));
    if (t < hit) {
      under
        .fillStyle(0x0c0503, 0.25 + 0.4 * near)
        .fillEllipse(p.x, p.y, size * 2.2 * near, size * 1.15 * near);
      ring(under, p, size * (1.6 - 0.5 * near), 3, RED, 0.8 * near);
    }
    const fall = clamp((t - hit + 420) / 420);
    if (fall <= 0) return;
    const since = (t - hit) / 1000;
    if (since < 0) {
      drawBun(over, { x: p.x, y: p.y + size * 0.3 - 900 * (1 - fall * fall) }, size, -0.08);
      return;
    }
    const squash = 0.34 * Math.exp(-since * 5) * Math.cos(since * 17);
    const fade = 1 - clamp((since - 0.55) / 0.5);
    if (fade > 0) drawBun(over, { x: p.x, y: p.y + size * 0.3 }, size, squash, fade);
    const s = clamp(since / 1.1);
    const out = 1 - (1 - s) ** 3;
    for (const [r, wide, tone] of [
      [900, 26, STEAM],
      [680, 14, DOUGH],
      [430, 8, GOLD],
    ] as const)
      ring(under, p, r * out, wide * (1 - s) + 1, tone, 1 - s);
    if (calm) return;
    burst(over, { x: p.x, y: p.y + 20 }, s, 560, 46, 48);
  });
}

/** Warm from the inside: steam rises from it, more the fuller it is. */
export class BaoAura {
  private readonly under: Ink;
  private readonly over: Ink;
  constructor(scene: Phaser.Scene) {
    this.under = scene.add.graphics();
    this.over = scene.add.graphics();
  }
  update(time: number, { x, y }: Spot, _moving: boolean, share: number): void {
    const { under, over } = this;
    under.clear().setDepth(y - 1.5);
    over.clear().setDepth(y + 12);
    const hot = 0.25 + 0.75 * share;
    under.fillStyle(share > 0.98 ? RED : GOLD, 0.1 + 0.14 * share).fillEllipse(x, y, 104, 60);
    ring(under, { x, y }, 44, 2, GOLD, 0.7);
    // How full it is, all the way round.
    if (share > 0.02) {
      under.lineStyle(5, share > 0.98 ? RED : GOLD, 0.95).beginPath();
      const n = Math.max(2, Math.round(40 * share));
      for (let i = 0; i <= n; i++) {
        const a = -Math.PI / 2 + (i / 40) * TAU;
        const [px, py] = [x + Math.cos(a) * 50, y + Math.sin(a) * 29];
        if (i) under.lineTo(px, py);
        else under.moveTo(px, py);
      }
      under.strokePath();
    }
    if (useUi.getState().reducedMotion) return;
    const n = Math.round(3 + 9 * share);
    for (let i = 0; i < n; i++) {
      const v = (time / (1500 - 700 * share) + i / n) % 1;
      puff(
        over,
        x + Math.sin(i * 2.4 + v * 3) * (16 + 10 * v),
        y - 84 - 56 * v,
        (4 + 9 * v) * (0.7 + 0.6 * hot),
        0.62 * hot * Math.sin(Math.PI * v),
      );
    }
  }
  destroy(): void {
    this.under.destroy();
    this.over.destroy();
  }
}
