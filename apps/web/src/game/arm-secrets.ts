/**
 * The secret techniques of the weapons that are no swords. Like those of the two swords in `sword-fx.ts` each is worked out
 * from the time since the blow began, `t` in ms, so everybody who watches sees the same. When something strikes is in step
 * with `SECRETS` in `@cozy/game-data`, where it hurts. None of them shakes the view.
 */
import type { SwordAct } from '@cozy/game-data';
import type { Cue } from '../lib/sound';
import { clamp, ease, luck, ramp, type Spot, type SwordFx } from './sword-fx';
import { drawThrown } from './thrown';

type Secret = (fx: SwordFx, t: number) => void;

/** Flat on the ground, a circle looks half as high as it is wide. */
const FLAT = 0.5;
const round = (at: Spot, a: number, r: number, high = FLAT): Spot => ({
  x: at.x + Math.cos(a) * r,
  y: at.y + Math.sin(a) * r * high,
});
/** What is drawn in from all sides while the strength gathers. */
function gatherIn(fx: SwordFx, feet: Spot, t: number, strength: number, count = 24): void {
  for (let i = 0; i < count; i++) {
    const own = (t / 850 + luck(i)) % 1;
    const p = round(feet, luck(i + 9) * Math.PI * 2 + own * 2, 100 * (1 - own));
    fx.air.fillStyle(i % 3 ? fx.tones.mid : fx.tones.core, own * strength);
    fx.air.fillRect(Math.round(p.x), Math.round(p.y - 50 * own), 2, 2);
  }
}
/** A star with `arms` points, lying in the picture. */
function star(fx: SwordFx, at: Spot, r: number, turn: number, alpha: number, arms = 4): void {
  for (const [k, tone, a] of [
    [1, fx.tones.far, 0.7],
    [0.7, fx.tones.mid, 0.9],
    [0.4, fx.tones.core, 1],
  ] as const) {
    fx.air.fillStyle(tone, alpha * a).beginPath();
    for (let i = 0; i < arms * 2; i++) {
      const p = round(at, turn + (i / arms) * Math.PI, r * k * (i % 2 ? 0.34 : 1), 1);
      if (i) fx.air.lineTo(p.x, p.y);
      else fx.air.moveTo(p.x, p.y);
    }
    fx.air.closePath().fillPath();
  }
}

/** A crooked bolt from the sky to `to`. It flickers, so its shape changes with `beat`. */
function bolt(fx: SwordFx, from: Spot, to: Spot, beat: number, alpha: number, wide = 1): void {
  const steps = 9;
  const way = Array.from({ length: steps + 1 }, (_, k): Spot => {
    const u = k / steps;
    const off = k && k < steps ? (luck(k * 7 + beat * 13) - 0.5) * 34 * wide : 0;
    return { x: from.x + (to.x - from.x) * u + off, y: from.y + (to.y - from.y) * u };
  });
  for (const [w, tone, a] of [
    [7, fx.tones.far, 0.35],
    [3.4, fx.tones.mid, 0.8],
    [1.4, fx.tones.core, 1],
  ] as const) {
    fx.air.lineStyle(w * wide, tone, alpha * a);
    for (let k = 0; k < steps; k++) fx.air.lineBetween(way[k]!.x, way[k]!.y, way[k + 1]!.x, way[k + 1]!.y);
    // One arm breaks away halfway down.
    const [p, q] = [way[4]!, way[5]!];
    const side = luck(beat) > 0.5 ? 1 : -1;
    fx.air.lineStyle(w * wide * 0.5, tone, alpha * a);
    fx.air.lineBetween(p.x, p.y, q.x + side * 26 * wide, q.y + 10);
  }
}

/** Lôi Đình Cửu Thiên: clouds close in over the raised spear, then nine bolts, three by three. */
const thunder: Secret = (fx, t) => {
  const { feet } = fx.place();
  const gather = ramp(t, 60, 900);
  const fade = 1 - ramp(t, 2450, 3000);
  const sky = feet.y - 178;
  if (gather * fade > 0) {
    fx.circle(feet, 24 + 60 * gather, t / 900, gather * fade * 0.9);
    for (let i = 0; i < 11; i++) {
      const x = feet.x + (i - 5) * 24 * gather + Math.sin(t / 420 + i) * 5;
      const r = (15 + luck(i) * 13) * gather;
      fx.air.fillStyle(fx.tones.dark, 0.72 * gather * fade);
      fx.air.fillEllipse(x, sky + luck(i + 5) * 14, r * 2.5, r * 1.25);
      fx.air.fillStyle(fx.tones.far, 0.3 * gather * fade);
      fx.air.fillEllipse(x + 3, sky + luck(i + 5) * 14 - 5, r * 1.7, r * 0.6);
    }
  }
  if (t < 1750) gatherIn(fx, feet, t, gather);
  // Small sparks feel for the point of the spear.
  if (t > 520 && t < 1450 && Math.floor(t / 90) % 3 !== 0)
    bolt(
      fx,
      { x: feet.x + (luck(Math.floor(t / 90)) - 0.5) * 70, y: sky },
      { x: feet.x + 2, y: feet.y - 104 },
      Math.floor(t / 45),
      0.8,
      0.5,
    );
  for (let i = 0; i < 9; i++) {
    const wave = Math.floor(i / 3);
    const when = 1880 + wave * 200 + (i % 3) * 45;
    const past = t - when;
    if (past < 0 || past > 620) continue;
    const at = round(feet, (i / 9) * Math.PI * 2 * 2 + 0.5, 62 + 40 * wave + luck(i) * 16);
    if (fx.once(`bolt${i}`)) fx.burst(at, 9, 90, t, 50);
    if (past < 230)
      bolt(
        fx,
        { x: at.x + (luck(i + 3) - 0.5) * 60, y: sky + 8 },
        at,
        i + Math.floor(past / 50),
        1 - past / 260,
      );
    fx.ring(at, 8 + 30 * ease(past / 620), 1 - past / 620);
  }
};

