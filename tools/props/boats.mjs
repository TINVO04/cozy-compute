// The fleet as 3D models, drawn in the same pixel style and scale as the people who sit in them:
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
mkdirSync(`${out}icons`, { recursive: true });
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
  const { ANIME_YAW } = await import('/src/art/anime3d.ts');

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
  // ---- painted surfaces: planks, weave and the shade that gathers low on a hull
  let seed = 7;
  const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const surface = (w, h, draw) => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [w, h];
    draw(c.getContext('2d'), w, h);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    return new T.MeshLambertMaterial({ map, side: T.DoubleSide });
  };
  const grain = (c, w, y, h, much = 0.13) => {
    for (let i = 0; i < w / 9; i++) {
      c.fillStyle =
        chance() < 0.6 ? `rgba(40,14,20,${chance() * much})` : `rgba(255,226,170,${chance() * much})`;
      c.fillRect(chance() * w, y + chance() * h, 30 + chance() * 130, 1 + chance() * 2.5);
    }
  };
  /** Boards running along the picture, each a little different, with dark joints. */
  const boards = (color, rows, { long = 1024, gap = 'rgba(38,16,26,.72)', much } = {}) =>
    surface(long, rows * 40, (c, w) => {
      for (let i = 0; i < rows; i++) {
        c.fillStyle = color;
        c.fillRect(0, i * 40, w, 40);
        c.fillStyle = i % 2 ? 'rgba(255,220,160,.1)' : 'rgba(50,16,26,.1)';
        c.fillRect(0, i * 40, w, 40);
        grain(c, w, i * 40, 40, much);
        c.fillStyle = 'rgba(255,232,190,.22)';
        c.fillRect(0, i * 40 + 4, w, 4);
        c.fillStyle = gap;
        c.fillRect(0, i * 40, w, 4);
        c.fillRect(((i * 0.37 + 0.2) % 1) * w, i * 40, 5, 40);
      }
    });
  /** Strips woven over and under each other. */
  const weave = (light, dark, columns, rows) =>
    surface(columns * 16, rows * 16, (c, w, h) => {
      c.fillStyle = dark;
      c.fillRect(0, 0, w, h);
      for (let y = 0; y < rows; y++)
        for (let x = (y % 2) * 1; x < columns; x += 2) {
          c.fillStyle = light;
          c.fillRect(x * 16 - 7, y * 16 + 2, 30, 12);
          c.fillStyle = 'rgba(255,245,205,.4)';
          c.fillRect(x * 16 - 3, y * 16 + 3, 20, 4);
          c.fillStyle = 'rgba(60,24,20,.35)';
          c.fillRect(x * 16 - 7, y * 16 + 11, 30, 3);
        }
    });
  /** The bands of a hull from the rim down, darkening towards the water; `strakes` are the edges of its planks. */
  const sides = (bands, strakes, wood) =>
    surface(1024, 256, (c, w, h) => {
      let y = 0;
      for (const [share, color] of bands) {
        c.fillStyle = color;
        c.fillRect(0, y, w, share * h + 1);
        y += share * h;
      }
      if (wood) grain(c, w * 2, 0, h, 0.16);
      for (let i = 1; i < strakes; i++) {
        c.fillStyle = 'rgba(30,12,26,.62)';
        c.fillRect(0, (i * h) / strakes, w, 6);
        c.fillStyle = 'rgba(255,232,196,.26)';
        c.fillRect(0, (i * h) / strakes + 6, w, 6);
      }
      const shade = c.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(255,250,230,.12)');
      shade.addColorStop(0.35, 'rgba(24,12,44,0)');
      shade.addColorStop(1, 'rgba(24,12,44,.5)');
      c.fillStyle = shade;
      c.fillRect(0, 0, w, h);
    });
  /** A smooth cloth through rows of points; `flat` lays the picture on it from above, [half width, length]. */
  const cloth = (rows, m, flat) => {
    const [R, C] = [rows.length, rows[0].length];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3));
    const uv = rows.flatMap((row, j) =>
      row.flatMap(([x, , z], i) =>
        flat ? [z / flat[1] + 0.5, x / flat[0] / 2 + 0.5] : [i / (C - 1), 1 - j / (R - 1)],
      ),
    );
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const faces = [];
    for (let j = 1; j < R; j++)
      for (let i = 1; i < C; i++) {
        const [a, b, c, d] = [(j - 1) * C + i - 1, (j - 1) * C + i, j * C + i - 1, j * C + i];
        faces.push(a, c, b, b, c, d);
      }
    g.setIndex(faces);
    g.computeVertexNormals();
    return new T.Mesh(g, m);
  };
  const pipe = (points, radius, m, steps = 48) =>
    new T.Mesh(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, radius, 10),
      m,
    );
  /** A box with soft corners, standing for cushions, cabins and engines. */
  const pad = (w, h, d, r, m, x, y, z) => {
    const [a, b] = [w / 2 - r, h / 2 - r];
    const outline = new T.Shape();
    outline.moveTo(-a, -b).lineTo(a, -b).lineTo(a, b).lineTo(-a, b).closePath();
    const g = new T.ExtrudeGeometry(outline, {
      depth: d - 2 * r,
      bevelThickness: r,
      bevelSize: r,
      bevelSegments: 4,
    });
    g.translate(0, 0, r - d / 2);
    return at(new T.Mesh(g, m), x, y, z);
  };
  /**
   * An open hull. `half(u)` is half its width and `top(u)` the height of its side, `u` running from the stern (-1) to
   * the bow (1). `bands` are the colours from the rim down to the water, as shares of the height. The sides swell out
   * below the rim before they turn in, and a rim as thick as `gunwale` runs all the way round.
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
    strakes = 0,
    wood = false,
    skinned,
    gunwale = 0.042,
    round = false,
  }) {
    const g = new T.Group();
    const N = 48;
    // Blunt ends need their points close together there.
    const us = Array.from({ length: N + 1 }, (_, i) => (i / N) * 2 - 1).map((u) =>
      round ? Math.sin((u * Math.PI) / 2) : u,
    );
    const z = (u) => shift + (u * long) / 2;
    const belly = (v) => flare + (1 - flare) * Math.sqrt(1 - (1 - v) ** 2) + 0.05 * Math.sin(v * Math.PI);
    const lean = (u, v) => z(u) - Math.sign(u) * long * 0.05 * Math.abs(u) ** 5 * (1 - v) ** 1.4;
    /** The floor and what stands on it keep inside the leaning ends. */
    const within = (u, v) => shift + (lean(u, v) - shift) * 0.985;
    const shares = [1, 0.86, 0.72, 0.58, 0.44, 0.3, 0.15, 0];
    const point = (s, u, v) => [
      s * Math.max(0, half(u) * belly(v)),
      water + (top(u) - water) * v,
      // Stem and stern lean in towards the water.
      lean(u, v),
    ];
    const outside = skinned ?? sides(bands, strakes, wood);
    const lining = typeof inside === 'string' ? boards(inside, 4) : inside;
    const rail = typeof rim === 'string' ? paint(rim, 0.1) : rim;
    for (const s of [1, -1]) {
      g.add(
        cloth(
          shares.map((v) => us.map((u) => point(s, u, v))),
          outside,
        ),
      );
      const inner = us.map((u) => [s * Math.max(0, half(u) - thick), top(u), z(u)]);
      const middle = us.map((u) => [s * Math.max(0, half(u) * 0.95 - thick), top(u) * 0.5, within(u, 0.5)]);
      const low = us.map((u) => [s * Math.max(0, half(u) * 0.84 - thick), 0, within(u, 0)]);
      g.add(cloth([inner, middle, low], lining));
      g.add(
        pipe(
          us.map((u) => [s * Math.max(0, half(u) - thick / 2), top(u), z(u)]),
          gunwale,
          rail,
          72,
        ),
      );
    }
    const across = [-1, -0.5, 0, 0.5, 1];
    g.add(
      cloth(
        across.map((k) => us.map((u) => [k * Math.max(0, half(u) * 0.86 - thick), 0, within(u, 0)])),
        typeof floor === 'string' ? boards(floor, Math.max(5, planks + 1)) : floor,
        [Math.max(...us.map(half)), long],
      ),
    );
    // The rims meet in a round knob at a pointed end.
    for (const u of [-1, 1]) if (half(u) < 0.2) g.add(ball(gunwale * 1.04, rail, 0, top(u), z(u)));
    // The flat ends of the boat.
    for (const u of [-1, 1]) {
      if (half(u) < 0.03) continue;
      g.add(
        cloth(
          shares.map((v) =>
            [-1, -0.5, 0, 0.5, 1].map((k) => {
              const [x, y, d] = point(1, u, v);
              return [x * k, y, d];
            }),
          ),
          outside,
        ),
      );
      g.add(
        pipe(
          [-1, 0, 1].map((k) => [k * half(u), top(u), z(u)]),
          gunwale,
          rail,
          8,
        ),
      );
    }
    return g;
  }
  /** A closed deck from `u0` to `u1`, crowned in the middle. */
  const deck = ({ long, shift = 0, half, top }, u0, u1, color, crown = 0.05, inset = 0.04) => {
    const g = new T.Group();
    const M = 18;
    const rows = [-1, -0.8, -0.5, 0, 0.5, 0.8, 1].map((k) =>
      Array.from({ length: M + 1 }, (_, i) => {
        const u = u0 + ((u1 - u0) * i) / M;
        const w = Math.max(0, half(u) - inset);
        return [w * k, top(u) + crown * (1 - k * k), shift + (u * long) / 2];
      }),
    );
    g.add(cloth(rows, typeof color === 'string' ? paint(color) : color, [half(0), long]));
    // The edge the deck ends in, down to the floor.
    const end = rows.map((r) => r[0]);
    g.add(
      cloth([end, end.map(([x, , z]) => [x * 0.9, 0, z])], paint('#4a2630')),
      pipe(end, 0.022, paint('#e9c088'), 12),
    );
    return g;
  };
  /** A seat with its front edge under the knees. */
  const bench = (wide, color, y = 0.3, z = -0.04, d = 0.3) => box(wide, 0.05, d, paint(color, 0.05), 0, y, z);

  // ---------------------------------------------------------------- the boats
  const lamps = {};
  // Split-colour canvas banding and curved deck trim follow the same sheer as the hull.
  function trim(s, from, to, k, rise, radius, material) {
    const points = Array.from({ length: 17 }, (_, i) => {
      const u = from + ((to - from) * i) / 16;
      return new T.Vector3(s.half(u) * k, s.top(u) + rise, (s.shift ?? 0) + (u * s.long) / 2);
    });
    return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 24, radius, 8), material);
  }
  function lifebuoy(x, y, z, radius, side = false, color = '#ff532b') {
    const g = new T.Group();
    for (let i = 0; i < 8; i++) {
      const arc = new T.TorusGeometry(radius, radius * 0.32, 8, 6, Math.PI / 4);
      const part = new T.Mesh(arc, paint(i % 2 ? '#fff7db' : color, 0.16));
      part.rotation.z = (i * Math.PI) / 4;
      g.add(part);
    }
    if (side) g.rotation.y = Math.PI / 2;
    else g.rotation.x = Math.PI / 2;
    return at(g, x, y, z);
  }
  const gilt = paint('#ffbd47', 0.26);
  const ivory = paint('#fff2d9', 0.12);
  /** A bumper hanging over the side on two cords. */
  function fender(s, u, side, color, band, out = 0.05) {
    const g = new T.Group();
    const body = new T.Mesh(new T.CapsuleGeometry(0.085, 0.36, 6, 12), paint(color, 0.08));
    body.rotation.x = Math.PI / 2;
    g.add(body);
    for (const z of [-0.13, 0.13]) {
      g.add(at(new T.Mesh(new T.TorusGeometry(0.087, 0.018, 6, 16), paint(band)), 0, 0, z));
      g.add(tube(0.012, 0.012, 0.24, paint('#f1dfc0'), -side * 0.03, 0.14, z, 6));
    }
    return at(g, side * (s.half(u) * 1.02 + out), s.top(u) - 0.22, (s.shift ?? 0) + (u * s.long) / 2);
  }
  /** A barrel roof over the points of an arch, with its two ends closed or open. */
  function arched(wide, high, from, to, y, m, thick = 0.05, ends, ribs = []) {
    const g = new T.Group();
    const arch = (k, z) =>
      Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI;
        const [c, n] = [Math.cos(a), Math.sin(a)];
        return [Math.sign(c) * Math.abs(c) ** 0.72 * (wide - k), y + n ** 0.8 * (high - k), z];
      });
    const zs = [from, (from + to) / 2, to];
    g.add(
      cloth(
        zs.map((z) => arch(0, z)),
        m,
      ),
      cloth(
        zs.map((z) => arch(thick, z)),
        paint('#5a3326'),
      ),
    );
    for (const z of [from, to, ...ribs]) {
      g.add(
        pipe(
          arch(ribs.includes(z) ? 0 : thick / 2, z),
          thick * (ribs.includes(z) ? 0.5 : 0.75),
          ends ?? paint('#f0cf86'),
          32,
        ),
      );
    }
    return g;
  }
  function pilotSeat(color, trimColor) {
    const seat = new T.Group();
    seat.add(
      pad(0.65, 0.29, 0.42, 0.05, paint(color), 0, 0.15, -0.07),
      pad(0.69, 0.075, 0.42, 0.03, ivory, 0, 0.31, -0.07),
      pad(0.69, 0.43, 0.12, 0.048, paint(color), 0, 0.53, -0.31),
      pad(0.72, 0.075, 0.14, 0.03, trimColor, 0, 0.75, -0.31),
      pad(0.72, 0.5, 0.24, 0.05, paint(color), 0, 0.25, 0.89),
      pad(0.76, 0.06, 0.26, 0.024, trimColor, 0, 0.53, 0.89),
    );
    const wheel = ring(0.155, 0.026, paint('#182239'), 0, 0.56, 0.67);
    wheel.rotation.x = -0.5;
    seat.add(wheel, pad(0.28, 0.035, 0.04, 0.014, trimColor, 0, 0.56, 0.67));
    return seat;
  }
  const BOATS = {
    // A round basket boat of woven bamboo, sealed with resin, the kind fishermen spin about in near the shore.
    boat_coracle: () => {
      const g = new T.Group();
      const cane = paint('#f3cf82', 0.08);
      // A ring of cloth, not a hull, so that the weave runs evenly all the way round.
      const round = (list, m) =>
        cloth(
          list.map(([r, y]) =>
            Array.from({ length: 73 }, (_, i) => {
              const a = (i / 72) * Math.PI * 2;
              return [Math.cos(a) * r, y, Math.sin(a) * r];
            }),
          ),
          m,
        );
      g.add(
        round(
          [
            [1.05, 0.46],
            [1.07, 0.32],
            [1.03, 0.16],
            [0.93, 0.02],
            [0.78, -0.07],
          ],
          weave('#e0a552', '#8b4f26', 84, 7),
        ),
        round(
          [
            [0.99, 0.46],
            [0.98, 0.28],
            [0.88, 0.1],
            [0.7, 0.01],
            [0, 0],
          ],
          weave('#b9793a', '#6b3a22', 64, 12),
        ),
      );
      const hoop = (r, t, y, m) => {
        const o = ring(r, t, m, 0, y, 0);
        o.geometry = new T.TorusGeometry(r, t, 10, 64);
        o.rotation.x = Math.PI / 2;
        return o;
      };
      g.add(hoop(1.03, 0.07, 0.47, cane), hoop(1.075, 0.03, 0.27, paint('#13857f')));
      // Cord bound round the rim.
      for (let i = 0; i < 18; i++) {
        const a = ((i + 0.5) / 18) * Math.PI * 2;
        const cord = new T.Mesh(
          new T.TorusGeometry(0.076, 0.022, 6, 14),
          paint(i % 3 ? '#8a4f24' : '#13857f'),
        );
        cord.rotation.y = -a;
        g.add(at(cord, Math.cos(a) * 1.03, 0.47, Math.sin(a) * 1.03));
      }
      // Bent ribs meeting under the seat.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI;
        const rib = [
          [-0.97, 0.42],
          [-0.86, 0.11],
          [-0.5, 0.025],
          [0.5, 0.025],
          [0.86, 0.11],
          [0.97, 0.42],
        ].map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r]);
        g.add(pipe(rib, 0.024, paint('#d79a4c'), 40));
      }
      // A seat of split bamboo.
      for (let i = 0; i < 4; i++) {
        const cane2 = tube(
          0.045,
          0.045,
          1.78,
          paint(i % 2 ? '#e9bd70' : '#d9a553'),
          0,
          0.3,
          -0.21 + i * 0.09,
        );
        cane2.rotation.z = Math.PI / 2;
        g.add(cane2);
      }
      for (const x of [-0.6, 0.6]) g.add(pad(0.12, 0.13, 0.4, 0.02, paint('#13857f'), x, 0.3, -0.08));
      g.add(lifebuoy(-0.5, 0.5, -0.62, 0.21));
      for (const [r, y] of [
        [0.09, 0.06],
        [0.15, 0.06],
        [0.21, 0.06],
        [0.17, 0.11],
      ])
        g.add(at(hoop(r, 0.032, 0, paint('#ffdc94')), -0.42, y, 0.5));
      const net = ball(0.23, paint('#3f8f83'), 0.45, 0.08, -0.55);
      net.scale.y = 0.6;
      g.add(net);
      for (const [x, z] of [
        [0.33, -0.45],
        [0.5, -0.42],
        [0.52, -0.62],
      ])
        g.add(ball(0.06, paint('#ff7a4a', 0.1), x, 0.2, z));
      return { model: g, frame: [120, 112], water: -0.06 };
    },
    // A Vietnamese river sampan: stout planks, painted eyes, a palm roof over the stern and lanterns.
    boat_sampan: () => {
      const s = {
        long: 4.1,
        shift: -0.1,
        half: (u) => 0.67 * (1 - (u > 0 ? 0.95 : 0.3) * Math.abs(u) ** 2.7),
        top: (u) => 0.4 + (u > 0 ? 0.3 : 0.1) * Math.abs(u) ** 2.4,
      };
      const g = new T.Group();
      g.add(
        hull({
          ...s,
          water: -0.1,
          flare: 0.66,
          bands: [
            [0.2, '#c9472f'],
            [0.07, '#f6d684'],
            [0.73, '#a8612f'],
          ],
          strakes: 5,
          wood: true,
          rim: '#f0b978',
          gunwale: 0.068,
          thick: 0.07,
          inside: '#8a4a30',
          floor: '#b0703c',
          planks: 6,
        }),
        deck(s, 0.66, 0.99, boards('#c98544', 9), 0.03, 0.05),
      );
      for (const [z, d] of [
        [-0.06, 0.32],
        [0.86, 0.24],
      ])
        g.add(
          pad(1.22, 0.08, d, 0.02, paint('#eab674'), 0, 0.31, z),
          box(1.14, 0.2, 0.05, paint('#7a4028'), 0, 0.16, z),
        );
      // Ribs along the sides.
      for (const z of [-0.45, 0.35, 0.62, 1.1])
        for (const side of [-1, 1]) {
          const u = ((z - s.shift) * 2) / s.long;
          g.add(
            box(0.05, s.top(u), 0.07, paint('#d9995a'), side * (s.half(u) * 0.92 - 0.06), s.top(u) / 2, z),
          );
        }
      // The eyes every river boat looks ahead with.
      for (const x of [1, -1]) {
        const u = 0.74;
        const [px, pz] = [x * (s.half(u) * 1.0), s.shift + (u * s.long) / 2];
        const white = ball(0.11, paint('#fff8e6', 0.25), px, 0.36, pz);
        white.scale.set(0.42, 0.8, 1.2);
        const dark = ball(0.056, paint('#1d1722'), px + x * 0.035, 0.36, pz + 0.03);
        dark.scale.set(0.5, 1, 1);
        g.add(white, dark);
      }
      // Roof of woven palm on bent bamboo, low enough to see over.
      g.add(
        arched(
          0.56,
          0.62,
          -1.62,
          -0.66,
          0.38,
          weave('#eab95f', '#a9692f', 24, 40),
          0.05,
          paint('#137570'),
          [-0.98, -1.3],
        ),
      );
      const basket = tube(0.16, 0.21, 0.2, weave('#e0ad58', '#8b5a2a', 20, 5), -0.38, 0.1, 0.52, 18);
      g.add(basket);
      for (const [x, z, c] of [
        [-0.44, 0.48, '#7cc46a'],
        [-0.32, 0.47, '#ff9f4a'],
        [-0.38, 0.59, '#ffd34d'],
      ])
        g.add(ball(0.078, paint(c, 0.1), x, 0.23, z));
      g.add(
        tube(0.018, 0.018, 0.4, paint('#5d381b'), 0.2, 0.76, 1.5),
        ball(0.1, paint('#ff5a3c', 0.6), 0.2, 0.98, 1.5),
        tube(0.06, 0.06, 0.04, gilt, 0.2, 1.08, 1.5),
      );
      lamps.boat_sampan = [[0.2, 0.98, 1.5]];
      for (const side of [-1, 1]) {
        const x = side * 0.57;
        g.add(
          fender(s, -0.24, side, '#f3efe6', '#3d7f9c'),
          fender(s, 0.58, side, '#f3efe6', '#3d7f9c'),
          ball(0.115, paint('#ff4026', 0.42), x, 0.75, -0.62),
          tube(0.075, 0.075, 0.05, gilt, x, 0.88, -0.62),
          tube(0.023, 0.046, 0.13, gilt, x, 0.58, -0.62),
        );
        lamps.boat_sampan.push([x, 0.75, -0.62]);
      }
      g.add(lifebuoy(0.34, 0.37, 0.86, 0.19));
      return { model: g, frame: [196, 172], water: -0.1 };
    },
    // The sampan in its Christmas coat: red and white, a lit tree at the bow and lamps all along the rim.
    boat_noel: () => {
      const s = {
        long: 4.1,
        shift: -0.1,
        half: (u) => 0.67 * (1 - (u > 0 ? 0.95 : 0.3) * Math.abs(u) ** 2.7),
        top: (u) => 0.4 + (u > 0 ? 0.3 : 0.14) * Math.abs(u) ** 2.4,
      };
      const g = new T.Group();
      const gold = paint('#f2bb3d', 0.25);
      g.add(
        hull({
          ...s,
          water: -0.1,
          flare: 0.66,
          strakes: 5,
          wood: true,
          gunwale: 0.068,
          thick: 0.07,
          bands: [
            [0.24, '#fff7ee'],
            [0.1, '#f2bb3d'],
            [0.66, '#c8202c'],
          ],
          rim: '#fffaf2',
          inside: '#a86a36',
          floor: '#c08a4e',
          planks: 6,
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
      for (let i = 0; i < 5; i++) {
        const ray = tube(0.065, 0, 0.155, paint('#ffcd38', 0.8), 0, 0, 0, 5);
        const a = (2 * Math.PI * i) / 5;
        ray.rotation.z = a;
        g.add(at(ray, -Math.sin(a) * 0.078, 1.16 + Math.cos(a) * 0.078, 1.02));
      }
      for (const side of [-1, 1]) {
        g.add(trim(s, -0.92, 0.95, side, 0.015, 0.052, paint('#0b6246')));
        for (const z of [-1.24, -0.56, 0.54, 1.22]) {
          const u = ((z - s.shift) * 2) / s.long;
          const x = side * s.half(u);
          for (const a of [-1, 1]) {
            const bow = ball(0.09, paint('#f82d46', 0.12), x, s.top(u), z + a * 0.077);
            bow.scale.set(0.74, 0.93, 1.12);
            g.add(bow);
          }
          g.add(ball(0.065, gold, x + side * 0.055, s.top(u), z));
        }
      }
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
          g.add(ball(0.061, paint(hues[i % 4], 0.95), ...spot));
          if (i % 4 === 1) lamps.boat_noel.push(spot);
        }
      for (const x of [1, -1])
        g.add(
          tube(0.016, 0.016, 0.5, gold, x * 0.3, 0.7, -1.5),
          ball(0.07, paint('#ffcf5a', 1), x * 0.3, 0.98, -1.5),
        );
      return { model: g, frame: [196, 172], water: -0.1 };
    },
    // A fast launch: deep blue hull in a thick pale collar, teak seats and a big outboard engine.
    boat_cutter: () => {
      const s = {
        long: 4.4,
        shift: 0.2,
        half: (u) => (u < 0 ? 0.84 : 0.84 * (1 - u ** 3.1)),
        top: (u) => 0.42 + 0.2 * Math.max(0, u) ** 2,
      };
      const g = new T.Group();
      const steel = paint('#c9d3de');
      const dark = paint('#27303f');
      const teak = boards('#b8653c', 6);
      const collar = paint('#eef2f6', 0.08);
      g.add(
        hull({
          ...s,
          water: -0.12,
          flare: 0.62,
          thick: 0.12,
          bands: [
            [0.3, '#2f8fe0'],
            [0.1, '#f4f8fc'],
            [0.12, '#2f8fe0'],
            [0.48, '#1c4690'],
          ],
          rim: collar,
          gunwale: 0.125,
          inside: paint('#6f7d92'),
          floor: '#a9714a',
          planks: 8,
        }),
        deck(s, 0.36, 0.97, '#f4f7fa', 0.1, 0.1),
        // The helm seat and the bench behind it.
        pad(1.16, 0.26, 0.36, 0.04, paint('#6b3428'), 0, 0.15, -0.08),
        pad(1.2, 0.1, 0.4, 0.045, teak, 0, 0.31, -0.08),
        pad(1.2, 0.36, 0.13, 0.05, paint('#c9774a'), 0, 0.53, -0.33),
        pad(1.3, 0.24, 0.42, 0.04, paint('#6b3428'), 0, 0.14, -1.22),
        pad(1.34, 0.1, 0.46, 0.045, teak, 0, 0.31, -1.22),
        pad(1.34, 0.34, 0.13, 0.05, paint('#c9774a'), 0, 0.51, -1.5),
        // Dashboard.
        pad(1.24, 0.34, 0.3, 0.07, dark, 0, 0.42, 0.88),
      );
      for (const side of [-1, 1]) {
        g.add(
          trim(s, 0.42, 0.9, side * 0.34, 0.105, 0.036, paint('#2f8fe0')),
          fender(s, -0.42, side, '#ffd34d', '#27303f', 0.13),
          fender(s, 0.14, side, '#ffd34d', '#27303f', 0.13),
          ball(0.05, paint(side > 0 ? '#ff4b3e' : '#3ddc84', 0.7), side * 0.72, 0.6, 1.0),
        );
        // Dark patches and the rope along the collar.
        for (const u of [-0.8, -0.14, 0.42]) {
          const patch = new T.Mesh(new T.CylinderGeometry(0.131, 0.131, 0.16, 16), paint('#7f8fa4'));
          patch.rotation.x = Math.PI / 2;
          g.add(at(patch, side * (s.half(u) - 0.06), s.top(u), s.shift + (u * s.long) / 2));
        }
      }
      const glass = new T.MeshLambertMaterial({
        color: '#8fd4f2',
        emissive: '#8fd4f2',
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.72,
        side: T.DoubleSide,
      });
      // One curved pane in a steel frame.
      const pane = (r, y, z0) =>
        Array.from({ length: 13 }, (_, i) => {
          const a = (i / 12 - 0.5) * Math.PI * 0.94;
          return [Math.sin(a) * r, y, z0 + Math.cos(a) * 0.42];
        });
      g.add(
        cloth([pane(0.62, 0.84, 0.6), pane(0.68, 0.52, 0.78)], glass),
        pipe(pane(0.62, 0.84, 0.6), 0.026, steel, 30),
        pipe(pane(0.68, 0.52, 0.78), 0.03, steel, 30),
      );
      const wheel = ring(0.15, 0.026, paint('#11151d'), 0, 0.6, 0.64);
      wheel.rotation.x = -0.7;
      g.add(wheel);
      // Outboard engine.
      g.add(
        pad(0.46, 0.46, 0.5, 0.12, paint('#e4e9ef'), 0, 0.66, -2.24),
        pad(0.48, 0.1, 0.52, 0.045, paint('#2f8fe0'), 0, 0.56, -2.24),
        pad(0.38, 0.16, 0.42, 0.05, dark, 0, 0.4, -2.24),
        box(0.2, 0.5, 0.2, dark, 0, 0.12, -2.3),
        box(0.12, 0.05, 0.22, dark, 0, 0.93, -2.22),
      );
      lamps.boat_cutter = [];
      for (const x of [0.24, -0.24]) {
        g.add(
          tube(0.075, 0.09, 0.1, steel, x, 0.64, 1.66),
          ball(0.075, paint('#ffe9a8', 0.8), x, 0.68, 1.72),
        );
        lamps.boat_cutter.push([x, 0.68, 1.72]);
      }
      return { model: g, frame: [214, 184], water: -0.12 };
    },
    // The golden flagship, a deep-sea steamer: brass-bound black hull, round-roofed cabin, tall funnel, radar and
    // searchlights.
    boat_trawler: () => {
      const s = {
        long: 6.2,
        shift: 0.05,
        half: (u) =>
          u < -0.35
            ? 1.16 * (1 - 0.34 * ((-u - 0.35) / 0.65) ** 2.4)
            : 1.16 * (1 - ((u + 0.35) / 1.35) ** 3.4),
        top: (u) => 0.52 + 0.38 * Math.max(0, u) ** 2.2 + 0.14 * Math.max(0, -u) ** 3,
      };
      const gold = paint('#f1b636', 0.2);
      const navy = paint('#27375c');
      const cream = paint('#f3dcb0');
      const glow = paint('#ffe08a', 0.9);
      const g = new T.Group();
      g.add(
        hull({
          ...s,
          water: -0.2,
          flare: 0.62,
          thick: 0.12,
          bands: [
            [0.16, '#2c3550'],
            [0.09, '#f5bd3e'],
            [0.42, '#2c3550'],
            [0.06, '#f5bd3e'],
            [0.27, '#8e2f33'],
          ],
          strakes: 4,
          rim: '#f3ead6',
          gunwale: 0.1,
          inside: '#6b3b34',
          floor: '#b87c48',
          planks: 11,
        }),
        deck(s, 0.5, 0.98, boards('#c08a52', 13), 0.05, 0.1),
        // The captain's chair and wheel stand in the open, so whoever steers is seen from every side.
        pad(0.66, 0.28, 0.4, 0.04, paint('#6b2430'), 0, 0.14, -0.08),
        pad(0.7, 0.1, 0.44, 0.045, paint('#c93f49'), 0, 0.31, -0.08),
        pad(0.7, 0.5, 0.13, 0.05, paint('#c93f49'), 0, 0.58, -0.32),
        pad(0.76, 0.08, 0.17, 0.03, gold, 0, 0.85, -0.32),
        pad(0.56, 0.5, 0.24, 0.04, paint('#6b3b2a'), 0, 0.25, 0.94),
        pad(0.62, 0.07, 0.3, 0.03, gold, 0, 0.52, 0.94),
      );
      const helm = new T.Group();
      helm.add(ring(0.21, 0.032, paint('#9a5a30'), 0, 0, 0), ball(0.055, gold, 0, 0, 0));
      for (let i = 0; i < 4; i++) {
        const spoke = tube(0.016, 0.016, 0.56, paint('#9a5a30'), 0, 0, 0, 6);
        spoke.rotation.z = (i / 4) * Math.PI;
        helm.add(spoke);
      }
      helm.rotation.x = -0.35;
      g.add(at(helm, 0, 0.6, 0.72));
      // Cabin under a round roof, its windows lit.
      g.add(
        pad(1.46, 0.6, 1.24, 0.06, cream, 0, 0.3, -1.52),
        pad(1.5, 0.1, 1.28, 0.03, gold, 0, 0.08, -1.52),
        arched(0.86, 0.38, -2.24, -0.8, 0.6, navy, 0.06, gold),
        cloth(
          [0, 1].map((k) =>
            Array.from({ length: 13 }, (_, i) => {
              const a = (i / 12) * Math.PI;
              return [Math.cos(a) * 0.76, 0.6 + k * Math.sin(a) * 0.32, -0.86];
            }),
          ),
          cream,
        ),
      );
      const pane = (w, h, x, y, z, turned) => {
        const o = new T.Group();
        o.add(pad(w + 0.07, h + 0.07, 0.05, 0.02, gold, 0, 0, 0), pad(w, h, 0.07, 0.02, glow, 0, 0, 0));
        if (turned) o.rotation.y = Math.PI / 2;
        return at(o, x, y, z);
      };
      for (const z of [-1.92, -1.52, -1.12])
        for (const x of [1, -1]) g.add(pane(0.24, 0.24, x * 0.73, 0.38, z, true));
      for (const x of [-0.42, 0.42]) g.add(pane(0.26, 0.26, x, 0.42, -0.9), pane(0.26, 0.26, x, 0.42, -2.14));
      g.add(
        pad(0.34, 0.56, 0.06, 0.02, paint('#8a4a2c'), 0, 0.31, -0.89),
        ball(0.03, gold, 0.1, 0.32, -0.85),
      );
      // The funnel behind the cabin, banded in brass, with its whistle.
      g.add(
        tube(0.24, 0.2, 1.36, paint('#8d98ad'), 0, 0.78, -2.46, 20),
        tube(0.225, 0.22, 0.2, paint('#c93f49'), 0, 1.02, -2.46, 20),
        tube(0.235, 0.232, 0.07, gold, 0, 1.15, -2.46, 20),
        tube(0.25, 0.246, 0.07, gold, 0, 0.89, -2.46, 20),
        tube(0.23, 0.27, 0.16, gold, 0, 1.46, -2.46, 20),
        tube(0.19, 0.19, 0.02, paint('#191521'), 0, 1.55, -2.46, 20),
        tube(0.03, 0.03, 0.5, gold, 0.3, 0.95, -2.42, 8),
      );
      // Radar on the roof.
      g.add(
        tube(0.035, 0.03, 0.26, paint('#dfe6ee'), 0, 1.06, -1.2, 8),
        pad(0.58, 0.09, 0.1, 0.03, ivory, 0, 1.21, -1.2),
      );
      // Brass posts and rail aft, bumpers and buoys along the side.
      for (const side of [-1, 1]) {
        g.add(
          trim(s, -0.95, -0.28, side * 0.95, 0.24, 0.026, gold),
          fender(s, -0.5, side, '#ffc93c', '#27303f', 0.12),
          fender(s, 0.0, side, '#ffc93c', '#27303f', 0.12),
          fender(s, 0.44, side, '#ffc93c', '#27303f', 0.12),
          lifebuoy(side * 0.79, 0.86, -1.52, 0.2, true),
        );
        for (const u of [-0.94, -0.78, -0.62, -0.46, -0.3])
          g.add(
            tube(
              0.02,
              0.02,
              0.26,
              gold,
              side * s.half(u) * 0.95,
              s.top(u) + 0.12,
              s.shift + (u * s.long) / 2,
              6,
            ),
          );
      }
      // Foredeck: hatch, capstan and coiled rope.
      g.add(
        pad(0.62, 0.14, 0.5, 0.03, paint('#8a4a2c'), 0, 0.72, 1.98),
        pad(0.68, 0.05, 0.56, 0.02, gold, 0, 0.68, 1.98),
        tube(0.12, 0.1, 0.2, gold, 0, 0.92, 2.52),
        tube(0.14, 0.14, 0.05, paint('#27303f'), 0, 1.03, 2.52),
      );
      for (const [r, y] of [
        [0.1, 0.045],
        [0.17, 0.045],
        [0.14, 0.09],
      ]) {
        const coil = ring(r, 0.034, paint('#f0d49a'), -0.62, y, 0.62);
        coil.rotation.x = Math.PI / 2;
        g.add(coil);
      }
      lamps.boat_trawler = [];
      for (const [x, z] of [
        [0.5, 2.3],
        [-0.5, 2.3],
        [0.78, -2.42],
        [-0.78, -2.42],
      ]) {
        const u = ((z - s.shift) * 2) / s.long;
        const [px, py] = [Math.sign(x) * Math.min(Math.abs(x), s.half(u) - 0.08), s.top(u)];
        // Searchlights ahead, lanterns behind.
        if (z > 0) {
          const drum = tube(0.13, 0.15, 0.2, gold, px, py + 0.27, z);
          drum.rotation.x = Math.PI / 2;
          g.add(drum, ball(0.12, paint('#fff0b8', 0.9), px, py + 0.27, z + 0.08));
          g.add(tube(0.04, 0.03, 0.22, paint('#27303f'), px, py + 0.1, z, 8));
        } else
          g.add(
            tube(0.022, 0.022, 0.4, gold, px, py + 0.18, z, 6),
            ball(0.1, paint('#ffcf5a', 0.9), px, py + 0.42, z),
            tube(0.09, 0.03, 0.08, gold, px, py + 0.54, z),
          );
        lamps.boat_trawler.push([px, py + (z > 0 ? 0.27 : 0.42), z]);
      }
      return { model: g, frame: [330, 270], water: -0.2 };
    },
    // Twin wave-piercing bows, a swept windshield and a sonar dome on the rear crossbeam.
    boat_manta: () => {
      const g = new T.Group();
      const navy = paint('#132d50');
      const orange = paint('#ff7527', 0.16);
      const cyan = paint('#48fff1', 0.55);
      const pontoon = {
        long: 5.9,
        shift: 0.07,
        half: (u) => 0.32 * (1 - Math.max(0, u) ** 3),
        top: (u) => 0.49 + 0.22 * Math.max(0, u) ** 2,
      };
      lamps.boat_manta = [];
      for (const side of [-1, 1]) {
        const x = side * 0.94;
        const pod = hull({
          ...pontoon,
          water: -0.12,
          flare: 0.52,
          bands: [
            [0.21, '#f1ffff'],
            [0.34, '#08adad'],
            [0.09, '#63fff3'],
            [0.36, '#132d50'],
          ],
          rim: '#fffbee',
          inside: '#167d92',
          floor: '#153954',
        });
        pod.add(
          deck(pontoon, -1, 1, '#0ab8b0', 0.1, 0.025),
          trim(pontoon, -0.94, 0.96, 0, 0.101, 0.044, ivory),
          trim(pontoon, 0.34, 0.92, 0.52 * side, 0.08, 0.032, orange),
          box(0.48, 0.48, 0.47, navy, 0, 0.25, -2.81),
          box(0.49, 0.12, 0.49, orange, 0, 0.55, -2.81),
          ring(0.15, 0.034, cyan, 0, 0.24, -3.05),
        );
        // Foils sweep back from both hulls.
        for (const [offset, color] of [
          [0, navy],
          [0.09, orange],
          [0.18, ivory],
        ]) {
          pod.add(
            skin(
              [
                [0, 0.56, -1.1 + offset],
                [side * 0.18, 1.23, -2.45 + offset],
              ],
              [
                [0, 0.56, -1.84 + offset],
                [side * 0.18, 1.23, -2.62 + offset],
              ],
              color,
            ),
          );
        }
        g.add(at(pod, x, 0, 0));
        const spot = [x, 0.73, 2.34];
        g.add(ball(0.093, cyan, ...spot));
        lamps.boat_manta.push(spot);
      }
      g.add(
        box(1.58, 0.12, 3.36, navy, 0, 0, -0.32),
        box(1.46, 0.04, 3.3, boards('#c98a52', 8), 0, 0.08, -0.32),
        pilotSeat('#144766', orange),
        box(1.5, 0.42, 0.93, ivory, 0, 0.33, -1.87),
        box(1.55, 0.08, 1.02, navy, 0, 0.55, -1.87),
        tube(0.45, 0.3, 0.27, ivory, 0, 0.72, -1.87),
        tube(0.37, 0.37, 0.13, navy, 0, 0.91, -1.87),
        ball(0.32, paint('#139aad', 0.22), 0, 0.99, -1.87),
        box(1.54, 0.4, 0.43, ivory, 0, 0.33, 1.23),
      );
      for (const [r, y] of [
        [0.36, 1.01],
        [0.24, 1.23],
      ]) {
        const scan = ring(r, 0.032, cyan, 0, y, -1.87);
        scan.rotation.x = Math.PI / 2;
        g.add(scan);
      }
      for (const side of [-1, 1]) {
        const foot = [
          [0, 0.54, 1.47],
          [0.58 * side, 0.54, 1.21],
          [0.77 * side, 0.53, 0.3],
        ];
        const crest = [
          [0, 0.81, 1.2],
          [0.51 * side, 0.78, 0.99],
          [0.77 * side, 0.58, 0.3],
        ];
        g.add(
          skin(foot, crest, paint('#127ea0', 0.1)),
          skin(
            crest,
            crest.map(([x, y, z]) => [x, y + 0.035, z]),
            navy,
          ),
          box(0.13, 0.08, 0.97, orange, 0.46 * side, 0.61, -1.87),
        );
      }
      lamps.boat_manta.push([0, 1.27, -1.87]);
      return { model: g, frame: [272, 222], water: -0.12 };
    },
    // A lacquered pleasure barge. A crescent cradles the stern jewel; petal lanterns float at the bow.
    boat_luna: () => {
      const s = {
        long: 6.2,
        half: (u) => 0.99 * (1 - Math.abs(u) ** 2.7),
        top: (u) => 0.42 + 0.67 * Math.abs(u) ** 3.5,
      };
      const g = new T.Group();
      const plum = paint('#532469');
      const pearl = paint('#fff1ab', 0.75);
      g.add(
        hull({
          ...s,
          water: -0.12,
          flare: 0.68,
          thick: 0.095,
          bands: [
            [0.12, '#ffc85c'],
            [0.29, '#9b4bcc'],
            [0.08, '#ffb5af'],
            [0.36, '#352057'],
            [0.15, '#db793a'],
          ],
          rim: '#ffdb75',
          inside: '#552960',
          floor: '#c67865',
          planks: 7,
        }),
        deck(s, 0.42, 1, '#612576'),
        deck(s, -0.42, -1, '#612576'),
        pilotSeat('#923f91', gilt),
      );
      lamps.boat_luna = [];
      for (const side of [-1, 1]) {
        g.add(trim(s, -0.99, 0.99, side, 0.035, 0.044, gilt));
        for (const sign of [-1, 1]) {
          g.add(trim(s, 0.44 * sign, 0.98 * sign, 0.63 * side, 0.051, 0.028, gilt));
          const x = side * s.half(0.4);
          const z = sign * 1.24;
          g.add(
            tube(0.054, 0.028, 0.4, gilt, x, 0.62, z),
            ball(0.097, pearl, x, 0.88, z),
            tube(0.12, 0, 0.13, gilt, x, 1.012, z),
          );
          lamps.boat_luna.push([x, 0.88, z]);
        }
        for (let i = -3; i <= 3; i++) {
          const gem = box(
            0.068,
            0.119,
            0.119,
            i % 2 ? gilt : pearl,
            side * (s.half(i * 0.1) - 0.04),
            0.28,
            i * 0.31,
          );
          gem.rotation.x = Math.PI / 4;
          g.add(gem);
        }
      }
      // Gilded crescent, cut from two arcs that meet at their tips.
      const arc = (radius, x) =>
        Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32 - 0.5) * Math.PI * 1.27;
          const depth = 0.61 - radius * Math.cos(a / 1.27) ** 2;
          return [x, 1.35 - depth * Math.cos(a + 0.29), depth * Math.sin(a + 0.29)];
        });
      const moon = at(new T.Group(), 0, 0, -2.11);
      // Half turned, so that it reads as a crescent from every side.
      moon.rotation.y = 0.75;
      for (const side of [-1, 1]) moon.add(skin(arc(0, side * 0.07), arc(0.225, side * 0.07), gilt));
      moon.add(skin(arc(0, -0.07), arc(0, 0.07), gilt), skin(arc(0.225, -0.07), arc(0.225, 0.07), gilt));
      g.add(
        moon,
        tube(0.34, 0.23, 0.22, plum, 0, 0.7, -2.11),
        ball(0.224, paint('#b066ff', 0.42), 0, 1.35, -2.11),
        ring(0.27, 0.025, gilt, 0, 1.35, -2.11),
      );
      for (const [z, y, r] of [
        [2.07, 0.74, 0.44],
        [-2.11, 0.78, 0.4],
      ]) {
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5;
          const petal = ball(
            r * 0.32,
            paint(i % 2 ? '#ff79ad' : '#ffc0e4', 0.2),
            Math.sin(a) * r * 0.55,
            y,
            z + Math.cos(a) * r * 0.55,
          );
          petal.scale.set(1, 0.56, 1.66);
          petal.rotation.order = 'YXZ';
          petal.rotation.y = a;
          petal.rotation.x = i % 2 ? -0.68 : -0.34;
          g.add(petal);
        }
      }
      g.add(ball(0.175, pearl, 0, 0.92, 2.07));
      lamps.boat_luna.push([0, 0.92, 2.07], [0, 1.35, -2.11]);
      return { model: g, frame: [278, 224], water: -0.12 };
    },
    // ---- The first four boats of the game, after the pixel sheets in Asset-template-boat: the same shapes and colours.
    // A sit-in kayak: a long blue shell closed all over but for the cockpit, dark hatches fore and aft.
    boat_old_kayak: () => {
      const s = {
        long: 3.9,
        shift: 0.05,
        half: (u) => 0.5 * Math.max(0, 1 - Math.abs(u) ** 3) ** 0.58,
        top: (u) => 0.3 + 0.07 * Math.abs(u) ** 2.2,
      };
      const g = new T.Group();
      const dark = paint('#232c3a');
      const bright = paint('#7cc6f7', 0.08);
      g.add(
        hull({
          ...s,
          water: -0.08,
          flare: 0.62,
          thick: 0.03,
          bands: [
            [0.34, '#4a9be0'],
            [0.2, '#2f7fd0'],
            [0.46, '#1f529e'],
          ],
          rim: '#8ed0f8',
          gunwale: 0.026,
          round: true,
          inside: paint('#2a3444'),
          floor: paint('#333f52'),
        }),
      );
      // The deck with the cockpit left open in it.
      const [mid, reach, wide] = [0.1, 0.56, 0.31];
      const open = (z) => wide * Math.sqrt(Math.max(0, 1 - ((z - mid) / reach) ** 2));
      const zs = Array.from(
        { length: 121 },
        (_, i) => s.shift + (Math.sin(((i / 60 - 1) * Math.PI) / 2) * s.long) / 2,
      );
      const crown = (x, u) => s.top(u) + 0.075 * (1 - (x / Math.max(0.01, s.half(u))) ** 2);
      for (const side of [-1, 1])
        g.add(
          cloth(
            [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) =>
              zs.map((z) => {
                const u = Math.max(-1, Math.min(1, ((z - s.shift) * 2) / s.long));
                const from = Math.min(open(z), s.half(u));
                const x = from + (s.half(u) - from) * k;
                return [side * x, crown(x, u), z];
              }),
            ),
            paint('#3b8ccf'),
          ),
        );
      const lip = Array.from({ length: 41 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * wide, mid + Math.cos(a) * reach];
        return [x, crown(Math.abs(x), ((z - s.shift) * 2) / s.long) + 0.025, z];
      });
      g.add(pipe(lip, 0.04, dark, 80));
      // Seat with a low back.
      g.add(
        pad(0.44, 0.12, 0.36, 0.045, paint('#6d7686'), 0, 0.24, -0.1),
        pad(0.42, 0.28, 0.08, 0.035, paint('#8a93a3'), 0, 0.42, -0.35),
      );
      // Hatches, the shock cord over the fore deck and the painted ends.
      for (const [z, w, d] of [
        [1.15, 0.36, 0.34],
        [-0.98, 0.42, 0.46],
      ]) {
        const u = ((z - s.shift) * 2) / s.long;
        g.add(
          pad(w + 0.05, 0.05, d + 0.05, 0.02, bright, 0, s.top(u) + 0.07, z),
          pad(w, 0.08, d, 0.03, dark, 0, s.top(u) + 0.085, z),
          pad(w + 0.07, 0.03, 0.06, 0.012, paint('#8d98a8'), 0, s.top(u) + 0.13, z),
        );
      }
      for (const [z0, z1] of [
        [0.75, 0.93],
        [0.93, 0.75],
      ])
        g.add(
          pipe(
            [-0.34, 0, 0.34].map((x, i) => [x, 0.33 + (i === 1 ? 0.07 : 0), z0 + ((z1 - z0) * i) / 2]),
            0.012,
            paint('#ffd34d'),
            10,
          ),
        );
      for (const end of [-1, 1]) {
        const grip = ring(0.055, 0.016, dark, 0, 0.42, s.shift + (end * s.long) / 2 - end * 0.13);
        grip.rotation.y = Math.PI / 2;
        g.add(grip);
        for (const side of [-1, 1]) g.add(trim(s, end * 0.62, end * 0.95, side * 0.55, 0.055, 0.022, bright));
      }
      return { model: g, frame: [180, 150], water: -0.08 };
    },
    // A stout rowing boat in dark red wood with a thick pale rim, bumpers and a lifebuoy.
    boat_old_wood: () => {
      const s = {
        long: 3.5,
        shift: 0.08,
        half: (u) => (u < 0 ? 0.8 * (1 - 0.24 * Math.abs(u) ** 2.6) : 0.8 * (1 - u ** 2.5) ** 0.86),
        top: (u) => 0.42 + 0.13 * Math.max(0, u) ** 2.4 + 0.04 * Math.max(0, -u) ** 2,
      };
      const g = new T.Group();
      const pale = boards('#eeb081', 2);
      g.add(
        hull({
          ...s,
          water: -0.1,
          flare: 0.64,
          bands: [
            [0.3, '#8a4a44'],
            [0.7, '#63303a'],
          ],
          strakes: 4,
          wood: true,
          rim: '#f0b083',
          gunwale: 0.078,
          thick: 0.09,
          inside: '#6e3a3c',
          floor: '#93523f',
          planks: 5,
        }),
        deck(s, 0.72, 0.98, '#b8705a', 0.02, 0.06),
        tube(0.075, 0.06, 0.34, paint('#f0b083'), 0, 0.5, 1.8),
        tube(0.068, 0.068, 0.04, paint('#ffd0a4'), 0, 0.68, 1.8),
      );
      for (const [z, d] of [
        [-0.07, 0.34],
        [-1.02, 0.28],
      ])
        g.add(pad(1.44, 0.09, d, 0.025, pale, 0, 0.31, z), box(1.3, 0.2, 0.05, paint('#5a2a33'), 0, 0.15, z));
      for (const z of [-0.52, 0.45, 0.86])
        for (const side of [-1, 1]) {
          const u = ((z - s.shift) * 2) / s.long;
          g.add(
            box(0.05, s.top(u), 0.08, paint('#c98463'), side * (s.half(u) * 0.93 - 0.08), s.top(u) / 2, z),
          );
        }
      for (const side of [-1, 1])
        g.add(
          fender(s, -0.62, side, '#e4e9f2', '#7b8296', 0.06),
          fender(s, 0.22, side, '#e4e9f2', '#7b8296', 0.06),
        );
      g.add(lifebuoy(0.44, 0.4, -0.55, 0.23, false, '#c92b2f'));
      return { model: g, frame: [176, 156], water: -0.1 };
    },
    // A round-nosed launch: a fat blue collar, a pale coaming inside it, slatted seats and a great white engine.
    boat_old_speed: () => {
      const s = {
        long: 3.9,
        shift: 0.18,
        half: (u) => (u < 0 ? 0.84 : 0.84 * Math.max(0, 1 - u ** 3.2) ** 0.6),
        top: () => 0.42,
      };
      const g = new T.Group();
      const blue = paint('#3d8fdd', 0.04);
      const cream = paint('#efe9dc', 0.08);
      const dark = paint('#262b36');
      const rust = boards('#b5674b', 5, { gap: 'rgba(40,14,18,.9)' });
      g.add(
        hull({
          ...s,
          water: -0.12,
          flare: 0.66,
          thick: 0.2,
          bands: [
            [0.5, '#3a86d4'],
            [0.12, '#7cc0f2'],
            [0.38, '#262b36'],
          ],
          rim: blue,
          gunwale: 0.15,
          round: true,
          inside: paint('#4c5262'),
          floor: paint('#3b404d'),
        }),
      );
      // The coaming, closed across the front.
      const inner = (u) => Math.max(0, s.half(Math.min(u, 0.62)) - 0.22);
      const at2 = (u) => s.shift + (u * s.long) / 2;
      const loop = [
        ...Array.from({ length: 17 }, (_, i) => -0.92 + (i / 16) * 1.42).map((u) => [inner(u), 0.5, at2(u)]),
        ...[0.6, 0.35, 0, -0.35, -0.6].map((x) => [x * 0.86, 0.5, at2(0.62) - x * x * 0.35]),
        ...Array.from({ length: 17 }, (_, i) => 0.5 - (i / 16) * 1.42).map((u) => [-inner(u), 0.5, at2(u)]),
      ];
      g.add(
        pipe(loop, 0.062, cream, 120),
        pad(1.2, 0.1, 0.12, 0.04, cream, 0, 0.5, at2(-0.92)),
        // Fore deck with its hatch.
        deck({ ...s, top: () => 0.44 }, 0.56, 0.96, '#3a86d4', 0.07, 0.12),
        pad(0.34, 0.06, 0.56, 0.025, cream, 0, 0.54, at2(0.79)),
        // Dashboard and wheel.
        pad(1.06, 0.3, 0.24, 0.06, dark, 0, 0.42, 0.95),
        pad(1.0, 0.05, 0.2, 0.02, paint('#8a92a2'), 0, 0.58, 0.95),
      );
      const wheel = ring(0.15, 0.026, paint('#11151d'), 0, 0.6, 0.72);
      wheel.rotation.x = -0.7;
      g.add(wheel);
      for (const z of [-0.08, -1.08])
        g.add(
          pad(1.1, 0.24, 0.36, 0.04, paint('#55262a'), 0, 0.15, z),
          pad(1.14, 0.1, 0.44, 0.04, rust, 0, 0.31, z),
          pad(1.14, 0.34, 0.12, 0.045, rust, 0, 0.52, z - 0.26),
        );
      for (const side of [-1, 1])
        for (const u of [-0.72, 0.2]) {
          const patch = new T.Mesh(new T.CylinderGeometry(0.157, 0.157, 0.32, 18), paint('#c9d2de'));
          patch.rotation.x = Math.PI / 2;
          g.add(at(patch, side * (s.half(u) - 0.1), 0.42, at2(u)));
        }
      g.add(
        pad(0.5, 0.42, 0.62, 0.17, cream, 0, 0.68, -2.0),
        pad(0.44, 0.08, 0.54, 0.035, paint('#9aa3b2'), 0, 0.5, -2.0),
        pad(0.36, 0.2, 0.44, 0.06, dark, 0, 0.4, -2.05),
        box(0.18, 0.5, 0.2, dark, 0, 0.1, -2.12),
        ball(0.075, paint('#ffe9a8', 0.8), 0, 0.6, 1.92),
      );
      lamps.boat_old_speed = [[0, 0.6, 1.92]];
      return { model: g, frame: [206, 170], water: -0.12 };
    },
    // The little black steamer: blunt at both ends, a round brass wheelhouse ahead and one tall ringed funnel.
    boat_old_steam: () => {
      const s = {
        long: 5.3,
        shift: 0.38,
        half: (u) => 1.08 * Math.max(0, 1 - Math.abs(u) ** (u > 0 ? 3.4 : 6)) ** 0.5,
        top: (u) => 0.5 + 0.2 * Math.max(0, u) ** 2.4 + 0.05 * Math.max(0, -u) ** 3,
      };
      const g = new T.Group();
      const brass = paint('#f2b530', 0.22);
      const coal = paint('#262c3c');
      const steel = paint('#c3cad6');
      const oval = (r0, r1, h, m, y, z, wide = 1, deep = 1) => {
        const o = tube(r0, r1, h, m, 0, y, z, 40);
        o.scale.set(wide, 1, deep);
        return o;
      };
      g.add(
        hull({
          ...s,
          water: -0.18,
          flare: 0.66,
          thick: 0.12,
          bands: [
            [0.2, '#343b4c'],
            [0.8, '#1f2430'],
          ],
          strakes: 4,
          rim: '#efe9dc',
          gunwale: 0.1,
          round: true,
          inside: '#3f2733',
          floor: surface(512, 256, (c, w, h) => {
            // Riveted plates.
            c.fillStyle = '#8b91a0';
            c.fillRect(0, 0, w, h);
            grain(c, w, 0, h, 0.12);
            c.fillStyle = 'rgba(30,28,44,.7)';
            for (let x = 0; x <= w; x += 64) c.fillRect(x, 0, 3, h);
            for (let y = 0; y <= h; y += 64) c.fillRect(0, y, w, 3);
            c.fillStyle = 'rgba(255,255,255,.4)';
            for (let x = 10; x < w; x += 64) for (let y = 10; y < h; y += 64) c.fillRect(x, y, 4, 4);
          }),
        }),
        // Captain's stool and the wheel on the back of the wheelhouse.
        pad(0.6, 0.26, 0.38, 0.05, coal, 0, 0.14, -0.08),
        pad(0.66, 0.1, 0.42, 0.045, paint('#b5674b'), 0, 0.31, -0.08),
        // Coal hatch and stores astern.
        pad(1.3, 0.14, 0.7, 0.05, coal, 0, 0.07, -1.55),
        pad(1.1, 0.06, 0.52, 0.025, paint('#3d4763'), 0, 0.16, -1.55),
        pad(0.4, 0.34, 0.4, 0.03, boards('#c98544', 3), -0.55, 0.17, -0.82),
        tube(0.17, 0.17, 0.4, boards('#a86a3c', 4), 0.62, 0.2, -0.88, 18),
        tube(0.176, 0.176, 0.04, brass, 0.62, 0.3, -0.88, 18),
        // The wheelhouse.
        oval(0.7, 0.7, 0.86, paint('#d79f4a'), 0.43, 1.72, 1.05, 1.1),
        oval(0.715, 0.715, 0.07, brass, 0.14, 1.72, 1.05, 1.1),
        oval(0.715, 0.715, 0.05, paint('#fff0b8', 0.3), 0.76, 1.72, 1.05, 1.1),
        oval(0.75, 0.75, 0.08, paint('#1d2434'), 0.88, 1.72, 1.05, 1.12),
        oval(0.73, 0.46, 0.13, paint('#2b3752'), 0.98, 1.72, 1.05, 1.12),
        oval(0.12, 0.09, 0.08, brass, 1.08, 1.8),
      );
      // Windows round the front, lit from within.
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.42;
        const o = new T.Group();
        o.add(
          pad(0.25, 0.28, 0.05, 0.02, paint('#f7f1e2'), 0, 0, 0),
          pad(0.18, 0.21, 0.07, 0.02, paint('#ffe08a', 0.7), 0, 0, 0),
        );
        o.rotation.y = a;
        g.add(at(o, Math.sin(a) * 0.74, 0.5, 1.72 + Math.cos(a) * 0.78));
      }
      const helm = ring(0.19, 0.028, paint('#9a5a30'), 0, 0.6, 0.76);
      helm.rotation.x = -0.35;
      g.add(helm, ball(0.045, brass, 0, 0.6, 0.76));
      // Funnel with its three brass rings.
      g.add(
        tube(0.19, 0.17, 1.42, steel, -0.62, 0.8, 0.92, 24),
        tube(0.23, 0.23, 0.09, brass, -0.62, 1.2, 0.92, 24),
        tube(0.24, 0.24, 0.09, brass, -0.62, 1.36, 0.92, 24),
        tube(0.22, 0.25, 0.12, brass, -0.62, 1.52, 0.92, 24),
        tube(0.16, 0.16, 0.02, paint('#14161e'), -0.62, 1.59, 0.92, 24),
      );
      // Yellow blocks along the black side.
      for (const side of [-1, 1])
        for (const u of [-0.62, -0.02, 0.5]) {
          const block = pad(0.13, 0.17, 0.5, 0.045, paint('#ffc21f', 0.12), 0, 0, 0);
          g.add(at(block, side * (s.half(u) + 0.07), s.top(u) - 0.24, s.shift + (u * s.long) / 2));
        }
      const drum = tube(0.12, 0.15, 0.2, brass, 0, 0.94, 2.78);
      drum.rotation.x = Math.PI / 2;
      g.add(
        drum,
        tube(0.04, 0.03, 0.26, coal, 0, 0.78, 2.76, 8),
        ball(0.12, paint('#fff0b8', 0.9), 0, 0.94, 2.86),
      );
      lamps.boat_old_steam = [[0, 0.94, 2.86]];
      return { model: g, frame: [300, 236], water: -0.18 };
    },
  };

  // ---------------------------------------------------------------- pictures
  const DOTS = 2;
  const FINE = 3;
  /** Seen from well above, so the inside shows; people are drawn almost level, which is why they are placed by hand. */
  const TILT = 0.78;
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  /** Sun over the viewer's left shoulder, as on people, but with real shadows and a cool light in them. */
  const daylight = () => {
    const g = new T.Group();
    const sun = new T.DirectionalLight('#fff4e0', Math.PI * 0.86);
    sun.position.set(-4, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 30 });
    // Cloths are single sheets seen from both sides, so only depth may be nudged, never the normal.
    sun.shadow.bias = -0.0014;
    g.add(sun, new T.HemisphereLight('#cfd8ff', '#7a5a78', Math.PI * 0.36));
    return g;
  };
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
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      o.castShadow = !o.material.transparent;
    });
    scene.add(daylight(), model);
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
    const bounds = new T.Box3().setFromObject(model);
    const size = bounds.getSize(new T.Vector3());
    const wide = Math.max(size.x, size.z) * 1.06;
    renderer.setSize(192 * FINE, 192 * FINE, false);
    renderer.render(scene, cameraFor(wide, wide, 0.5, bounds.getCenter(new T.Vector3())));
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
