// The hero characters as real 3D geometry: signed distance fields, ray-marched from any side.
// Units are sprite pixels. X = character's left, Y = down, Z = where the face points.
// Skull width, height and ear line match the LPC human head, so every LPC hat, hair and pair of
// glasses still fits (see `sheets.mjs`).
const { sqrt, min, max, abs, sin, cos, atan2, hypot } = Math;

const ellipsoid =
  ([cx, cy, cz], [rx, ry, rz]) =>
  (x, y, z) => {
    const px = (x - cx) / rx;
    const py = (y - cy) / ry;
    const pz = (z - cz) / rz;
    const k0 = sqrt(px * px + py * py + pz * pz);
    const k1 = sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2);
    return k1 === 0 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };

/** A lock of hair: a capsule bent through `b`, tapering from `r0` at the root to `r1` at the tip. */
const lock = (a, b, c, r0, r1) => {
  const segments = [];
  const at = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]);
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const p = at(i / steps);
    const q = at((i + 1) / steps);
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    segments.push([p, d, d[0] ** 2 + d[1] ** 2 + d[2] ** 2, i / steps, 1 / steps]);
  }
  return (x, y, z) => {
    let best = 1e9;
    for (const [p, d, len, t0, dt] of segments) {
      const h = max(0, min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / len));
      const t = t0 + h * dt;
      const dist = hypot(x - p[0] - d[0] * h, y - p[1] - d[1] * h, z - p[2] - d[2] * h);
      best = min(best, dist - (r0 + (r1 - r0) * t * t));
    }
    return best;
  };
};

const smin = (a, b, k) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
const union =
  (parts, k = 0) =>
  (x, y, z) => {
    let d = 1e9;
    for (const part of parts) d = k ? smin(d, part(x, y, z), k) : min(d, part(x, y, z));
    return d;
  };
const mirror = (part) => (x, y, z) => part(abs(x), y, z);

export function headModel({ jaw }) {
  return union(
    [
      ellipsoid([0, -1.2, -0.4], [9.6, 9.3, 9.2]),
      ellipsoid([0, 4.6, 2.4], [jaw, 5.6, 6.4]),
      ellipsoid([0, 3.4, 8.3], [0.9, 1.1, 1.2]),
      mirror(ellipsoid([9.6, 3, -0.6], [1.5, 2.6, 1.9])),
    ],
    2.4,
  );
}

/** Scalp cap with the face cut out, so locks have something to grow from. */
const cap = (hairline, nape) => {
  const shell = ellipsoid([0, -1.6, -0.7], [10.3, 11.3, 10.2]);
  return (x, y, z) => {
    // The hairline sits high on the forehead, then drops behind the ears to the nape.
    const line = z > 3 ? hairline : hairline + (3 - z) * 1.7;
    return max(shell(x, y, z), y - min(line, nape));
  };
};

/** The same lock on both sides of the head. */
const pair = (a, b, c, r0, r1) =>
  [1, -1].map((s) => lock([a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], [c[0] * s, c[1], c[2]], r0, r1));