function fill(g: SwordFx['air'], points: readonly Spot[], tone: number, alpha: number): void {
  g.fillStyle(tone, alpha).beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath().fillPath();
}
/** A lump of rock, never quite round, with fire in its cracks. */
function stone(
  g: SwordFx['air'],
  at: Spot,
  r: number,
  seed: number,
  turn: number,
  alpha: number,
  tones: SwordFx['tones'],
): void {
  const edge = (k: number, up = 0) =>
    Array.from({ length: 7 }, (_, i) => {
      const p = round(at, turn + (i / 7) * Math.PI * 2, r * k * (0.72 + luck(seed * 7 + i) * 0.42), 0.88);
      return { x: p.x - up, y: p.y - up };
    });
  fill(g, edge(1.22), tones.dark, alpha);
  fill(g, edge(1), 0x6b635e, alpha);
  fill(g, edge(0.62, r * 0.22), 0x98908a, alpha);
  const [a, b, c] = [edge(0.8)[1]!, at, edge(0.8)[4]!];
  g.lineStyle(1.3, tones.mid, alpha);
  g.lineBetween(a.x, a.y, b.x, b.y);
  g.lineBetween(b.x, b.y, c.x, c.y);
}

/** Khai Thiên Phá Thạch: stones rise round the axe, the blow splits the ground ahead and rock stands up along the split. */
const quake: Secret = (fx, t) => {
  const { feet } = fx.place();
  const way = fx.way;
  const gather = ramp(t, 80, 1200);
  const falling = ramp(t, 1700, 1940);
  if (gather > 0 && t < 2000) {
    fx.circle(feet, 22 + 50 * gather, -t / 1600, gather * (1 - falling));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t / 1500;
      const p = round(feet, a, 46 + luck(i) * 26);
      const high = (18 + luck(i + 4) * 52) * gather * (1 - falling) + Math.sin(t / 200 + i) * 3;
      const r = 4 + luck(i + 7) * 5;
      const g = Math.sin(a) < 0 ? fx.behind : fx.air;
      stone(g, { x: p.x, y: p.y - high }, r * 1.25, i, t / 900 + i, gather, fx.tones);
    }
  }
  const past = t - 1950;
  if (past < 0) return;
  const side = { x: -way.y, y: way.x };
  const on = (d: number, off: number): Spot => ({
    x: feet.x + way.x * d + side.x * off,
    y: feet.y + (way.y * d + side.y * off) * (way.x ? 0.62 : 0.8),
  });
  if (fx.once('split')) for (const d of [40, 90, 150]) fx.burst(on(d, 0), 16, 130, t, 80);
  const left = 1 - ramp(past, 700, 1500);
  const open = ease(clamp(past / 220));
  // The split itself, dark with fire at the bottom.
  const reach = 200 * open;
  for (const [w, tone, a] of [
    [15, fx.tones.dark, 0.95],
    [9, fx.tones.far, 0.95],
    [4, fx.tones.core, 0.9],
  ] as const) {
    fx.floor.fillStyle(tone, a * left);
    for (let k = 0; k < 10; k++) {
      const [d0, d1] = [16 + (reach * k) / 10, 16 + (reach * (k + 1)) / 10];
      const bend = (n: number) => (luck(n + 31) - 0.5) * 16;
      const thin = (n: number) => w * (1 - n / 10.5) * 0.5;
      const [p, q, r, s] = [
        on(d0, bend(k) - thin(k)),
        on(d0, bend(k) + thin(k)),
        on(d1, bend(k + 1) + thin(k + 1)),
        on(d1, bend(k + 1) - thin(k + 1)),
      ];
      fx.floor.fillTriangle(p.x, p.y, q.x, q.y, r.x, r.y);
      fx.floor.fillTriangle(p.x, p.y, r.x, r.y, s.x, s.y);
    }
  }
  // Rock on both sides, one after the other, and the second blow when all of it bursts.
  const breaks = ramp(past, 300, 460);
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 2);
    const own = clamp((past - row * 26) / 150);
    if (!own || breaks >= 1) continue;
    const at = on(34 + row * 32, (i % 2 ? 1 : -1) * (15 + luck(i) * 12));
    const h = (26 + luck(i + 3) * 26) * ease(own) * (1 - breaks);
    const w = 8 + luck(i + 6) * 5;
    const lean = (i % 2 ? 1 : -1) * (way.x ? 0 : 5) + way.x * 9;
    // A crag: broad at the foot, a shoulder on one side, a broken tip.
    const k = luck(i + 8) > 0.5 ? 1 : -1;
    const crag = (grow: number): Spot[] =>
      (
        [
          [-w - grow, grow * 0.5],
          [-w * 0.72 - grow, -h * 0.34],
          [-w * 0.3 - grow + lean * 0.6, -h * (k > 0 ? 0.62 : 0.8) - grow],
          [lean - w * 0.12, -h - grow],
          [lean + w * 0.2 + grow, -h * 0.9],
          [w * 0.44 + grow + lean * 0.5, -h * (k > 0 ? 0.7 : 0.5)],
          [w * 0.8 + grow, -h * 0.26],
          [w + grow, grow * 0.5],
        ] as const
      ).map(([x, y]) => ({ x: at.x + x, y: at.y + y }));
    fill(fx.air, crag(1.6), fx.tones.dark, 1);
    const face = crag(0);
    fill(fx.air, face, 0x6b635e, 1);
    // The side towards the light, and a seam that still glows.
    fill(
      fx.air,
      [
        face[0]!,
        face[1]!,
        face[2]!,
        face[3]!,
        { x: at.x - w * 0.1, y: at.y - h * 0.4 },
        { x: at.x - w * 0.25, y: at.y },
      ],
      0x98908a,
      1,
    );
    fx.air.lineStyle(1.4, fx.tones.mid, 0.95);
    fx.air.lineBetween(at.x + w * 0.1, at.y - 1, at.x + w * 0.22, at.y - h * 0.3);
    fx.air.lineBetween(at.x + w * 0.22, at.y - h * 0.3, at.x + lean * 0.5, at.y - h * 0.62);
  }
  if (past > 300 && fx.once('burst'))
    for (const d of [50, 100, 150, 190]) fx.burst(on(d, 0), 14, 150, t, 100);
  for (const [late, d, size] of [
    [0, 30, 70],
    [300, 120, 105],
  ] as const) {
    const k = (past - late) / 560;
    if (k > 0 && k < 1) fx.ring(on(d, 0), 12 + size * ease(k), 1 - k);
  }
};

