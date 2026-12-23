// pnpm props:toilet — the toilet as 3D geometry, rendered at the same pixel size as the characters.
// Writes one row of frames: frame 0 at rest, then the flush. Units are sprite pixels; Y points down.
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 48;
const H = 64;
const FLUSH_FRAMES = 14;
/** The screen point of the floor right under the bowl. */
const FLOOR = [24, 55];
const { abs, atan2, cos, floor, hypot, max, min, sin, sqrt } = Math;

/** A camera looking down by `tilt`; `dir` turns round the thing in quarter turns. */
function camera(dir, tilt) {
  const c = cos(tilt);
  const s = sin(tilt);
  // screen x, depth axis (towards the viewer) in the horizontal plane
  const [rx, rz, dx, dz] = [
    [1, 0, 0, 1],
    [0, -1, 1, 0],
    [0, 1, -1, 0],
    [-1, 0, 0, -1],
  ][dir];
  return {
    right: [rx, 0, rz],
    down: [dx * s, c, dz * s],
    toward: [dx * c, -s, dz * c],
  };
}

const LIGHT = [-0.46, -0.72, 0.52]; // screen space: from the upper left, like the clothes

/** Marches one orthographic ray; returns depth and a 0..1 tone, or null on a miss. */
function trace(model, cam, sx, sy) {
  const { right: R, down: D, toward: T } = cam;
  const at = (depth) => [0, 1, 2].map((i) => R[i] * sx + D[i] * sy + T[i] * depth);
  let depth = 34;
  let p = at(depth);
  let hit = false;
  for (let i = 0; i < 90 && depth > -34; i++) {
    const d = model(p[0], p[1], p[2]);
    if (d < 0.02) {
      hit = true;
      break;
    }
    depth -= max(0.02, d * 0.8);
    p = at(depth);
  }
  if (!hit) return null;
  const e = 0.12;
  const [x, y, z] = p;
  let n = [
    model(x + e, y, z) - model(x - e, y, z),
    model(x, y + e, z) - model(x, y - e, z),
    model(x, y, z + e) - model(x, y, z - e),
  ];
  const len = hypot(...n) || 1;
  n = n.map((v) => v / len);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const v = [dot(n, R), dot(n, D), dot(n, T)];
  // Ambient occlusion darkens the gaps between locks and under the fringe.
  let occlusion = 0;
  for (const step of [0.8, 1.8, 3.2])
    occlusion += max(0, step - model(x + n[0] * step, y + n[1] * step, z + n[2] * step)) / step;
  occlusion = min(1, occlusion / 3);
  const diffuse = max(0, v[0] * LIGHT[0] + v[1] * LIGHT[1] + v[2] * LIGHT[2]);
  const tone = 0.3 + diffuse * 0.62 - occlusion * 0.42;
  return { depth, tone: max(0, min(1, tone)), point: p };
}

/** Seen from only a little further above than people, so they sit on it and not in front of it. */
const CAMERA = camera(0, 0.3);
/** Made for people whose seat is this much lower than a full-size one. */
const SIZE = 0.8;

const ellipsoid =
  ([cx, cy, cz], [rx, ry, rz]) =>
  (x, y, z) => {
    const [px, py, pz] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz];
    const k0 = sqrt(px * px + py * py + pz * pz);
    const k1 = sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2);
    return k1 === 0 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
const box =
  ([cx, cy, cz], [hx, hy, hz], r) =>
  (x, y, z) => {
    const [qx, qy, qz] = [abs(x - cx) - hx + r, abs(y - cy) - hy + r, abs(z - cz) - hz + r];
    return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
  };
/** An oval slab lying flat (`axis` y) or standing up (`axis` z). */
const slab = ([cx, cy, cz], [ra, rb], half, axis) => {
  const small = min(ra, rb);
  return (x, y, z) => {
    const [a, b, t] = axis === 'y' ? [x - cx, z - cz, y - cy] : [x - cx, y - cy, z - cz];
    const edge = (hypot(a / ra, b / rb) - 1) * small;
    const [u, v] = [edge + 0.7, abs(t) - half + 0.7];
    return hypot(max(u, 0), max(v, 0)) + min(max(u, v), 0) - 0.7;
  };
};
const subtract = (a, b) => (x, y, z) => max(a(x, y, z), -b(x, y, z));

const SEAT = -18.5;
const WATER = -15.8;
const well = ellipsoid([0, SEAT, 3], [8.2, 10, 9.6]);
const parts = [
  ['porcelain', box([0, -32, -11.5], [13.6, 8.6, 4.6], 1.8)],
  ['porcelain', box([0, -41.6, -11.5], [15, 1.5, 5.8], 1.2)],
  ['chrome', slab([0, -43.4, -11], [3.2, 2.2], 0.9, 'y')],
  ['wood', slab([0, -29.2, -5.4], [11, 10.6], 1.1, 'z')],
  ['wood', slab([0, -29.6, -4.2], [8.2, 7.8], 1, 'z')],
  ['wood', subtract(slab([0, SEAT, 3], [12.6, 13.6], 1.3, 'y'), slab([0, SEAT, 3], [7.8, 9.2], 4, 'y'))],
  [
    'porcelain',
    subtract((x, y, z) => max(ellipsoid([0, -17, 2.6], [11.4, 13.4, 12.6])(x, y, z), SEAT + 1 - y), well),
  ],
  ['porcelain', box([0, -5.4, -0.6], [6.6, 5.4, 8.2], 4)],
  ['porcelain', slab([0, -1.2, 0], [9, 10.4], 1.3, 'y')],
  ['water', (x, y, z) => max(well(x, y, z), WATER - y)],
];
const model = (x, y, z) => parts.reduce((d, [, part]) => min(d, part(x, y, z)), 1e9);
const partAt = ([x, y, z]) => {
  let best = [1e9, 0];
  parts.forEach(([, part], i) => {
    const d = part(x, y, z);
    if (d < best[0]) best = [d, i];
  });
  return best[1];
};

