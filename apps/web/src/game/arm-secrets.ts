/**
 * The secret techniques of the weapons that are no swords. Like those of the two swords in `sword-fx.ts` each is worked out
 * from the time since the blow began, `t` in ms, so everybody who watches sees the same. When something strikes is in step
 * with `SECRETS` in `@cozy/game-data`, where it hurts. None of them shakes the view.
 */
import type { SwordAct } from '@cozy/game-data';
import { clamp, ease, luck, ramp, type Spot, type SwordFx } from './sword-fx';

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
  [740, 960, 1160, 1380, 1600, 1990].forEach((when, i) => {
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

/** What is drawn for a secret technique, and how long after the blow it goes on. */
export const ARM_SECRETS: Partial<Record<SwordAct, { draw: Secret; after: number }>> = {
  thu6: { draw: thunder, after: 400 },
  riu5: { draw: quake, after: 800 },
  dao6: { draw: moon, after: 300 },
  khi5: { draw: shell, after: 980 + SHELL_MS - 2500 },
  tru5: { draw: stars, after: 400 },
  cun5: { draw: arrows, after: 350 },
};