/** Nguyệt Vũ Liên Hoàn: a moon rises behind the dancer and every turn sends a crescent out. */
const moon: Secret = (fx, t) => {
  const { feet } = fx.place();
  const up = ramp(t, 60, 640);
  const fade = 1 - ramp(t, 2150, 2700);
  const over = { x: feet.x, y: feet.y - 52 - 34 * up };
  if (up * fade > 0) {
    fx.circle(feet, 20 + 52 * up, t / 1100, up * fade * 0.8);
    const g = fx.behind;
    for (const [r, tone, a] of [
      [47, fx.tones.far, 0.25],
      [39, fx.tones.mid, 0.5],
      [35, fx.tones.core, 0.62],
    ] as const) {
      g.fillStyle(tone, a * up * fade);
      g.fillCircle(over.x, over.y, r * (0.4 + 0.6 * up));
    }
    g.fillStyle(fx.tones.mid, 0.5 * up * fade);
    for (const [x, y, r] of [
      [-12, -9, 6],
      [9, 6, 8],
      [13, -14, 4],
    ] as const)
      g.fillCircle(over.x + x * up, over.y + y * up, r * up);
  }
  [270, 510, 780, 1120, 1460, 1900].forEach((when, i) => {
    const last = i === 5;
    const past = t - when + 40;
    const life = last ? 560 : 400;
    if (past < 0 || past > life) return;
    const k = past / life;
    const a = last ? 0 : i * 2.2 + 0.4;
    if (fx.once(`cut${i}`)) fx.burst({ x: feet.x, y: feet.y - 26 }, last ? 26 : 8, last ? 170 : 110, t, 10);
    const from = { x: feet.x, y: feet.y - 24 };
    const r = (last ? 60 : 40) + (last ? 82 : 74) * ease(k);
    // The last one goes out on every side at once.
    for (const turn of last ? [0, Math.PI / 2, Math.PI, -Math.PI / 2] : [a, a + Math.PI])
      crescent(fx, from, r, turn, last ? 0.62 : 0.72, (1 - k) ** 0.7);
  });
};
/** A thin moon of light at `r` from `at`, towards `turn`. */
function crescent(fx: SwordFx, at: Spot, r: number, turn: number, half: number, alpha: number): void {
  const STEPS = 12;
  for (const [deep, tone, a] of [
    [17, fx.tones.far, 0.4],
    [11, fx.tones.mid, 0.75],
    [5, fx.tones.core, 1],
  ] as const) {
    fx.air.fillStyle(tone, alpha * a).beginPath();
    for (let i = 0; i <= STEPS; i++) {
      const p = round(at, turn + (i / STEPS - 0.5) * 2 * half, r, 0.6);
      if (i) fx.air.lineTo(p.x, p.y);
      else fx.air.moveTo(p.x, p.y);
    }
    for (let i = STEPS; i >= 0; i--) {
      const p = round(
        at,
        turn + (i / STEPS - 0.5) * 2 * half,
        r - deep * Math.sin((i / STEPS) * Math.PI),
        0.6,
      );
      fx.air.lineTo(p.x, p.y);
    }
    fx.air.closePath().fillPath();
  }
}

/** How long the golden shell stays once it has opened. */
export const SHELL_MS = 7000;
/** Kim Quy Hộ Thể: plates of gold close over the player, strike out three times and stay as a thin shell. */
const shell: Secret = (fx, t) => {
  const { feet } = fx.place();
  const shut = ramp(t, 500, 980);
  const strong = 1 - ramp(t, 2300, 2700);
  const gone = 1 - ramp(t, 980 + SHELL_MS - 500, 980 + SHELL_MS);
  const alpha = gone * (0.34 + 0.66 * strong);
  if (t < 2700) fx.circle(feet, 22 + 50 * ramp(t, 60, 700), t / 1500, ramp(t, 60, 500) * strong);
  if (t < 900) gatherIn(fx, feet, t, ramp(t, 60, 400));
  const [w, h] = [52, 88];
  const middle = { x: feet.x, y: feet.y - 34 };
  if (shut > 0) {
    fx.air.fillStyle(fx.tones.far, 0.13 * alpha * shut);
    fx.air.fillEllipse(middle.x, middle.y, w * 2, h * 1.28);
    fx.air.lineStyle(2.4, fx.tones.mid, 0.85 * alpha * shut);
    fx.air.strokeEllipse(middle.x, middle.y, w * 2, h * 1.28);
    // Six-sided plates, bent round the shell; they fly in from outside.
    for (let row = -2; row <= 2; row++)
      for (let col = -2; col <= 2; col++) {
        const [u, v] = [(col + (row % 2 ? 0.5 : 0)) / 2.7, row / 2.7];
        if (Math.hypot(u, v) > 0.92) continue;
        const own = ramp(t, 480 + luck(row * 5 + col + 20) * 260, 940);
        const away = 1 + 1.4 * (1 - own);
        const at = {
          x: middle.x + Math.sin(u * 1.5) * w * 0.98 * away,
          y: middle.y + Math.sin(v * 1.5) * h * 0.63 * away,
        };
        const shine = 0.35 + 0.65 * Math.max(0, Math.sin(t / 260 - row * 0.9 + col * 0.5));
        const flat = Math.cos(u * 1.35);
        fx.air.lineStyle(1.5, row || col ? fx.tones.mid : fx.tones.core, own * alpha * (0.45 + 0.55 * shine));
        fx.air.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          const p = { x: at.x + Math.cos(a) * 11.5 * flat, y: at.y + Math.sin(a) * 11.5 };
          if (i) fx.air.lineTo(p.x, p.y);
          else fx.air.moveTo(p.x, p.y);
        }
        fx.air.strokePath();
      }
  }
  [980, 1500, 2050].forEach((when, i) => {
    const past = t - when;
    if (past < 0 || past > 560) return;
    if (fx.once(`push${i}`)) fx.burst(middle, 18, 150, t, 20);
    const k = past / 560;
    fx.ring(feet, 40 + 112 * ease(k), 1 - k);
    fx.ring(feet, 24 + 90 * ease(k), (1 - k) * 0.6);
  });
};