const RAMPS = {
  porcelain: ['#7b8ca6', '#a3b3c8', '#c4d1e0', '#dde7f1', '#eef4fa', '#fafdff', '#ffffff'],
  wood: ['#6f4224', '#8f5a30', '#b07541', '#cb9357', '#e0b074', '#f0ca95', '#fbe2bb'],
  chrome: ['#66758a', '#8b9bb0', '#aebccd', '#cdd8e4', '#e6eef6', '#ffffff', '#ffffff'],
};
const INK = '#2a2438';
const SEAM = { porcelain: '#8394ad', wood: '#5e371e', chrome: '#56647a', water: '#33779b' };
const WATERS = ['#3f8fb6', '#5fb0d2', '#86cbe4', '#b4e3f2', '#ffffff'];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** One ray per sprite pixel decides the part; a small grid of rays decides the tone. */
const cells = Array.from({ length: W * H }, (_, i) => {
  const [sx, sy] = [(i % W) + 0.5 - FLOOR[0], floor(i / W) + 0.5 - FLOOR[1]];
  const hit = trace(model, CAMERA, sx / SIZE, sy / SIZE);
  if (!hit) return null;
  let tone = 0;
  let hits = 0;
  for (const dx of [-0.3, 0, 0.3])
    for (const dy of [-0.3, 0, 0.3]) {
      const r = trace(model, CAMERA, (sx + dx) / SIZE, (sy + dy) / SIZE);
      if (r) [tone, hits] = [tone + r.tone, hits + 1];
    }
  const part = partAt(hit.point);
  return { part, kind: parts[part][0], tone: tone / hits, depth: hit.depth, point: hit.point };
});

/** Water colour: still with a soft glint at rest, a white whirl that pulls in while flushing. */
function waterColour([x, , z], t) {
  const [px, pz] = [x / 7.6, (z - 3) / 8.6];
  const r = hypot(px, pz);
  if (t === null)
    return WATERS[pz < -0.35 ? 0 : r < 0.75 && px < 0.1 && abs(pz + px * 0.4 - 0.1) < 0.16 ? 3 : 1];
  const pull = sin(t * Math.PI);
  const arm = sin(atan2(pz, px) * 2 + r * (4 + 5 * pull) - t * 26);
  if (r < 0.24 + 0.12 * pull) return pull > 0.3 ? '#2b6c90' : WATERS[1];
  return WATERS[arm > 0.55 ? 4 : arm > 0.1 ? 3 : arm > -0.5 ? 2 : 1];
}

const sheet = createCanvas(W * (FLUSH_FRAMES + 1), H);
const ctx = sheet.getContext('2d');
for (let frame = 0; frame <= FLUSH_FRAMES; frame++) {
  const image = ctx.createImageData(W, H);
  const put = (i, colour, alpha = 255) => image.data.set([...hex(colour), alpha], i * 4);
  cells.forEach((cell, i) => {
    const [x, y] = [i % W, floor(i / W)];
    if (!cell) {
      // Contact shadow on the floor, in two hard steps like the rest of the town.
      const d = hypot((x + 0.5 - FLOOR[0]) / 14, (y + 0.5 - FLOOR[1] - 1) / 4);
      if (d < 1) put(i, '#1b2030', d < 0.8 ? 84 : 44);
      return;
    }
    const near = [i - 1, i + 1, i - W, i + W].map((n) => cells[n]);
    if (near.some((n) => !n)) return put(i, INK);
    // A crease where one part passes behind another keeps the white pieces readable.
    if (near.some((n) => n.part !== cell.part && n.depth - cell.depth > 0.9)) return put(i, SEAM[cell.kind]);
    if (cell.kind === 'water')
      return put(i, waterColour(cell.point, frame === 0 ? null : (frame - 0.5) / FLUSH_FRAMES));
    const ramp = RAMPS[cell.kind];
    put(i, ramp[min(ramp.length - 1, floor(min(1, cell.tone * 1.08) * ramp.length))]);
  });
  ctx.putImageData(image, frame * W, 0);
}
const out = process.argv[2] ?? fileURLToPath(new URL('../../apps/web/public/fx/toilet.png', import.meta.url));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, sheet.toBuffer('image/png'));
console.log(`toilet: ${FLUSH_FRAMES + 1} frames of ${W}×${H} → ${out}`);
