/** A lump on the inside of the screen, in drawn dots. */
export interface Splat {
  x: number;
  y: number;
  r: number;
  late: number;
  lobes: number[];
  drips: { at: number; w: number; long: number }[];
  bits: { a: number; far: number; r: number }[];
  corn: { x: number; y: number }[];
  /** Spots all over the lump that have to be rubbed, and which of them have been. */
  grime: { x: number; y: number; off: boolean }[];
  /** When it came off, once it has. */
  gone?: number;
}

/** A lump lets go once this much of it has been rubbed away; nobody has to hunt for crumbs. */
export const ENOUGH = 0.68;

export function makeSplats(w: number, h: number, seed: number, count = 11): Splat[] {
  let s = seed >>> 0 || 7;
  const roll = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const size = Math.min(w, h);
  return Array.from({ length: count }, (_, i) => {
    // The first ones land round the edges, so the middle of the screen is never lost.
    const a = (i / count) * Math.PI * 2 + roll();
    const far = 0.26 + roll() * 0.24;
    const x = w * (0.5 + Math.cos(a) * far);
    const y = h * (0.46 + Math.sin(a) * far);
    const r = size * (0.09 + roll() * 0.1);
    const drips = Array.from({ length: 3 }, () => ({
      at: (roll() - 0.5) * 1.3,
      w: 0.1 + roll() * 0.12,
      long: 0.7 + roll() * 1.7,
    }));
    const grime: Splat['grime'] = [];
    const add = (gx: number, gy: number) => {
      // What hangs over the edge cannot be reached, so it does not count.
      if (gx >= 0 && gy >= 0 && gx <= w && gy <= h) grime.push({ x: gx, y: gy, off: false });
    };
    for (let gy = -0.8; gy <= 0.81; gy += 0.2)
      for (let gx = -1; gx <= 1.01; gx += 0.2)
        if (gx * gx + (gy / 0.86) ** 2 <= 1) add(x + gx * r, y + gy * r);
    for (const d of drips) for (let k = 0.9; k < 0.55 + d.long; k += 0.3) add(x + d.at * r * 0.8, y + k * r);
    return {
      x,
      y,
      r,
      late: i * 34 + roll() * 60,
      lobes: Array.from({ length: 11 }, () => 0.62 + roll() * 0.62),
      drips,
      bits: Array.from({ length: 9 }, () => ({
        a: roll() * Math.PI * 2,
        far: 1.15 + roll() * 0.9,
        r: 0.05 + roll() * 0.12,
      })),
      corn: Array.from({ length: 3 }, () => ({ x: (roll() - 0.5) * 1.1, y: (roll() - 0.5) * 1.1 })),
      grime,
    };
  });
}

/** Rubs from one point to the next with a cloth of radius `cloth`; says how many lumps came off. */
export function rub(
  splats: Splat[],
  from: { x: number; y: number },
  to: { x: number; y: number },
  cloth: number,
  now: number,
): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = dx * dx + dy * dy;
  let off = 0;
  for (const p of splats) {
    if (p.gone !== undefined) continue;
    let clean = 0;
    for (const g of p.grime) {
      if (!g.off) {
        const k = long ? Math.max(0, Math.min(1, ((g.x - from.x) * dx + (g.y - from.y) * dy) / long)) : 0;
        g.off = Math.hypot(g.x - from.x - dx * k, g.y - from.y - dy * k) <= cloth;
      }
      if (g.off) clean++;
    }
    if (clean < p.grime.length * ENOUGH) continue;
    p.gone = now;
    off++;
  }
  return off;
}