/** Thiên Thạch Tinh Vũ: the sky opens in a wheel of stars, and stars come down out of it. */
const stars: Secret = (fx, t) => {
  const { feet } = fx.place();
  const open = ramp(t, 120, 1100);
  const fade = 1 - ramp(t, 2550, 3000);
  const sky = { x: feet.x, y: feet.y - 172 };
  if (open * fade > 0) {
    fx.circle(feet, 20 + 46 * open, t / 1300, open * fade * 0.8);
    const g = fx.air;
    for (const [k, w, tone] of [
      [1, 2.6, fx.tones.far],
      [0.93, 1.2, fx.tones.core],
      [0.62, 1.6, fx.tones.mid],
    ] as const) {
      g.lineStyle(w, tone, 0.9 * open * fade);
      g.strokeEllipse(sky.x, sky.y, 210 * k * open, 58 * k * open);
    }
    g.fillStyle(fx.tones.dark, 0.5 * open * fade);
    g.fillEllipse(sky.x, sky.y, 190 * open, 50 * open);
    for (let i = 0; i < 12; i++) {
      const p = round(sky, (i / 12) * Math.PI * 2 + t / 900, (i % 2 ? 92 : 58) * open, 0.27);
      star(fx, p, 5 + 2.5 * Math.sin(t / 130 + i * 2), t / 700, open * fade);
    }
  }
  if (t < 1700) gatherIn(fx, feet, t, open);
  const COUNT = 16;
  for (let i = 0; i < COUNT; i++) {
    const lands = 1850 + Math.floor(i / 4) * 200 + (i % 4) * 40;
    const fall = clamp((t - lands + 330) / 330);
    const past = t - lands;
    if (!fall || past > 640) continue;
    const at = round(feet, i * 2.4 + 0.6, 40 + 112 * Math.sqrt(luck(i + 2)), 0.62);
    const from = { x: sky.x + (at.x - sky.x) * 0.45 + 34, y: sky.y };
    if (past < 0) {
      const u = fall * fall;
      const p = { x: from.x + (at.x - from.x) * u, y: from.y + (at.y - from.y) * u };
      const tail = Math.max(0, u - 0.26);
      const q = { x: from.x + (at.x - from.x) * tail, y: from.y + (at.y - from.y) * tail };
      for (const [w, tone, a] of [
        [8, fx.tones.far, 0.35],
        [4, fx.tones.mid, 0.7],
        [1.6, fx.tones.core, 1],
      ] as const) {
        fx.air.lineStyle(w, tone, a);
        fx.air.lineBetween(q.x, q.y, p.x, p.y);
      }
      star(fx, p, 11, t / 90, 1);
      fx.floor.fillStyle(fx.tones.far, 0.22 * fall);
      fx.floor.fillEllipse(at.x, at.y, 40 * fall, 18 * fall);
      continue;
    }
    if (fx.once(`star${i}`)) fx.burst(at, 11, 110, t, 60);
    fx.ring(at, 8 + 32 * ease(past / 640), 1 - past / 640);
    if (past < 240) star(fx, { x: at.x, y: at.y - 6 }, 22 * (1 - past / 240), 0.4, 1 - past / 240);
  }
};

/** Vạn Tiễn Xuyên Vân: one arrow goes up and a rain of them comes down ahead. */
const arrows: Secret = (fx, t) => {
  const { feet } = fx.place();
  const way = fx.way;
  const gather = ramp(t, 200, 900);
  const fade = 1 - ramp(t, 1500, 1800);
  if (gather * fade > 0) fx.circle(feet, 20 + 44 * gather, -t / 1200, gather * fade);
  if (t < 1420) gatherIn(fx, feet, t, gather);
  const lance = (at: Spot, a: number, long: number, alpha: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const [w, tone, k] of [
      [6, fx.tones.far, 0.35],
      [3, fx.tones.mid, 0.8],
      [1.3, fx.tones.core, 1],
    ] as const) {
      fx.air.lineStyle(w, tone, alpha * k);
      fx.air.lineBetween(at.x - c * long, at.y - s * long, at.x, at.y);
    }
    fx.air.fillStyle(fx.tones.core, alpha);
    fx.air.fillTriangle(at.x + c * 7, at.y + s * 7, at.x - s * 4, at.y + c * 4, at.x + s * 4, at.y - c * 4);
  };
  // Up it goes.
  const up = (t - 1450) / 300;
  if (up > 0 && up < 1)
    lance(
      { x: feet.x + way.x * 60 * up, y: feet.y - 78 - 190 * up },
      -Math.PI / 2 + way.x * 0.25,
      46,
      1 - up * 0.5,
    );
  const middle = { x: feet.x + way.x * 150, y: feet.y + way.y * 108 };
  const sky = { x: middle.x, y: middle.y - 188 };
  const open = ramp(t, 1560, 1800) * (1 - ramp(t, 2400, 2700));
  if (open > 0) {
    for (const [k, w, tone] of [
      [1, 2.4, fx.tones.far],
      [0.86, 1.2, fx.tones.core],
      [0.5, 1.6, fx.tones.mid],
    ] as const) {
      fx.air.lineStyle(w, tone, open * 0.9);
      fx.air.strokeEllipse(sky.x, sky.y, 190 * k * open, 50 * k * open);
    }
    fx.floor.fillStyle(fx.tones.far, 0.14 * open);
    fx.floor.fillEllipse(middle.x, middle.y, 240 * open, 130 * open);
  }
  const COUNT = 34;
  for (let i = 0; i < COUNT; i++) {
    const lands = 1840 + (i / COUNT) * 500;
    const past = t - lands;
    if (past < -200 || past > 520) continue;
    const at = round(middle, i * 2.4, 114 * Math.sqrt(luck(i + 11)), 0.54);
    const from = { x: sky.x + (at.x - middle.x) * 0.7, y: sky.y };
    const a = Math.atan2(at.y - from.y, at.x - from.x);
    if (past < 0) {
      const u = 1 + past / 200;
      lance({ x: from.x + (at.x - from.x) * u, y: from.y + (at.y - from.y) * u }, a, 34, 1);
      continue;
    }
    if (i % 3 === 0 && fx.once(`arrow${i}`)) fx.burst(at, 5, 80, t, 40);
    if (i % 3 === 0) fx.ring(at, 5 + 18 * ease(past / 520), 1 - past / 520);
    // It stays in the ground for a moment and fades to light.
    lance(at, a, 22, 1 - past / 520);
  }
};

