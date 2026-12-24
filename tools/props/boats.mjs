// The four boats as 3D models, drawn in the same pixel style and scale as the people who sit in them:
//   node tools/props/boats.mjs <address of a running dev server>
// Every sheet has the four facings side by side; the lower row is only what lies in front of the passenger, so legs
// disappear behind the side of the boat. Where the passenger and the lamps are goes to apps/web/src/art/boats.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const { chromium } = createRequire(new URL('apps/web/package.json', root))('@playwright/test');
const out = fileURLToPath(new URL('apps/web/public/boats/', root));
mkdirSync(`${out}hulls`, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.goto(`${process.argv[2] ?? 'http://127.0.0.1:5173'}/anime3d/motion.json`);
const made = await page.evaluate(async () => {
  const T = await import('/@id/three');
  const { PERSON_SCALE } = await import('/src/art/person-sheet.ts');
  const [TONE, EDGE] = [12, [42, 30, 48]];
  /** Hard edges, flat tones and a dark line round the hull. `w` and `h` are one picture's size. */
  const toPixelArt = ({ data: d, width, height }, w, h) => {
    const solid = new Uint8Array(width * height);
    for (let i = 0; i < solid.length; i++) {
      const at = i * 4;
      if (d[at + 3] < 110) {
        d[at + 3] = 0;
        continue;
      }
      solid[i] = 1;
      d[at + 3] = 255;
      for (let k = 0; k < 3; k++) d[at + k] = Math.round(((d[at + k] - 128) * 1.1 + 130) / TONE) * TONE;
    }
    for (let i = 0; i < solid.length; i++) {
      if (solid[i]) continue;
      const [x, y] = [i % width, Math.floor(i / width)];
      // Neighbours count only inside the same picture.
      if (
        (x % w > 0 && solid[i - 1]) ||
        (x % w < w - 1 && solid[i + 1]) ||
        (y % h > 0 && solid[i - width]) ||
        (y % h < h - 1 && solid[i + width])
      )
        d.set([...EDGE, 255], i * 4);
    }
  };
  const { animeLights, ANIME_YAW } = await import('/src/art/anime3d.ts');

  // ---------------------------------------------------------------- building blocks, in metres; the bow is at +z, the
  // passenger's feet stand at the origin and the water is a little below the floor
  const paint = (color, glow = 0) => {
    const c = new T.Color(color);
    return new T.MeshLambertMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: glow,
      side: T.DoubleSide,
    });
  };
  const seam = new T.LineBasicMaterial({ color: '#2a1e30' });
  const lined = (mesh, angle = 32) => {
    mesh.add(new T.LineSegments(new T.EdgesGeometry(mesh.geometry, angle), seam));
    return mesh;
  };
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const box = (w, h, d, m, x, y, z) => lined(at(new T.Mesh(new T.BoxGeometry(w, h, d), m), x, y, z));
  const tube = (r0, r1, h, m, x, y, z, sides = 12) =>
    lined(at(new T.Mesh(new T.CylinderGeometry(r1, r0, h, sides), m), x, y, z));
  const ball = (r, m, x, y, z) => at(new T.Mesh(new T.SphereGeometry(r, 12, 9), m), x, y, z);
  const ring = (r, t, m, x, y, z) => at(new T.Mesh(new T.TorusGeometry(r, t, 8, 20), m), x, y, z);
  /** Walls between two edges given as lists of points. */
  const skin = (a, b, m) => {
    const p = [];
    for (let i = 1; i < a.length; i++)
      p.push(...a[i - 1], ...b[i - 1], ...b[i], ...a[i - 1], ...b[i], ...a[i]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return new T.Mesh(g, m);
  };
  /**
   * An open hull. `half(u)` is half its width and `top(u)` the height of its side, `u` running from the stern (-1) to
   * the bow (1). `bands` are the colours from the rim down to the water, as shares of the height.
   */
  function hull({
    long,
    shift = 0,
    half,
    top,
    bands,
    rim,
    inside,
    floor,
    flare = 0.8,
    thick = 0.05,
    water,
    planks = 0,
  }) {
    const g = new T.Group();
    const N = 36;
    const us = Array.from({ length: N + 1 }, (_, i) => (i / N) * 2 - 1);
    const z = (u) => shift + (u * long) / 2;
    const edge = (s, k, lift) =>
      us.map((u) => {
        const y = lift === null ? water : water + (top(u) - water) * lift;
        return [s * Math.max(0, half(u) * k), y, z(u)];
      });
    for (const s of [1, -1]) {
      let from = 1;
      for (const [share, color] of bands) {
        const to = from - share;
        g.add(
          skin(
            edge(s, flare + (1 - flare) * from, from),
            edge(s, flare + (1 - flare) * to, to),
            paint(color),
          ),
        );
        from = to;
      }
      const outer = edge(s, 1, 1);
      const inner = us.map((u) => [s * Math.max(0, half(u) - thick), top(u), z(u)]);
      const low = us.map((u) => [s * Math.max(0, half(u) * 0.86 - thick), 0, z(u)]);
      g.add(skin(outer, inner, paint(rim, 0.12)), skin(inner, low, paint(inside)));
      for (const line of [outer, inner]) g.add(new T.Line(lineOf(line), seam));
      for (let i = 1; i < planks; i++)
        g.add(
          new T.Line(
            lineOf(us.map((u) => [s * Math.max(0, (half(u) * 0.86 - thick) * (i / planks)), 0.006, z(u)])),
            seam,
          ),
        );
    }
    const l = us.map((u) => [-Math.max(0, half(u) * 0.86 - thick), 0, z(u)]);
    const r = us.map((u) => [Math.max(0, half(u) * 0.86 - thick), 0, z(u)]);
    g.add(skin(l, r, paint(floor)));
    // The flat back of the boat.
    const w = half(-1);
    if (w > 0.08) {
      let from = 1;
      for (const [share, color] of bands) {
        const y0 = water + (top(-1) - water) * from;
        from -= share;
        const y1 = water + (top(-1) - water) * from;
        g.add(
          at(
            new T.Mesh(new T.PlaneGeometry(2 * w * 0.98, y0 - y1), paint(color)),
            0,
            (y0 + y1) / 2,
            z(-1) - 0.004,
          ),
        );
      }
      g.add(box(2 * w, 0.05, thick * 1.3, paint(rim, 0.12), 0, top(-1), z(-1)));
    }
    return g;
  }
  const lineOf = (points) => new T.BufferGeometry().setFromPoints(points.map((p) => new T.Vector3(...p)));
  /** A closed deck from `u0` to `u1`, crowned in the middle. */
  const deck = ({ long, shift = 0, half, top }, u0, u1, color, crown = 0.05, inset = 0.04) => {
    const g = new T.Group();
    const M = 14;
    const row = (k) =>
      Array.from({ length: M + 1 }, (_, i) => {
        const u = u0 + ((u1 - u0) * i) / M;
        const w = Math.max(0, half(u) - inset);
        return [w * k, top(u) + crown * (1 - k * k), shift + (u * long) / 2];
      });
    const rows = [-1, -0.6, 0, 0.6, 1].map(row);
    for (let i = 1; i < rows.length; i++) g.add(skin(rows[i - 1], rows[i], paint(color)));
    const end = rows.map((r) => r[u0 < u1 ? 0 : M]);
    g.add(new T.Line(lineOf(end), seam));
    return g;
  };
  /** A seat with its front edge under the knees. */
  const bench = (wide, color, y = 0.3, z = -0.04, d = 0.3) => box(wide, 0.05, d, paint(color, 0.05), 0, y, z);

  // ---------------------------------------------------------------- the boats
  const lamps = {};
  const BOATS = {
    // A round basket boat of woven bamboo, sealed with resin, the kind fishermen spin about in near the shore.
    boat_coracle: () => {
      const s = { long: 1.9, half: (u) => 0.95 * Math.sqrt(Math.max(0, 1 - u * u)), top: () => 0.4 };
      const g = new T.Group();
      const weave = Array.from({ length: 9 }, (_, i) => [1 / 9, i % 2 ? '#b98238' : '#dca855']);
      g.add(
        hull({
          ...s,
          water: -0.06,
          flare: 0.72,
          thick: 0.05,
          bands: weave,
          rim: '#f0cf86',
          inside: '#b07a3a',
          floor: '#c9954c',
        }),
      );
      // Slats across the weave, bound to the rim.
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const [c, n] = [Math.cos(a), Math.sin(a)];
        const slat = box(0.05, 0.47, 0.02, paint(i % 2 ? '#a06c2c' : '#e6b967'), c * 0.86, 0.16, n * 0.86);
        slat.rotation.order = 'YXZ';
        slat.rotation.y = Math.PI / 2 - a;
        slat.rotation.x = 0.3;
        g.add(slat);
        if (i % 2) g.add(box(0.07, 0.07, 0.09, paint('#7c4d20'), c * 0.92, 0.4, n * 0.92));
      }
      const hoop = ring(0.93, 0.035, paint('#f0cf86', 0.1), 0, 0.41, 0);
      hoop.rotation.x = Math.PI / 2;
      g.add(hoop);
      for (const r of [0.28, 0.52]) {
        const line = ring(r, 0.008, paint('#8d5f28'), 0, 0.01, 0);
        line.rotation.x = Math.PI / 2;
        g.add(line);
      }
      g.add(bench(1.6, '#d9a45c', 0.3, -0.08, 0.26));
      const net = ball(0.17, paint('#4f9a8b'), 0.4, 0.07, -0.5);
      net.scale.y = 0.55;
      g.add(
        net,
        ball(0.05, paint('#ff7a4a'), 0.32, 0.17, -0.44),
        ball(0.05, paint('#ff7a4a'), 0.48, 0.16, -0.5),
      );
      return { model: g, frame: [120, 112], water: -0.06 };
    },
    // A Vietnamese river sampan: warm planks, painted eyes, a woven roof over the stern and a lantern.
    boat_sampan: () => {
      const s = {
        long: 4.1,
        shift: -0.1,
        half: (u) => 0.56 * (1 - 0.8 * Math.abs(u) ** 2.6),
        top: (u) => 0.32 + 0.34 * Math.abs(u) ** 2.6,
      };
      const g = new T.Group();
      g.add(
        hull({
          ...s,
          water: -0.07,
          flare: 0.74,
          bands: [
            [0.26, '#c8452f'],
            [0.1, '#f3d27a'],
            [0.64, '#8c5429'],
          ],
          rim: '#e3b06b',
          inside: '#a86a36',
          floor: '#c08a4e',
          planks: 4,
        }),
        bench(1.0, '#d9a45c', 0.3, -0.06),
        bench(0.86, '#d9a45c', 0.3, 0.98, 0.22),
        deck(s, 0.74, 1, '#b8763b', 0.02),
        deck(s, -0.82, -1, '#b8763b', 0.02),
      );
      // The eyes every river boat looks ahead with.
      for (const x of [1, -1]) {
        const white = ball(0.075, paint('#fff8e6', 0.2), x * 0.33, 0.33, 1.42);
        white.scale.set(0.35, 0.8, 1.15);
        const dark = ball(0.036, paint('#1d1722'), x * 0.355, 0.33, 1.45);
        dark.scale.set(0.4, 1, 1);
        g.add(white, dark);
      }
      // Roof of woven palm on bent bamboo, low enough to see over.
      const roof = new T.Mesh(
        new T.CylinderGeometry(0.52, 0.52, 0.86, 18, 1, true, Math.PI / 2, Math.PI),
        paint('#d8b56a'),
      );
      roof.rotation.x = Math.PI / 2;
      roof.scale.set(1, 1, 0.92);
      g.add(at(roof, 0, 0.34, -1.12));
      for (const z of [-0.71, -0.97, -1.27, -1.53]) {
        const rib = new T.Mesh(new T.TorusGeometry(0.525, 0.02, 6, 18, Math.PI), paint('#7a4a22'));
        rib.scale.y = 0.92;
        g.add(at(rib, 0, 0.34, z));
      }
      g.add(
        tube(0.012, 0.012, 0.34, paint('#5d381b'), 0.34, 0.62, 1.12),
        ball(0.075, paint('#ff5a3c', 0.6), 0.34, 0.78, 1.12),
        box(0.1, 0.02, 0.1, paint('#f3d27a'), 0.34, 0.86, 1.12),
      );
      const basket = tube(0.13, 0.17, 0.18, paint('#c99a4c'), -0.24, 0.09, 0.62);
      g.add(
        basket,
        ball(0.06, paint('#7cc46a'), -0.28, 0.2, 0.62),
        ball(0.055, paint('#ff9f4a'), -0.18, 0.2, 0.58),
        ball(0.05, paint('#ffd34d'), -0.22, 0.21, 0.69),
      );
      lamps.boat_sampan = [[0.34, 0.78, 1.12]];
      return { model: g, frame: [196, 172], water: -0.07 };
    },
    // The sampan in its Christmas coat: red and white, a lit tree at the bow and lamps all along the rim.
    boat_noel: () => {
      const s = {
        long: 4.1,
        shift: -0.1,
        half: (u) => 0.58 * (1 - (u > 0 ? 0.98 : 0.8) * Math.abs(u) ** 2.6),
        top: (u) => 0.34 + 0.36 * Math.abs(u) ** 2.6,
      };
      const g = new T.Group();
      const gold = paint('#f2bb3d', 0.25);
      g.add(
        hull({
          ...s,
          water: -0.07,
          flare: 0.74,
          bands: [
            [0.24, '#fff7ee'],
            [0.1, '#f2bb3d'],
            [0.66, '#c8202c'],
          ],
          rim: '#fffaf2',
          inside: '#a86a36',
          floor: '#c08a4e',
          planks: 4,
        }),
        bench(1.0, '#f6ead2', 0.3, -0.06),
        deck(s, 0.7, 1, '#fff7ee', 0.03),
        deck(s, -0.78, -1, '#fff7ee', 0.03),
      );
      // Snow on both ends.
      for (const [z, y] of [
        [1.62, 0.6],
        [-1.82, 0.62],
      ])
        for (const x of [-0.12, 0.02, 0.13]) {
          const heap = ball(0.13, paint('#ffffff', 0.25), x, y, z + x * 0.5);
          heap.scale.y = 0.5;
          g.add(heap);
        }
      const tree = [
        [0.3, 0.46, 0.42],
        [0.24, 0.42, 0.66],
        [0.17, 0.36, 0.9],
      ];
      for (const [r, h, y] of tree)
        g.add(at(new T.Mesh(new T.ConeGeometry(r, h, 12), paint('#1f7a43')), 0, y, 1.02));
      g.add(tube(0.05, 0.05, 0.24, paint('#6b4423'), 0, 0.12, 1.02));
      const hues = ['#ff4b4b', '#ffd34d', '#60a5fa', '#f472b6'];
      for (let i = 0; i < 14; i++) {
        const [r] = tree[Math.min(2, Math.floor(i / 5))];
        const a = i * 2.4;
        g.add(
          ball(
            0.035,
            paint(hues[i % 4], 0.9),
            Math.cos(a) * r * 0.86,
            0.32 + i * 0.052,
            1.02 + Math.sin(a) * r * 0.86,
          ),
        );
      }
      g.add(ball(0.07, paint('#ffe27a', 1), 0, 1.13, 1.02));
      // Presents behind the seat.
      for (const [x, z, w, color, ribbon] of [
        [-0.22, -0.78, 0.3, '#2f8f4e', '#fff7ee'],
        [0.2, -0.72, 0.26, '#fff7ee', '#c8202c'],
        [0.02, -1.08, 0.34, '#c8202c', '#f2bb3d'],
        [0.0, -0.8, 0.2, '#60a5fa', '#fff7ee'],
      ]) {
        const y = w === 0.2 ? 0.4 : w / 2;
        g.add(
          box(w, w, w, paint(color), x, y, z),
          box(w + 0.01, w + 0.01, 0.05, paint(ribbon), x, y, z),
          box(0.05, w + 0.012, w + 0.01, paint(ribbon), x, y, z),
          ball(0.05, paint(ribbon), x, y + w / 2 + 0.03, z),
        );
      }
      lamps.boat_noel = [[0, 1.13, 1.02]];
      for (const x of [1, -1])
        for (let i = 0; i < 12; i++) {
          const u = -0.86 + i * 0.15;
          const spot = [x * s.half(u), s.top(u) - 0.03 * (i % 2), s.shift + (u * s.long) / 2];
          g.add(ball(0.045, paint(hues[i % 4], 0.95), ...spot));
          if (i % 4 === 1) lamps.boat_noel.push(spot);
        }
      for (const x of [1, -1])
        g.add(
          tube(0.016, 0.016, 0.5, gold, x * 0.3, 0.7, -1.5),
          ball(0.07, paint('#ffcf5a', 1), x * 0.3, 0.98, -1.5),
        );
      return { model: g, frame: [196, 172], water: -0.07 };
    },
    // A sports boat: white and navy, wind-shield, wheel, quilted seat and an outboard engine.
    boat_cutter: () => {
      const s = {
        long: 4.5,
        shift: 0.22,
        half: (u) => (u < 0 ? 0.68 : 0.68 * (1 - u ** 2.5)),
        top: (u) => 0.4 + 0.14 * Math.max(0, u) ** 2,
      };
      const g = new T.Group();
      g.add(
        hull({
          ...s,
          water: -0.08,
          flare: 0.8,
          thick: 0.08,
          bands: [
            [0.34, '#f7fafc'],
            [0.14, '#ff5b4a'],
            [0.52, '#1d4e8f'],
          ],
          rim: '#e8eef4',
          inside: '#dbe3ea',
          floor: '#b98a5a',
          planks: 5,
        }),
        deck(s, 0.3, 1, '#f7fafc', 0.07, 0.06),
        box(0.94, 0.3, 0.32, paint('#24568f'), 0, 0.15, -0.08),
        box(0.98, 0.07, 0.36, paint('#f4efe6'), 0, 0.31, -0.08),
        box(0.98, 0.4, 0.09, paint('#f4efe6'), 0, 0.5, -0.29),
        box(1.06, 0.28, 0.34, paint('#24568f'), 0, 0.14, -1.38),
        box(1.08, 0.08, 0.38, paint('#f4efe6'), 0, 0.31, -1.38),
        box(1.0, 0.18, 0.16, paint('#26323f'), 0, 0.45, 0.82),
      );
      for (const z of [1.25, 1.5])
        g.add(box(0.05, 0.02, 0.5, paint('#ff5b4a'), z > 1.3 ? 0.16 : -0.16, 0.56, 1.5));
      const glass = new T.MeshLambertMaterial({
        color: '#8fd4f2',
        emissive: '#8fd4f2',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.75,
        side: T.DoubleSide,
      });
      const shield = lined(at(new T.Mesh(new T.PlaneGeometry(1.06, 0.26), glass), 0, 0.64, 0.98));
      shield.rotation.x = 0.5;
      const wheel = ring(0.12, 0.018, paint('#26323f'), 0, 0.52, 0.66);
      wheel.rotation.x = -0.6;
      g.add(shield, wheel);
      // Outboard engine.
      g.add(
        box(0.34, 0.3, 0.34, paint('#26323f'), 0, 0.5, -2.16),
        box(0.3, 0.07, 0.3, paint('#ff5b4a'), 0, 0.67, -2.16),
        box(0.12, 0.4, 0.14, paint('#5b6875'), 0, 0.2, -2.18),
      );
      for (const x of [1, -1])
        g.add(
          ball(0.05, paint('#ffe9a8', 0.8), x * 0.3, 0.5, 2.02),
          ball(0.035, paint(x > 0 ? '#ff4b3e' : '#3ddc84', 0.7), x * 0.56, 0.52, 0.95),
        );
      lamps.boat_cutter = [
        [0.3, 0.5, 2.02],
        [-0.3, 0.5, 2.02],
      ];
      return { model: g, frame: [214, 184], water: -0.08 };
    },
    // The golden flagship: gilded rail, twin funnels, a dragon at the bow and lanterns all round.
    boat_trawler: () => {
      const s = {
        long: 6.6,
        shift: 0.1,
        half: (u) =>
          u < -0.2 ? 0.98 - 0.12 * ((-u - 0.2) / 0.8) ** 2 : 0.98 * (1 - ((u + 0.2) / 1.2) ** 2.7),
        top: (u) => 0.46 + 0.34 * Math.max(0, u) ** 2.2 + 0.16 * Math.max(0, -u) ** 3,
      };
      const gold = paint('#f1bb3a', 0.22);
      const g = new T.Group();
      g.add(
        hull({
          ...s,
          water: -0.14,
          flare: 0.78,
          thick: 0.09,
          bands: [
            [0.12, '#f1bb3a'],
            [0.42, '#8e2430'],
            [0.08, '#f1bb3a'],
            [0.38, '#2c2136'],
          ],
          rim: '#f7cf62',
          inside: '#7a4a2c',
          floor: '#b9834a',
          planks: 7,
        }),
        deck(s, 0.62, 1, '#8a5630', 0.03, 0.08),
        // The captain's chair and wheel stand in the open, so whoever steers is seen from every side.
        box(0.56, 0.28, 0.36, paint('#7d1f2b'), 0, 0.14, -0.08),
        box(0.62, 0.07, 0.4, paint('#c23b46'), 0, 0.3, -0.08),
        box(0.62, 0.52, 0.09, paint('#c23b46'), 0, 0.56, -0.3),
        box(0.68, 0.06, 0.12, gold, 0, 0.84, -0.3),
        box(0.44, 0.5, 0.16, paint('#5d381f'), 0, 0.25, 0.92),
        box(0.5, 0.05, 0.2, gold, 0, 0.51, 0.92),
      );
      const helm = new T.Group();
      helm.add(ring(0.2, 0.025, paint('#8a5630'), 0, 0, 0), ball(0.045, gold, 0, 0, 0));
      for (let i = 0; i < 8; i++) {
        const spoke = tube(0.013, 0.013, 0.54, paint('#8a5630'), 0, 0, 0, 6);
        spoke.rotation.z = (i / 8) * Math.PI;
        if (i % 2 === 0) helm.add(spoke);
      }
      helm.rotation.x = -0.35;
      g.add(at(helm, 0, 0.56, 0.74));
      // Low cabin with lit windows, funnels to either side.
      g.add(
        box(1.34, 0.46, 1.1, paint('#f6ead2'), 0, 0.23, -1.62),
        box(1.5, 0.07, 1.26, paint('#8e2430'), 0, 0.49, -1.62),
        box(1.54, 0.03, 1.3, gold, 0, 0.45, -1.62),
      );
      for (const z of [-1.95, -1.62, -1.29])
        for (const x of [1, -1]) g.add(ball(0.075, paint('#ffe08a', 0.9), x * 0.655, 0.26, z));
      for (const x of [-0.36, 0, 0.36])
        g.add(
          ball(0.07, paint('#ffe08a', 0.9), x, 0.26, -2.17),
          ball(0.07, paint('#ffe08a', 0.9), x, 0.26, -1.07),
        );
      for (const x of [0.42, -0.42])
        g.add(
          tube(0.13, 0.12, 0.62, paint('#2c2136'), x, 0.83, -1.7),
          tube(0.137, 0.137, 0.1, paint('#c23b46'), x, 0.96, -1.7),
          tube(0.15, 0.15, 0.05, gold, x, 1.15, -1.7),
        );
      // Gilded posts and rail.
      for (const x of [1, -1])
        for (let i = 0; i <= 6; i++) {
          const u = -0.92 + i * 0.24;
          const [w, y, z] = [s.half(u) - 0.05, s.top(u), s.shift + (u * s.long) / 2];
          g.add(tube(0.016, 0.016, 0.17, gold, x * w, y + 0.085, z, 6), ball(0.03, gold, x * w, y + 0.18, z));
        }
      // The dragon ahead.
      const neck = new T.Mesh(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(
            [
              [0, 0.62, 3.0],
              [0, 0.86, 3.34],
              [0, 1.12, 3.4],
              [0, 1.24, 3.56],
            ].map((p) => new T.Vector3(...p)),
          ),
          14,
          0.085,
          8,
        ),
        gold,
      );
      const head = box(0.17, 0.15, 0.3, gold, 0, 1.25, 3.66);
      g.add(neck, head, box(0.13, 0.05, 0.2, paint('#c23b46'), 0, 1.15, 3.7));
      for (const x of [1, -1]) {
        const horn = at(new T.Mesh(new T.ConeGeometry(0.03, 0.22, 6), paint('#fff3dc')), x * 0.06, 1.4, 3.5);
        horn.rotation.x = -0.9;
        g.add(horn, ball(0.028, paint('#1d1722'), x * 0.088, 1.29, 3.7));
      }
      lamps.boat_trawler = [];
      for (const [x, z] of [
        [0.62, 1.55],
        [-0.62, 1.55],
        [0.78, -2.5],
        [-0.78, -2.5],
      ]) {
        const u = ((z - s.shift) * 2) / s.long;
        const [px, py] = [Math.sign(x) * (s.half(u) - 0.05), s.top(u)];
        g.add(
          tube(0.018, 0.018, 0.3, paint('#5d381f'), px, py + 0.15, z, 6),
          ball(0.08, paint('#ffcf5a', 0.9), px, py + 0.36, z),
          box(0.12, 0.025, 0.12, gold, px, py + 0.45, z),
        );
        lamps.boat_trawler.push([px, py + 0.36, z]);
      }
      return { model: g, frame: [330, 270], water: -0.14 };
    },
  };

  // ---------------------------------------------------------------- pictures
  const DOTS = 2;
  const FINE = 3;
  /** Seen from well above, so the inside shows; people are drawn almost level, which is why they are placed by hand. */
  const TILT = 0.62;
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.localClippingEnabled = true;
  const cameraFor = (wide, high, tilt, look = new T.Vector3()) => {
    const c = new T.OrthographicCamera(-wide / 2, wide / 2, high / 2, -high / 2, 0.1, 60);
    c.position.set(look.x, look.y + Math.sin(tilt) * 20, look.z + Math.cos(tilt) * 20);
    c.lookAt(look);
    c.updateMatrixWorld();
    return c;
  };
  const grab = (w, h) => {
    const small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  };
  const spots = {};
  const files = {};
  for (const [id, make] of Object.entries(BOATS)) {
    const { model, frame, water } = make();
    const [fw, fh] = frame;
    const [w, h] = [fw * DOTS, fh * DOTS];
    const scene = new T.Scene();
    scene.add(animeLights(), model);
    renderer.setSize(w * FINE, h * FINE, false);
    const camera = cameraFor(fw / PERSON_SCALE, fh / PERSON_SCALE, TILT, new T.Vector3(0, 0.25, 0));
    const sheet = document.createElement('canvas');
    sheet.width = w * 4;
    sheet.height = h * 2;
    const to = sheet.getContext('2d');
    // Nothing under the water is seen.
    const sea = new T.Plane(new T.Vector3(0, 1, 0), -water);
    const project = (p) => {
      const v = p.clone().project(camera);
      return [Math.round(((v.x * fw) / 2) * 10) / 10, Math.round(((-v.y * fh) / 2) * 10) / 10];
    };
    const own = { frame, feet: project(new T.Vector3()), lamps: [] };
    for (const [dir, yaw] of ANIME_YAW.entries()) {
      model.rotation.y = yaw;
      model.updateMatrixWorld(true);
      renderer.clippingPlanes = [sea];
      scene.overrideMaterial = null;
      renderer.render(scene, camera);
      const full = grab(w, h);
      toPixelArt(full, w, h);
      // Shins are this far ahead of the feet when facing the viewer, half a body to the side, the back when facing away.
      const ahead = [0.34, 0.27, 0.27, 0.2][dir];
      renderer.clippingPlanes = [sea, new T.Plane(new T.Vector3(0, 0, 1), -ahead)];
      renderer.render(scene, camera);
      const near = grab(w, h);
      const front = new ImageData(w, h);
      for (let i = 0; i < w * h; i++) {
        const x = i % w;
        const solid = (j) => near.data[j * 4 + 3] > 110;
        const line =
          full.data[i * 4 + 3] &&
          ((x && solid(i - 1)) ||
            (x < w - 1 && solid(i + 1)) ||
            (i >= w && solid(i - w)) ||
            (i < w * (h - 1) && solid(i + w)));
        if (solid(i) || (line && full.data[i * 4] === 42 && full.data[i * 4 + 1] === 30))
          front.data.set(full.data.subarray(i * 4, i * 4 + 4), i * 4);
      }
      to.putImageData(full, dir * w, 0);
      to.putImageData(front, dir * w, h);
      own.lamps.push(
        (lamps[id] ?? []).map((p) => project(new T.Vector3(...p).applyMatrix4(model.matrixWorld))),
      );
    }
    spots[id] = own;
    files[`hulls/${id}`] = sheet.toDataURL();
    // The card picture: three quarters from the front.
    model.rotation.y = -0.85;
    renderer.clippingPlanes = [];
    const size = new T.Box3().setFromObject(model).getSize(new T.Vector3());
    const wide = Math.max(size.x, size.z) * 0.98;
    renderer.setSize(192 * FINE, 192 * FINE, false);
    renderer.render(scene, cameraFor(wide, wide, 0.5, new T.Vector3(0.05, 0.3, 0.1)));
    const icon = document.createElement('canvas');
    icon.width = icon.height = 192;
    const art = grab(192, 192);
    toPixelArt(art, 192, 192);
    icon.getContext('2d').putImageData(art, 0, 0);
    files[`icons/${id}`] = icon.toDataURL();
  }
  return { files, spots };
});
for (const [name, url] of Object.entries(made.files))
  writeFileSync(`${out}${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
writeFileSync(
  fileURLToPath(new URL('apps/web/src/art/boats.json', root)),
  JSON.stringify(made.spots, null, 2) + '\n',
);
console.log(Object.keys(made.files).join(', '));
await browser.close();
