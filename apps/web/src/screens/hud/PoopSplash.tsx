import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { POOP_PALETTE } from '../../art/poop';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';

/** Screen dots per drawn dot: chunky, like the rest of the town. */
const DOT = 4;
const LASTS = 7600;

interface Splat {
  x: number;
  y: number;
  r: number;
  late: number;
  lobes: number[];
  drips: { at: number; w: number; long: number }[];
  bits: { a: number; far: number; r: number }[];
  corn: { x: number; y: number }[];
}

function makeSplats(w: number, h: number, strength: number, seed: number): Splat[] {
  let s = seed >>> 0 || 7;
  const roll = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const size = Math.min(w, h);
  const count = Math.max(3, Math.round(11 * strength));
  return Array.from({ length: count }, (_, i) => {
    // The first ones land round the edges, so the middle of the screen is never lost for long.
    const a = (i / count) * Math.PI * 2 + roll();
    const far = 0.26 + roll() * 0.24;
    return {
      x: w * (0.5 + Math.cos(a) * far),
      y: h * (0.46 + Math.sin(a) * far),
      r: size * (0.09 + roll() * 0.1) * (0.6 + 0.4 * strength),
      late: i * 34 + roll() * 60,
      lobes: Array.from({ length: 11 }, () => 0.62 + roll() * 0.62),
      drips: Array.from({ length: 3 }, () => ({
        at: (roll() - 0.5) * 1.3,
        w: 0.1 + roll() * 0.12,
        long: 0.7 + roll() * 1.7,
      })),
      bits: Array.from({ length: 9 }, () => ({
        a: roll() * Math.PI * 2,
        far: 1.15 + roll() * 0.9,
        r: 0.05 + roll() * 0.12,
      })),
      corn: Array.from({ length: 3 }, () => ({ x: (roll() - 0.5) * 1.1, y: (roll() - 0.5) * 1.1 })),
    };
  });
}

function paintSplat(g: CanvasRenderingContext2D, p: Splat, t: number) {
  const since = t - p.late;
  if (since < 0) return;
  // Lands too big, springs back, then runs down slowly.
  const pop = since < 90 ? 0.5 + (since / 90) * 0.72 : 1.22 - 0.22 * Math.min(1, (since - 90) / 130);
  const run = Math.max(0, since - 500) / 5200;
  const r = p.r * pop;
  const blob = (grow: number, dx: number, dy: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    const n = p.lobes.length;
    const rim = p.lobes.map((lobe, i) => {
      const [a, k] = [(i / n) * Math.PI * 2, lobe * 1.12 * r * grow];
      return [p.x + dx * r + Math.cos(a) * k, p.y + dy * r + Math.sin(a) * k * 0.86] as const;
    });
    // Curving from middle to middle keeps every bulge round.
    for (let i = 0; i <= n; i++) {
      const [at, next] = [rim[i % n]!, rim[(i + 1) % n]!];
      const [x, y] = [(at[0] + next[0]) / 2, (at[1] + next[1]) / 2];
      if (i === 0) g.moveTo(x, y);
      else g.quadraticCurveTo(at[0], at[1], x, y);
    }
    g.fill();
  };
  const drip = (grow: number, color: string) => {
    g.fillStyle = color;
    for (const d of p.drips) {
      const [x, w] = [p.x + d.at * r * 0.8, d.w * r + grow];
      const end = p.y + r * (0.55 + d.long * Math.min(1, run * 1.6));
      g.fillRect(x - w, p.y, w * 2, end - p.y);
      g.beginPath();
      g.arc(x, end, w * 1.35, 0, Math.PI * 2);
      g.fill();
    }
  };
  const bits = (grow: number, color: string) => {
    g.fillStyle = color;
    for (const b of p.bits) {
      g.beginPath();
      g.arc(
        p.x + Math.cos(b.a) * b.far * r,
        p.y + Math.sin(b.a) * b.far * r * 0.86,
        b.r * r + grow,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  };
  drip(1.5, POOP_PALETTE.outline);
  bits(1.3, POOP_PALETTE.outline);
  blob(1.09, 0, 0, POOP_PALETTE.outline);
  drip(0, POOP_PALETTE.body);
  bits(0, POOP_PALETTE.body);
  blob(1, 0, 0, POOP_PALETTE.dark);
  blob(0.9, -0.03, -0.05, POOP_PALETTE.body);
  blob(0.55, -0.16, -0.2, POOP_PALETTE.light);
  blob(0.2, -0.3, -0.36, POOP_PALETTE.shine);
  g.fillStyle = POOP_PALETTE.corn;
  for (const c of p.corn)
    g.fillRect(
      Math.round(p.x + c.x * r * 0.8),
      Math.round(p.y + c.y * r * 0.7),
      Math.max(2, r * 0.09),
      Math.max(2, r * 0.08),
    );
}

/** What the bang leaves on the inside of the screen; it runs down and is gone after a few seconds. */
export function PoopSplash() {
  const boom = useUi((s) => s.poopBoom);
  const calm = useUi((s) => s.reducedMotion);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!boom || !el) return;
    const w = Math.ceil(el.clientWidth / DOT);
    const h = Math.ceil(el.clientHeight / DOT);
    el.width = w;
    el.height = h;
    const g = el.getContext('2d')!;
    const splats = makeSplats(w, h, calm ? 0.25 : boom.strength, boom.seed);
    if (boom.strength > 0.8) play('cave_nova');
    play('splash');
    const start = performance.now();
    let raf = 0;
    const draw = () => {
      const t = calm ? 1500 : performance.now() - start;
      const age = performance.now() - start;
      g.clearRect(0, 0, w, h);
      if (age > LASTS) return;
      g.globalAlpha = Math.min(1, (LASTS - age) / 1700);
      for (const p of splats) paintSplat(g, p, t);
      g.globalAlpha = 1;
      if (!calm && age < 170 && boom.strength > 0.8) {
        g.fillStyle = `rgba(255, 241, 184, ${0.85 * (1 - age / 170)})`;
        g.fillRect(0, 0, w, h);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [boom, calm]);
  return createPortal(<canvas ref={canvas} className="poop-splash" aria-hidden="true" />, document.body);
}