/** When somebody melts into the dark and when they are back, in ms; between the two only their shadows are seen. */
export const GONE = { from: 430, to: 1480 } as const;
/** When each shadow cuts, in step with `SECRETS` in `@cozy/game-data`; the last time all the cuts open at once. */
export const SHADOWS = [620, 790, 960, 1130, 1300] as const;
export const OPENS = 1560;
/** The corners of the star the shadows leave, seen from the feet of whoever sent them. */
const corner = (feet: Spot, i: number): Spot => {
  const p = round(feet, -Math.PI / 2 + 0.3 + i * 0.8 * Math.PI, 150, 0.56);
  return { x: p.x, y: p.y - 20 };
};
/** From where to where a shadow goes, `u` of the way along. */
export const shadowAt = (feet: Spot, i: number, u: number): Spot => {
  const [a, b] = [corner(feet, i), corner(feet, i + 1)];
  // A little beyond the corners, or the star would look drawn with a ruler.
  const k = -0.08 + 1.16 * u;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
};
/** How far shadow `i` has got: it is halfway, over whoever stands there, as it cuts. */
export const shadowWay = (i: number, t: number): number => clamp((t - SHADOWS[i]! + 75) / 150);

/** A cut in the air: a long thin blade of light, widest in the middle. */
function slit(fx: SwordFx, a: Spot, b: Spot, wide: number, alpha: number): void {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = Math.max(1, Math.hypot(dx, dy));
  const [nx, ny] = [-dy / long, dx / long];
  const mid = { x: a.x + dx * 0.55, y: a.y + dy * 0.55 };
  for (const [k, tone, strength] of [
    [1, fx.tones.far, 0.55],
    [0.6, fx.tones.mid, 0.85],
    [0.26, fx.tones.core, 1],
  ] as const) {
    fx.air.fillStyle(tone, alpha * strength);
    fx.air
      .beginPath()
      .moveTo(a.x, a.y)
      .lineTo(mid.x + nx * wide * k, mid.y + ny * wide * k)
      .lineTo(b.x, b.y)
      .lineTo(mid.x - nx * wide * k, mid.y - ny * wide * k)
      .closePath()
      .fillPath();
  }
}
/** Dark smoke that somebody goes up in, or steps out of. */
function smoke(fx: SwordFx, feet: Spot, past: number, life: number): void {
  if (past < 0 || past > life) return;
  const u = past / life;
  for (let i = 0; i < 16; i++) {
    const a = luck(i + 3) * Math.PI * 2;
    const r = (10 + 34 * luck(i + 11)) * Math.sqrt(u);
    const [x, y] = [feet.x + Math.cos(a) * r, feet.y - 8 - 46 * luck(i + 21) - 16 * u];
    fx.air.fillStyle(i % 4 ? fx.tones.dark : fx.tones.far, 0.75 * (1 - u));
    fx.air.fillCircle(x, y, (11 - 5 * luck(i)) * (1 - 0.45 * u));
  }
}

/** Ảo Ảnh Vô Tung: gone in a puff of dark; five shadows cross each other in a star, and then every cut opens at once. */
const shadows: Secret = (fx, t) => {
  const { feet } = fx.place();
  const dusk = ramp(t, 40, GONE.from);
  const fade = 1 - ramp(t, OPENS + 60, 2150);
  if (dusk * fade > 0) {
    // The light goes out of the ground all around.
    const r = 40 + 125 * ramp(t, 200, 700);
    for (let k = 1; k > 0.3; k -= 0.07) {
      fx.floor.fillStyle(fx.tones.dark, 0.1 * dusk * fade);
      fx.floor.fillEllipse(feet.x, feet.y, r * 2 * k, r * 1.12 * k);
    }
    fx.floor.lineStyle(1.5, fx.tones.mid, 0.55 * dusk * fade);
    fx.floor.strokeEllipse(feet.x, feet.y, r * 2, r * 1.12);
  }
  if (t < GONE.from) gatherIn(fx, feet, t, dusk, 30);
  smoke(fx, feet, t - GONE.from + 40, 420);
  smoke(fx, feet, t - GONE.to + 60, 360);
  if (t > GONE.from && fx.once('gone')) fx.burst({ x: feet.x, y: feet.y - 30 }, 18, 90, t, 20);
  const open = t - OPENS;
  SHADOWS.forEach((when, i) => {
    const way = shadowWay(i, t);
    if (!way || open > 420) return;
    if (t > when && fx.once(`cut${i}`)) fx.burst(shadowAt(feet, i, 0.5), 7, 120, t, 10);
    const [a, b] = [shadowAt(feet, i, 0), shadowAt(feet, i, way)];
    // Fresh it is bright, then a thread that waits.
    const fresh = 1 - ramp(t, when + 40, when + 200);
    if (open < 0) slit(fx, a, b, 1.6 + 6 * fresh, 0.55 + 0.45 * fresh);
    else slit(fx, a, b, 3 + 13 * (1 - open / 420) ** 2 * ramp(open, 0, 40), (1 - open / 420) ** 0.8);
  });
  if (open >= 0 && open < 420) {
    if (fx.once('open')) fx.burst({ x: feet.x, y: feet.y - 20 }, 34, 210, t, 20);
    const u = open / 420;
    fx.air.lineStyle(3 * (1 - u) + 0.5, fx.tones.mid, 1 - u);
    fx.air.strokeEllipse(feet.x, feet.y - 10, (70 + 270 * ease(u)) * 1, (70 + 270 * ease(u)) * 0.56);
  }
};