export function tousledHair() {
  const locks = [
    // Swept fringe, parted on the character's left; tips stop on the brow so the eyes stay open.
    lock([3.6, -9, 3], [2.6, -10.4, 10.4], [0.2, -2, 10.5], 2.3, 0.4),
    lock([3.4, -9, 3], [-1.6, -11, 10.6], [-3.6, -1.2, 10], 2.4, 0.4),
    lock([3, -9.4, 2], [-5.4, -11, 9.4], [-7.2, 0, 7.8], 2.5, 0.4),
    lock([1, -9.4, 1], [-10, -9.6, 6], [-9.8, 1.4, 4.6], 2.5, 0.4),
    lock([4, -9, 3], [6.4, -10.6, 10], [5, -1.8, 9.5], 2.2, 0.4),
    lock([4, -9, 2], [9.8, -9.6, 7], [8.8, -0.6, 6.4], 2.4, 0.4),
    lock([4, -9, 1], [11.6, -7.4, 4], [9.8, 1.8, 3.6], 2.3, 0.4),
    // Layers over the ears and down to the nape.
    ...pair([7.4, -8.6, 0], [11.8, -4, 1.4], [10.2, 4.4, 1.6], 2.5, 0.4),
    ...pair([6.6, -8, -3], [12, -2, -3], [10.2, 6.6, -2.6], 2.8, 0.4),
    ...pair([4.6, -7, -6], [9.4, 1, -9], [7.6, 9.2, -7], 3, 0.4),
    lock([1.4, -8, -7], [3.4, 2, -12], [2.6, 10.2, -8.6], 3.1, 0.4),
    lock([-1.4, -8, -7], [-3.6, 2, -12], [-2.4, 9.4, -8.6], 3.1, 0.4),
    // Crown tufts keep the silhouette lively without leaving the hat's footprint.
    lock([-1, -11, -1], [3, -15.4, 0], [6.6, -12.4, 2], 1.9, 0.3),
    lock([1, -11, -3], [-3, -15, -3], [-6.8, -11.8, -2], 1.9, 0.3),
    lock([0, -11, -4], [1, -14, -8], [2.6, -9.6, -10], 2, 0.3),
  ];
  return { front: union([cap(-7, 5)].concat(locks)), back: null };
}

export function longHair() {
  const front = [
    // Airy fringe with a soft centre part.
    lock([0.6, -9.6, 2], [-1.4, -11, 10.6], [-2.2, -3, 10.4], 2.2, 0.4),
    lock([0.6, -9.6, 2], [2.6, -11, 10.6], [2, -3.6, 10.5], 2.2, 0.4),
    lock([0.4, -9.6, 1], [-5.6, -11, 9.4], [-6, -1.8, 8.7], 2.4, 0.4),
    lock([0.8, -9.6, 1], [6.2, -11, 9.4], [6, -2, 8.7], 2.4, 0.4),
    ...pair([1.6, -9.4, 0], [10.6, -9.8, 6], [9.2, 0.6, 5.4], 2.5, 0.4),
    ...pair([3, -9, 0], [12, -7, 3], [9.8, 3.4, 2.8], 2.4, 0.4),
    // Face-framing locks in front of the ears, falling to the collarbone.
    ...pair([5.6, -8, -1], [12.8, -1, 0.4], [9.8, 12.6, 1.6], 2.5, 0.6),
  ];
  const back = [
    ...pair([5, -6, -3], [13, 2, -5], [9.6, 17, -4.4], 3.4, 0.7),
    ...pair([3, -7, -4], [10, 3, -11], [6.2, 21, -7], 3.6, 0.8),
    ...pair([1, -7.4, -4], [3.6, 4, -14], [1.8, 23.6, -8.4], 3.7, 0.8),
  ];
  return { front: union([cap(-7.4, 3.4)].concat(front)), back: union(back) };
}

/** Nón lá: a straight palm-leaf cone that sits on the crown and shades the brow. */
export const CONE = { apex: -17, rim: -4.2, radius: 15 };
export function coneHat() {
  const { apex, rim, radius } = CONE;
  const height = rim - apex;
  const slant = hypot(radius, height);
  return (x, y, z) => max((hypot(x, z) * height - (y - apex) * radius) / slant, y - rim);
}

/** World → camera. The camera sits slightly above, like every LPC sheet. Directions: 0 S, 1 W, 2 E, 3 N. */
const TILT = 0.12;
export function camera(dir, tilt = TILT) {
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
export function trace(model, cam, sx, sy, { strands = false } = {}) {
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
  let tone = 0.3 + diffuse * 0.62 - occlusion * 0.42;
  if (strands) {
    const around = atan2(x, z);
    const strand = sin(around * 17 + y * 0.22) * 0.5 + sin(around * 31 - y * 0.4) * 0.3;
    tone += strand * 0.13;
    // The "angel ring": a soft band of light round the crown, broken up by the strands.
    const ring = 1 - min(1, abs(y + 6.8 + strand * 1.6) / 1.6);
    if (v[2] > 0.15) tone += ring * 0.3;
  }
  return { depth, tone: max(0, min(1, tone)), point: p };
}