/** Phong Quyển Tàn Vân: the wheel flies round its master, wider every time, and the wind stands up behind it. */
const storm: Secret = (fx, t) => {
  const { feet } = fx.place();
  const from = 590;
  const u = clamp((t - from) / 1400);
  const strong = ramp(t, from, from + 200) * (1 - ramp(t, 1820, 2250));
  const out = 46 + 128 * Math.sin(Math.min(1, u * 1.18) * Math.PI * 0.5) * (1 - ramp(t, 1760, 2010));
  const turn = -0.6 + u * Math.PI * 2 * 4.2;
  if (t < 560) gatherIn(fx, feet, t, ramp(t, 60, 420));
  if (strong > 0) {
    fx.circle(feet, out, turn * 0.3, strong * 0.55);
    // Four walls of wind, each a little behind the other.
    for (let i = 0; i < 4; i++)
      for (let h = 0; h < 6; h++) {
        const r = out * (0.62 + 0.09 * h);
        const a = turn - i * 1.57 - h * 0.32;
        // Wind bends round him, thick in front and gone at its tail.
        for (let k = 0; k < 9; k++) {
          const [b, c] = [a - k * 0.12, a - (k + 1) * 0.12];
          const [p, q] = [round(feet, b, r), round(feet, c, r)];
          const left = 1 - k / 9;
          const g = Math.sin(b) < 0 ? fx.behind : fx.air;
          g.lineStyle(
            (3.2 - h * 0.35) * left + 0.4,
            h % 2 ? fx.tones.mid : fx.tones.core,
            strong * (0.7 - h * 0.09) * left,
          );
          g.lineBetween(p.x, p.y - h * 15 - k * 0.7, q.x, q.y - h * 15 - (k + 1) * 0.7);
        }
      }
  }
  if (t > from && t < 2010) {
    for (let k = 5; k >= 0; k--) {
      const at = round(feet, turn - k * 0.16, out);
      drawThrown(
        fx.air,
        'boomerang_storm',
        { x: at.x, y: at.y - 24 },
        {
          r: 21 - k * 1.2,
          turn: t / 62 - k * 0.3,
          alpha: (k ? 0.22 - k * 0.035 : 1) * ramp(t, from, from + 60),
        },
      );
    }
  }
  [820, 1080, 1360, 1660].forEach((when, i) => {
    const past = t - when;
    if (past < 0 || past > 420) return;
    if (fx.once(`gust${i}`))
      for (let k = 0; k < 4; k++) fx.burst(round(feet, k * 1.57 + i, 60 + i * 34), 6, 120, t, 40);
    fx.ring(feet, 40 + i * 28 + 60 * ease(past / 420), (1 - past / 420) * 0.8);
  });
};

/** Thiên Ngoại Lưu Tinh: three rings of fire off the whirling ball, and then a star comes down out of the sky. */
const meteor: Secret = (fx, t) => {
  const { feet } = fx.place();
  const way = fx.way;
  const heat = ramp(t, 100, 700) * (1 - ramp(t, 1700, 1900));
  if (heat > 0) {
    fx.circle(feet, 30 + 34 * heat, -t / 700, heat * 0.85);
    for (let i = 0; i < 26; i++) {
      // Fire that is drawn along by the ball.
      const a = t / 88 - i * 0.16;
      const p = round(feet, a, 58 + 10 * heat, 0.42);
      const g = Math.sin(a) < 0 ? fx.behind : fx.air;
      g.fillStyle(i % 3 ? fx.tones.mid : fx.tones.core, heat * (1 - i / 26) * 0.85);
      g.fillCircle(p.x, p.y - 84, 6.5 * (1 - i / 30));
    }
  }
  [640, 1000, 1360].forEach((when, i) => {
    const past = t - when;
    if (past < 0 || past > 460) return;
    if (fx.once(`swing${i}`))
      for (let k = 0; k < 6; k++) fx.burst(round(feet, k * 1.05 + i, 90), 5, 110, t, 50);
    for (const late of [0, 0.18]) {
      const u = clamp(past / 460 - late);
      if (u > 0) fx.ring(feet, 30 + 150 * ease(u), 1 - u);
    }
  });
  const mark = { x: feet.x + way.x * 74, y: feet.y + way.y * 52 };
  const falls = clamp((t - 1420) / 380);
  if (falls > 0 && falls < 1) {
    // Where it will come down, and the star itself, larger the nearer it is.
    fx.floor.fillStyle(fx.tones.dark, 0.35 * falls).fillEllipse(mark.x, mark.y, 150 * falls, 76 * falls);
    const at = { x: mark.x - 130 * (1 - falls) * (way.x || 1), y: mark.y - 20 - 250 * (1 - falls ** 2) };
    for (let i = 9; i >= 1; i--) {
      const back = { x: at.x - i * 13 * (way.x || 1), y: at.y - i * 20 };
      fx.air.fillStyle(i > 5 ? fx.tones.far : i > 2 ? fx.tones.mid : fx.tones.core, 0.62 - i * 0.05);
      fx.air.fillCircle(back.x, back.y, (30 - i * 2.4) * (0.6 + 0.4 * falls));
    }
    stone(fx.air, at, 30 * (0.7 + 0.3 * falls), 5, t / 140, 1, fx.tones);
  }
  const past = t - 1800;
  if (past < 0) return;
  const left = 1 - ramp(past, 700, 1350);
  if (fx.once('falls')) {
    fx.burst(mark, 46, 220, t, 130);
    for (let k = 0; k < 6; k++) fx.burst(round(mark, k * 1.05, 60), 8, 130, t, 80);
  }
  // The hole it leaves, with fire in it.
  for (const [k, tone, a] of [
    [1, fx.tones.dark, 0.85],
    [0.76, fx.tones.far, 0.85],
    [0.42, fx.tones.core, 0.8],
  ] as const)
    fx.floor.fillStyle(tone, a * left).fillEllipse(mark.x, mark.y, 128 * k, 62 * k);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const [p, q] = [round(mark, a, 58), round(mark, a + (luck(i) - 0.5) * 0.5, 82 + luck(i + 4) * 40)];
    fx.floor.lineStyle(3.5, fx.tones.dark, left).lineBetween(p.x, p.y, q.x, q.y);
    fx.floor.lineStyle(1.4, fx.tones.mid, left).lineBetween(p.x, p.y, q.x, q.y);
    // Lumps thrown out of it.
    const fly = clamp(past / 620);
    if (fly < 1) {
      const to = round(mark, a, 40 + 130 * fly);
      stone(
        fx.air,
        { x: to.x, y: to.y - Math.sin(fly * Math.PI) * (50 + 40 * luck(i)) },
        7 + luck(i + 2) * 5,
        i,
        t / 120 + i,
        1 - fly ** 3,
        fx.tones,
      );
    }
  }
  const flash = 1 - clamp(past / 170);
  if (flash > 0) fx.air.fillStyle(fx.tones.core, 0.8 * flash).fillEllipse(mark.x, mark.y - 16, 200, 120);
  for (const late of [0, 150]) {
    const u = clamp((past - late) / 620);
    if (u > 0 && u < 1) fx.ring(mark, 26 + 170 * ease(u), 1 - u);
  }
};

/** Tam Thông Lôi Cổ: the ground is the skin of a drum. Every beat runs outward over it, and the sky answers. */
const drum: Secret = (fx, t) => {
  const { feet } = fx.place();
  const up = ramp(t, 60, 520) * (1 - ramp(t, 2500, 3000));
  const way = fx.way;
  const mark = { x: feet.x + way.x * 30, y: feet.y + way.y * 22 };
  if (up > 0) {
    // The skin, its rim and the nails that hold it.
    fx.floor.fillStyle(fx.tones.dark, 0.5 * up).fillEllipse(feet.x, feet.y, 330 * up, 176 * up);
    for (const [k, w, tone] of [
      [1, 4, fx.tones.far],
      [0.92, 1.6, fx.tones.mid],
      [0.5, 1.2, fx.tones.far],
    ] as const)
      fx.floor.lineStyle(w, tone, 0.8 * up).strokeEllipse(feet.x, feet.y, 330 * k * up, 176 * k * up);
    for (let i = 0; i < 20; i++) {
      const p = round(feet, (i / 20) * Math.PI * 2, 158 * up, 0.533);
      fx.floor.fillStyle(fx.tones.mid, up).fillCircle(p.x, p.y, 2.6);
    }
  }
  if (t < 560) gatherIn(fx, feet, t, ramp(t, 60, 420));
  [600, 1200, 2040].forEach((when, i) => {
    const past = t - when;
    if (past < 0 || past > 760) return;
    const last = i === 2;
    if (fx.once(`beat${i}`)) fx.burst(mark, last ? 34 : 16, last ? 190 : 120, t, 70);
    for (const late of [0, 110, 220]) {
      const u = clamp((past - late) / 480);
      if (u > 0 && u < 1) fx.ring(mark, 14 + (last ? 170 : 130) * ease(u), (1 - u) * (late ? 0.6 : 1));
    }
    const bolts = last ? 8 : 3;
    for (let k = 0; k < bolts; k++) {
      const own = past - 40 - k * (last ? 26 : 40);
      if (own < 0 || own > 230) continue;
      const at = round(feet, (k / bolts) * Math.PI * 2 + i * 0.9, last ? 128 : 84, 0.54);
      if (fx.once(`sky${i}${k}`)) fx.burst(at, 7, 100, t, 50);
      bolt(
        fx,
        { x: at.x + (luck(k + i) - 0.5) * 70, y: at.y - 215 },
        at,
        k * 5 + i + Math.floor(own / 50),
        1 - own / 260,
        last ? 1.1 : 0.8,
      );
    }
  });
};

/** Thanh Xà Quyện Vũ: a snake of green light leaves the lash, winds outward round everybody there, and pulls tight. */
const snake: Secret = (fx, t) => {
  const { feet } = fx.place();
  const fade = 1 - ramp(t, 1640, 2150);
  const grown = ramp(t, 260, 1250);
  const tight = ramp(t, 1380, 1520);
  if (t < 340) gatherIn(fx, feet, t, ramp(t, 40, 260));
  if (grown > 0 && fade > 0) {
    const turns = Math.PI * 2 * 2.3 * grown;
    const head = -0.4 + t / 260;
    const N = 74;
    const body = Array.from({ length: Math.ceil(N * grown) + 1 }, (_, i) => {
      const k = i / N;
      const a = head - k * turns * (1 / Math.max(grown, 0.01));
      const r = (150 - 96 * k) * (0.35 + 0.65 * grown) * (1 - 0.42 * tight);
      const p = round(feet, a, r);
      return { p: { x: p.x, y: p.y - 12 - 7 * Math.sin(i * 0.5 + t / 90) }, front: Math.sin(a) >= 0, k };
    });
    // Tail first, so every coil lies over the one behind it.
    for (let i = body.length - 1; i >= 0; i--) {
      const { p, front, k } = body[i]!;
      const g = front ? fx.air : fx.behind;
      const wide = (12.5 - 8.5 * k) * (1 + 0.25 * tight);
      g.fillStyle(fx.tones.dark, 0.95 * fade).fillCircle(p.x, p.y, wide + 1.8);
      g.fillStyle(i % 4 < 2 ? fx.tones.far : fx.tones.mid, fade).fillCircle(p.x, p.y, wide);
      g.fillStyle(fx.tones.core, 0.75 * fade).fillCircle(p.x - wide * 0.25, p.y - wide * 0.4, wide * 0.32);
    }
    // The head looks where it goes; two fangs, two eyes.
    const [now, next] = [body[0]!.p, body[Math.min(2, body.length - 1)]!.p];
    const a = Math.atan2(now.y - next.y, now.x - next.x);
    const on = (d: number, off: number): Spot => ({
      x: now.x + Math.cos(a) * d - Math.sin(a) * off,
      y: now.y + Math.sin(a) * d + Math.cos(a) * off,
    });
    fill(
      fx.air,
      [on(-8, -14), on(12, -13), on(27, -5), on(27, 5), on(12, 13), on(-8, 14)],
      fx.tones.dark,
      fade,
    );
    fill(
      fx.air,
      [on(-6, -11), on(11, -10), on(24, -3.5), on(24, 3.5), on(11, 10), on(-6, 11)],
      fx.tones.mid,
      fade,
    );
    for (const k of [-1, 1]) {
      const [eye, root, fang] = [on(10, k * 6), on(23, k * 4), on(34, k * 6)];
      fx.air.fillStyle(0xfde047, fade).fillCircle(eye.x, eye.y, 2.8);
      fx.air.lineStyle(2, fx.tones.core, fade).lineBetween(root.x, root.y, fang.x, fang.y);
    }
  }
  [340, 800, 1380, 1500].forEach((when, i) => {
    const past = t - when;
    if (past < 0 || past > 420) return;
    const at = i < 2 ? round(feet, i ? 2.4 : 0.4, 96) : feet;
    if (fx.once(`lash${i}`)) fx.burst({ x: at.x, y: at.y - 16 }, i > 1 ? 24 : 12, i > 1 ? 170 : 110, t, 30);
    if (past < 200)
      star(fx, { x: at.x, y: at.y - 22 }, (i > 1 ? 34 : 22) * (1 - past / 200), i, 1 - past / 200, 5);
    fx.ring(feet, (i > 1 ? 150 : 60) - (i > 1 ? 70 : -70) * ease(past / 420), 1 - past / 420);
  });
};

/** Cực Quang Giáng Thế: curtains of light hang down out of the night, and come to the ground one behind the other. */
const aurora: Secret = (fx, t) => {
  const { feet } = fx.place();
  const open = ramp(t, 250, 1300);
  const fade = 1 - ramp(t, 2350, 2950);
  if (open * fade <= 0) return;
  fx.circle(feet, 26 + 70 * open, t / 1500, open * fade * 0.7);
  if (t < 1450) gatherIn(fx, feet, t, open, 30);
  const COLOURS = [fx.tones.far, fx.tones.mid, 0xe879f9, 0x7dd3fc];
  COLOURS.forEach((tone, i) => {
    // Each hangs over its own strip of ground and comes down at its own time.
    const when = 1500 + i * 240;
    const deep = [-58, 34, -14, 72][i]!;
    const base = feet.y + deep;
    const down = ramp(t, when - 170, when);
    const own = open * (1 - ramp(t, when + 260, when + 700));
    if (own <= 0) return;
    const [wide, STEPS] = [250, 26];
    const g = deep < 0 ? fx.behind : fx.air;
    const line = (k: number) =>
      Math.sin(k * 0.55 + t / 330 + i * 1.7) * 11 + Math.sin(k * 0.23 - t / 510 + i) * 8;
    for (let k = 0; k < STEPS; k++) {
      const [x0, x1] = [feet.x - wide + (k * wide * 2) / STEPS, feet.x - wide + ((k + 1) * wide * 2) / STEPS];
      const [y0, y1] = [base + line(k) * 0.4, base + line(k + 1) * 0.4];
      const hem = 128 * (1 - down);
      const edge = 1 - Math.abs(k / STEPS - 0.5) * 1.75;
      const beam = 0.55 + 0.45 * Math.sin(k * 1.9 + t / 120);
      const alpha = own * Math.max(0, edge) * (0.22 + 0.3 * down) * beam;
      for (const [top, a] of [
        [186, 0.45],
        [120, 0.7],
        [52, 1],
      ] as const) {
        g.fillStyle(tone, alpha * a);
        fill(
          g,
          [
            { x: x0, y: y0 - hem },
            { x: x1, y: y1 - hem },
            { x: x1 + line(k + 1), y: y1 - hem - top },
            { x: x0 + line(k), y: y0 - hem - top },
          ],
          tone,
          alpha * a,
        );
      }
      g.lineStyle(2, fx.tones.core, own * Math.max(0, edge) * 0.75).lineBetween(x0, y0 - hem, x1, y1 - hem);
    }
    const past = t - when;
    if (past < 0 || past > 480) return;
    if (fx.once(`veil${i}`))
      for (let k = 0; k < 7; k++) fx.burst({ x: feet.x - 180 + k * 60, y: base }, 5, 90, t, 70);
    fx.ring({ x: feet.x, y: base }, 40 + 190 * ease(past / 480), (1 - past / 480) * 0.8);
    for (let k = 0; k < 5; k++)
      star(
        fx,
        { x: feet.x - 170 + k * 85 + luck(i * 5 + k) * 30, y: base - 14 - 20 * (past / 480) },
        11 * (1 - past / 480),
        k,
        1 - past / 480,
      );
  });
};

/** What is heard each time a secret technique comes down; the shadows of the dagger see to theirs themselves. */
export const SECRET_CUES: Partial<Record<SwordAct, Cue>> = {
  fla7: 'cave_flame',
  fro8: 'val_ice_break',
  thu6: 'val_shock_blast',
  riu5: 'cave_wrath',
  dao6: 'cyber_slash',
  khi5: 'cave_counter',
  tru5: 'cave_nova',
  cun5: 'cave_orb',
  boo4: 'cave_lash',
  xic4: 'cave_wrath',
  chu4: 'val_shock_blast',
  roi4: 'cave_lash',
  dua5: 'val_ice_wall',
};

/** What is drawn for a secret technique, and when the last of it has faded. */
export const ARM_SECRETS: Partial<Record<SwordAct, { draw: Secret; until: number }>> = {
  thu6: { draw: thunder, until: 3000 },
  riu5: { draw: quake, until: 3450 },
  dao6: { draw: moon, until: 2700 },
  khi5: { draw: shell, until: 980 + SHELL_MS },
  tru5: { draw: stars, until: 3210 },
  cun5: { draw: arrows, until: 2850 },
  gam5: { draw: shadows, until: 2300 },
  boo4: { draw: storm, until: 2300 },
  xic4: { draw: meteor, until: 3200 },
  chu4: { draw: drum, until: 3000 },
  roi4: { draw: snake, until: 2200 },
  dua5: { draw: aurora, until: 3000 },
};
