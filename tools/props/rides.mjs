// The Christmas vehicles as 3D models, drawn in pixels at the scale bikes and cars have in the town:
//   node tools/props/rides.mjs <address of a running dev server> <Kenney Holiday Kit, GLB folder> <Kenney Car Kit, GLB folder>
// Both kits are CC0: https://kenney.nl/assets/holiday-kit and https://kenney.nl/assets/car-kit
// Sheets have the four moments of a step side by side and the four facings below each other. An open vehicle has four more
// rows with only what lies in front of its rider. Sizes, seats and lamps go to apps/web/src/art/rides.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const [address = 'http://127.0.0.1:5173', holiday, cars] = process.argv.slice(2);
if (!holiday || !cars) throw new Error('usage: rides.mjs <address> <holiday kit folder> <car kit folder>');
const { chromium } = createRequire(new URL('apps/web/package.json', root))('@playwright/test');
const read = (folder, name) => readFileSync(`${folder}/${name}`).toString('base64');
const kit = {
  skins: { holiday: read(holiday, 'Textures/colormap.png'), cars: read(cars, 'Textures/colormap.png') },
  models: Object.fromEntries([
    ...['reindeer', 'train-locomotive', 'train-tender', 'tree-decorated', 'wreath-decorated', 'lantern'].map(
      (n) => [n, ['holiday', read(holiday, `${n}.glb`)]],
    ),
    ...[
      'present-a-cube',
      'present-a-rectangle',
      'present-a-round',
      'present-b-cube',
      'present-b-round',
      'candy-cane-red',
    ].map((n) => [n, ['holiday', read(holiday, `${n}.glb`)]]),
    ['truck-flat', ['cars', read(cars, 'truck-flat.glb')]],
  ]),
};
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.goto(`${address}/anime3d/motion.json`);
const made = await page.evaluate(async (kit) => {
  const T = await import('/@id/three');
  const { GLTFLoader } = await import('/@id/three/examples/jsm/loaders/GLTFLoader.js');
  const { PERSON_SCALE, PERSON_ANCHOR } = await import('/src/art/person-sheet.ts');
  const { GRIP_WIDTH, RIDER_SCALE, ROAD_SCALE } = await import('/src/art/rider.ts');
  const { animeLights, ANIME_YAW } = await import('/src/art/anime3d.ts');
  /** World pixels per metre: riders are drawn smaller than people who walk. */
  const SCALE = PERSON_SCALE * RIDER_SCALE;
  const [DOTS, FINE, TILT] = [2, 4, 0.42];
  /** The tilt people are seen at: `animeCamera` in anime3d.ts. */
  const LOW = 0.12;
  const HALF_BAR = (GRIP_WIDTH * ROAD_SCALE) / SCALE;

  // ---------------------------------------------------------------- the kits
  const loaded = {};
  for (const [name, [skin, data]] of Object.entries(kit.models)) {
    const manager = new T.LoadingManager();
    manager.setURLModifier((url) =>
      /colormap/.test(url) ? `data:image/png;base64,${kit.skins[skin]}` : url,
    );
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
    loaded[name] = await new Promise((ok, no) => new GLTFLoader(manager).parse(bytes, '', ok, no));
  }
  await new Promise((r) => setTimeout(r, 400));
  /** A copy of a kit model with the plain light the rest of the town has. `dye` changes the colours of its picture. */
  const from = (name, size = 1, dye) => {
    const o = loaded[name].scene.clone(true);
    o.traverse((m) => {
      if (!m.isMesh) return;
      let map = m.material.map;
      if (map && dye) {
        const c = document.createElement('canvas');
        [c.width, c.height] = [map.image.width, map.image.height];
        const g = c.getContext('2d');
        g.drawImage(map.image, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4)
          d.data.set(dye(d.data[i], d.data[i + 1], d.data[i + 2]), i);
        g.putImageData(d, 0, 0);
        const own = new T.CanvasTexture(c);
        own.flipY = map.flipY;
        own.colorSpace = map.colorSpace;
        own.magFilter = own.minFilter = T.NearestFilter;
        map = own;
      }
      m.material = new T.MeshLambertMaterial({
        map,
        color: m.material.color,
        side: T.DoubleSide,
        emissive: '#ffffff',
        emissiveMap: map,
        emissiveIntensity: 0.1,
      });
    });
    const g = new T.Group();
    g.add(o);
    g.scale.setScalar(size);
    return g;
  };

  // ---------------------------------------------------------------- building blocks, in metres; ahead is +z
  const paint = (color, glow = 0.05) => {
    const c = new T.Color(color);
    return new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: glow, side: T.DoubleSide });
  };
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const turned = (o, x, y, z) => (o.rotation.set(x, y, z), o);
  const box = (w, h, d, m, x, y, z) => at(new T.Mesh(new T.BoxGeometry(w, h, d), m), x, y, z);
  const ball = (r, m, x, y, z) => at(new T.Mesh(new T.SphereGeometry(r, 14, 10), m), x, y, z);
  const pipe = (points, r, m) =>
    new T.Mesh(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 30, r, 8),
      m,
    );
  const rod = (p, q, r, m) => pipe([p, p.map((v, i) => (v + q[i]) / 2), q], r, m);
  const BULBS = ['#ff4b4b', '#ffd34d', '#4ade80', '#60a5fa', '#f472b6'];
  /** Coloured lamps along a line; the next one is lit in every moment. */
  const string = (points, n, group, glow) => {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    group.add(new T.Mesh(new T.TubeGeometry(curve, n * 3, 0.012, 5), paint('#1f3b2d')));
    for (let i = 0; i < n; i++) {
      const p = curve.getPoint((i + 0.5) / n);
      const m = paint(BULBS[i % 5], 0.9);
      group.add(ball(0.042, m, p.x, p.y - 0.02, p.z));
      glow.push((f) => (m.emissiveIntensity = (i + f) % 2 ? 1 : 0.35));
    }
  };

  // ---------------------------------------------------------------- the vehicles
  const RIDES = {
    sleigh_noel: () => {
      const g = new T.Group();
      const [red, gold, dark] = [paint('#c8202c'), paint('#f2bb3d', 0.25), paint('#7d141d')];
      const moves = [];
      // One side: a swan's back that curls over in front.
      const side = new T.Shape();
      side.moveTo(-0.72, 0.2);
      side.lineTo(0.42, 0.2);
      side.bezierCurveTo(0.74, 0.2, 0.92, 0.42, 0.88, 0.72);
      side.bezierCurveTo(0.8, 0.86, 0.68, 0.76, 0.7, 0.64);
      side.bezierCurveTo(0.62, 0.42, 0.4, 0.44, 0.2, 0.46);
      side.bezierCurveTo(-0.1, 0.5, -0.32, 0.6, -0.5, 0.94);
      side.bezierCurveTo(-0.62, 1.1, -0.84, 1.06, -0.86, 0.9);
      side.bezierCurveTo(-0.86, 0.6, -0.84, 0.3, -0.72, 0.2);
      for (const k of [1, -1]) {
        const panel = new T.Mesh(new T.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: false }), red);
        // Drawn in the plane of x and y; a quarter turn makes x point ahead.
        panel.rotation.y = -Math.PI / 2;
        g.add(at(panel, k * 0.4 + 0.025, 0, 0));
        const rim = side.getPoints(40).map((p) => [k * 0.4, p.y, p.x]);
        g.add(pipe(rim, 0.024, gold));
        // Runners.
        g.add(
          pipe(
            [
              [k * 0.34, 0.035, -0.95],
              [k * 0.34, 0.03, 0.4],
              [k * 0.34, 0.05, 0.95],
              [k * 0.34, 0.2, 1.18],
              [k * 0.34, 0.34, 1.08],
            ],
            0.03,
            gold,
          ),
          rod([k * 0.34, 0.04, -0.5], [k * 0.38, 0.22, -0.5], 0.02, gold),
          rod([k * 0.34, 0.04, 0.45], [k * 0.38, 0.22, 0.4], 0.02, gold),
        );
      }
      g.add(
        box(0.78, 0.05, 1.3, dark, 0, 0.22, -0.12),
        box(0.76, 0.1, 0.34, paint('#f6ead2'), 0, 0.42, -0.1),
        turned(box(0.76, 0.46, 0.08, paint('#f6ead2'), 0, 0.66, -0.31), -0.2, 0, 0),
        turned(box(0.78, 0.4, 0.05, red, 0, 0.42, 0.72), 0.5, 0, 0),
      );
      // The sack and what did not fit into it.
      const sack = ball(0.31, paint('#7a4a2a'), 0, 0.6, -0.62);
      sack.scale.set(1.05, 1.05, 0.8);
      g.add(sack);
      for (const [name, x, y, z, s, turn] of [
        ['present-a-cube', -0.2, 0.82, -0.62, 0.62, 0.3],
        ['present-b-round', 0.18, 0.86, -0.6, 0.6, 0],
        ['present-b-cube', 0.0, 0.98, -0.7, 0.5, 0.8],
        ['candy-cane-red', 0.3, 0.78, -0.5, 0.55, 1.2],
      ])
        g.add(turned(at(from(name, s), x, y, z), 0, turn, 0));
      // A lantern on either curl in front, clear of whoever sits between them.
      for (const k of [1, -1]) g.add(ball(0.055, paint('#ffd76a', 1), k * 0.4, 0.88, 0.84));
      string(
        [
          [0.43, 0.34, -0.8],
          [0.44, 0.36, -0.2],
          [0.44, 0.3, 0.4],
          [0.43, 0.5, 0.86],
        ],
        7,
        g,
        moves,
      );
      string(
        [
          [-0.43, 0.34, -0.8],
          [-0.44, 0.36, -0.2],
          [-0.44, 0.3, 0.4],
          [-0.43, 0.5, 0.86],
        ],
        7,
        g,
        moves,
      );
      // Stagger the far deer in profile so the two heads don't coincide.
      // Each collar and its own rein follow the same moving harness.
      const team = [];
      for (const k of [1, -1]) {
        const deer = at(new T.Group(), k * 0.36, 0, 2.1);
        deer.add(from('reindeer', 0.94));
        g.add(deer);
        const belt = new T.Mesh(new T.TorusGeometry(0.2, 0.026, 6, 18), red);
        deer.add(at(belt, 0, 0.51, -0.12));
        team.push({ k, deer });
        moves.push((f, going) => {
          const p = (f / 4) * Math.PI * 2 + (k > 0 ? 0 : Math.PI);
          const up = going ? 0.055 * Math.max(0, Math.sin(p)) : 0;
          deer.position.y = up;
          deer.rotation.x = going ? 0.09 * Math.cos(p) : 0;
        });
      }
      const leather = paint('#6b2f1a');
      const reins = new T.Group();
      g.add(reins);
      let drawReins;
      const grip = (y, z, side) => {
        for (const { k, deer } of team) deer.position.z = side ? 2.04 - side * k * 0.23 : 2.1;
        drawReins = () => {
          for (const rein of reins.children) rein.geometry.dispose();
          reins.clear();
          for (const { k, deer } of team) {
            // handsAt aligns the near wrist. The far one would float off
            // the sleeve if projected with the steeper tilt of the sleigh.
            const depth = side ? (side * k - 1) * HALF_BAR : 0;
            const start = y + (depth * (Math.sin(TILT) - Math.sin(LOW))) / Math.cos(TILT);
            const end = new T.Vector3(0, 0.71, -0.12).applyQuaternion(deer.quaternion).add(deer.position);
            reins.add(
              pipe(
                [
                  [k * HALF_BAR, start, z],
                  [k * 0.32, (start + end.y) / 2 - 0.045, (z + end.z) / 2],
                  end.toArray(),
                ],
                0.017,
                leather,
              ),
            );
          }
        };
      };
      return {
        model: g,
        frame: [180, 126],
        seat: [0, 0.2, 0.12],
        rider: true,
        hands: [0.62, 0.5],
        grip,
        head: [
          [0.4, 0.88, 0.86],
          [-0.4, 0.88, 0.86],
        ],
        tail: [],
        move: (f, going) => {
          moves.forEach((m) => m(f, going));
          drawReins();
        },
      };
    },
    truck_noel: () => {
      const g = new T.Group();
      const moves = [];
      // The kit's truck, whatever its own colour, in Christmas red.
      const truck = from('truck-flat', 0.76, (r, gg, b) => {
        // Its pale panels, but not the glass, which is bluer.
        if (Math.min(r, gg, b) < 190 || b - r > 18) return [r, gg, b];
        const light = (r + gg + b) / 690;
        return [208 * light, 34 * light, 44 * light].map(Math.round);
      });
      g.add(truck);
      const wheels = [];
      truck.traverse((o) => /^wheel/.test(o.name) && wheels.push(o));
      moves.push((f, going) => wheels.forEach((w) => (w.rotation.x = going ? (f / 4) * (Math.PI / 3) : 0)));
      const tree = turned(at(from('tree-decorated', 0.56), 0, 0.4, -0.52), 0, 0.4, 0);
      g.add(tree);
      for (const [name, x, z, s, turn] of [
        ['present-a-cube', 0.3, -0.92, 0.62, 0.3],
        ['present-b-round', -0.3, -0.9, 0.62, 0],
        ['present-b-cube', -0.3, -0.12, 0.55, 0.7],
        ['present-a-round', 0.3, -0.12, 0.55, 0],
      ])
        g.add(turned(at(from(name, s), x, 0.42, z), 0, turn, 0));
      g.add(at(from('wreath-decorated', 0.42), -0.05, 0.36, 1.04));
      string(
        [
          [0.56, 0.52, -0.95],
          [0.57, 0.46, -0.4],
          [0.57, 0.52, 0.1],
        ],
        6,
        g,
        moves,
      );
      string(
        [
          [-0.56, 0.52, -0.95],
          [-0.57, 0.46, -0.4],
          [-0.57, 0.52, 0.1],
        ],
        6,
        g,
        moves,
      );
      moves.push((f, going) => (tree.rotation.z = going ? 0.03 * Math.sin((f / 4) * Math.PI * 2) : 0));
      return {
        model: g,
        frame: [98, 116],
        rider: false,
        head: [
          [0.36, 0.42, 1.04],
          [-0.36, 0.42, 1.04],
        ],
        tail: [
          [0.42, 0.36, -1.0],
          [-0.42, 0.36, -1.0],
        ],
        move: (f, going) => moves.forEach((m) => m(f, going)),
      };
    },
    train_noel: () => {
      const g = new T.Group();
      const moves = [];
      const engine = turned(at(from('train-locomotive', 3), 0, 0, 0.42), 0, -Math.PI / 2, 0);
      const tender = turned(at(from('train-tender', 3), 0, 0, -1.12), 0, -Math.PI / 2, 0);
      g.add(engine, tender);
      for (const [name, x, z, s] of [
        ['present-a-cube', 0.14, -1.3, 0.62],
        ['present-b-round', -0.14, -1.24, 0.6],
        ['present-b-cube', 0.02, -0.95, 0.58],
      ])
        g.add(at(from(name, s), x, 0.5, z));
      string(
        [
          [0.36, 0.72, -0.5],
          [0.42, 0.6, 0.2],
          [0.36, 0.62, 1.2],
        ],
        7,
        g,
        moves,
      );
      string(
        [
          [-0.36, 0.72, -0.5],
          [-0.42, 0.6, 0.2],
          [-0.36, 0.62, 1.2],
        ],
        7,
        g,
        moves,
      );
      const puffs = [0, 1, 2].map((i) => {
        const p = ball(0.11 + i * 0.035, paint('#f3f6fb', 0.35), 0, 0, 0);
        g.add(p);
        return p;
      });
      moves.push((f, going) => {
        engine.position.y = going ? 0.015 * (f % 2) : 0;
        tender.position.y = going ? 0.015 * ((f + 1) % 2) : 0;
        puffs.forEach((p, i) =>
          p.position.set(
            0,
            1.3 + i * 0.2 + (f / 4) * 0.2,
            0.98 - (going ? i * 0.26 + (f / 4) * 0.26 : i * 0.05),
          ),
        );
      });
      return {
        model: g,
        frame: [132, 116],
        rider: false,
        head: [[0, 0.8, 1.45]],
        tail: [[0, 0.4, -1.65]],
        move: (f, going) => moves.forEach((m) => m(f, going)),
      };
    },
    bicycle_noel: () => {
      const g = new T.Group();
      const moves = [];
      const [red, white, black] = [paint('#d2232a'), paint('#fff7ee', 0.15), paint('#2a2430')];
      // Built round whoever rides it: the saddle under the hips, the pedals under the feet, the grips in the hands.
      const [front, rear] = [0.5, -0.42];
      const wheels = [front, rear].map((z) => {
        const w = at(new T.Group(), 0, 0.25, z);
        w.add(
          turned(new T.Mesh(new T.TorusGeometry(0.222, 0.026, 8, 28), black), 0, Math.PI / 2, 0),
          turned(new T.Mesh(new T.TorusGeometry(0.188, 0.012, 6, 28), white), 0, Math.PI / 2, 0),
        );
        for (let i = 0; i < 4; i++)
          w.add(turned(box(0.011, 0.39, 0.011, paint('#d9dfe8', 0.2), 0, 0, 0), (i / 4) * Math.PI, 0, 0));
        g.add(w);
        return w;
      });
      moves.push((f, going) => wheels.forEach((w) => (w.rotation.x = going ? (f / 4) * (Math.PI / 4) : 0)));
      const [seat, crank, neck, high] = [
        [0, 0.6, -0.12],
        [0, 0.23, 0.06],
        [0, 0.7, 0.36],
        [0, 0.5, -0.07],
      ];
      // A frame like a candy cane: red with white rings.
      for (const [p, q] of [
        [seat, crank],
        [crank, neck],
        [high, neck],
        [crank, [0, 0.25, rear]],
        [high, [0, 0.25, rear]],
        [neck, [0, 0.25, front]],
      ]) {
        g.add(rod(p, q, 0.028, red));
        for (const u of [0.25, 0.5, 0.75]) g.add(ball(0.033, white, ...p.map((v, i) => v + (q[i] - v) * u)));
      }
      const saddle = ball(0.1, black, 0, 0.61, -0.12);
      saddle.scale.set(0.85, 0.4, 1.3);
      g.add(saddle);
      // The bars go up and down with the hands that hold them, see `grip`; the stem is long enough to stay in the frame.
      const bars = new T.Group();
      const handles = new T.Group();
      bars.add(handles);
      bars.add(
        rod([0, -0.23, -0.06], [0, 0, 0.02], 0.022, white),
        pipe(
          [
            [-0.21, 0, 0],
            [-0.13, -0.01, 0.02],
            [0.13, -0.01, 0.02],
            [0.21, 0, 0],
          ],
          0.02,
          white,
        ),
      );
      for (const k of [1, -1]) {
        handles.add(rod([k * (HALF_BAR - 0.07), 0, 0], [k * (HALF_BAR + 0.07), 0, 0], 0.025, red));
        handles.add(ball(0.027, white, k * (HALF_BAR + 0.07), 0, 0));
      }
      g.add(bars);
      for (const k of [1, -1])
        g.add(
          rod([k * 0.05, 0.23, 0.06], [k * 0.1, 0.13, 0.06], 0.014, white),
          box(0.09, 0.022, 0.11, black, k * 0.11, 0.12, 0.06),
        );
      // A basket in front and a rack behind, both full of presents.
      const wicker = paint('#c08a4e');
      g.add(
        rod(neck, [0, 0.68, 0.6], 0.018, black),
        rod([0, 0.25, rear], [0, 0.53, -0.53], 0.015, black),
        rod(high, [0, 0.53, -0.47], 0.015, black),
        box(0.3, 0.16, 0.2, wicker, 0, 0.74, 0.6),
        box(0.32, 0.03, 0.22, paint('#e3b06b'), 0, 0.82, 0.6),
        box(0.2, 0.025, 0.32, black, 0, 0.53, -0.47),
      );
      for (const [name, x, y, z, s, turn] of [
        ['present-a-cube', 0.05, 0.79, 0.6, 0.4, 0.4],
        ['present-b-round', -0.08, 0.8, 0.61, 0.33, 0],
        ['present-b-cube', 0, 0.55, -0.48, 0.45, 0.2],
      ])
        g.add(turned(at(from(name, s), x, y, z), 0, turn, 0));
      g.add(ball(0.042, paint('#ffe9a8', 1), 0, 0.6, 0.58));
      string(
        [
          [0.02, 0.52, -0.05],
          [0.05, 0.5, 0.14],
          [0.02, 0.66, 0.33],
        ],
        4,
        g,
        moves,
      );
      return {
        model: g,
        frame: [64, 64],
        seat: [0, 0.1, -0.08],
        rider: 'pedal',
        hands: [0.76, 0.5],
        handles,
        grip: (y, z) => bars.position.set(0, y, z),
        head: [[0, 0.6, 0.6]],
        tail: [[0, 0.5, -0.62]],
        move: (f, going) => moves.forEach((m) => m(f, going)),
      };
    },
  };

  // ---------------------------------------------------------------- pictures
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.localClippingEnabled = true;
  /**
   * Where the hands of a rider are to be drawn. People are seen from less high up than vehicles, so what they hold has to
   * go up or down with every facing to stay in their hands. `hands` is how high and how far ahead of the seat they are.
   */
  const handsAt = (seat, [high, ahead], dir, tilt) => {
    const side = [0, 1, -1, 0][dir];
    const near = side ? HALF_BAR : ahead * (dir === 0 ? 1 : -1);
    const seen = high * Math.cos(LOW) - near * Math.sin(LOW);
    return [seat[1] + (seen + near * Math.sin(tilt)) / Math.cos(tilt), seat[2] + ahead, side];
  };
  const cameraFor = (wide, high, tilt, look) => {
    const c = new T.OrthographicCamera(-wide / 2, wide / 2, high / 2, -high / 2, 0.1, 60);
    c.position.set(look.x, look.y + Math.sin(tilt) * 20, look.z + Math.cos(tilt) * 20);
    c.lookAt(look);
    c.updateMatrixWorld();
    return c;
  };
  const grab = (w, h) => {
    const small = document.createElement('canvas');
    [small.width, small.height] = [w, h];
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  };
  const EDGE = [42, 30, 48];
  /** Hard edges, flat tones and a dark line round it, as the people have. */
  const toPixelArt = (d, w, h) => {
    const solid = new Uint8Array(w * h);
    for (let i = 0; i < solid.length; i++) {
      if (d[i * 4 + 3] < 110) d[i * 4 + 3] = 0;
      else {
        solid[i] = 1;
        d[i * 4 + 3] = 255;
        for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(((d[i * 4 + k] - 128) * 1.08 + 131) / 8) * 8;
      }
    }
    for (let i = 0; i < solid.length; i++) {
      const x = i % w;
      if (!solid[i] && ((x && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || solid[i - w] || solid[i + w]))
        d.set([...EDGE, 255], i * 4);
    }
    return solid;
  };
  const [files, spots] = [{}, {}];
  for (const [id, make] of Object.entries(RIDES)) {
    const { model, frame, seat, rider, hands, grip, handles, head, tail, move } = make();
    const [fw, fh] = frame;
    const [w, h] = [fw * DOTS, fh * DOTS];
    const scene = new T.Scene();
    scene.add(animeLights(), model);
    renderer.setPixelRatio(1);
    renderer.setSize(w * FINE, h * FINE, false);
    // The ground point lies a little below the middle.
    const look = new T.Vector3(0, 0.62, 0);
    const tilt = rider === 'pedal' ? LOW : TILT;
    const camera = cameraFor(fw / SCALE, fh / SCALE, tilt, look);
    const project = (p) => {
      const v = new T.Vector3(...p).applyMatrix4(model.matrixWorld).project(camera);
      return [Math.round((v.x * fw) / 2), Math.round((-v.y * fh) / 2)];
    };
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = [w * 4, h * (rider ? 8 : 4)];
    const to = sheet.getContext('2d');
    const own = {
      frame,
      ground: 0,
      head: [],
      tail: [],
      ...(rider ? { seat: [], grip: [] } : {}),
      ...(rider === 'pedal' ? { pose: rider } : {}),
    };
    for (const [dir, yaw] of ANIME_YAW.entries()) {
      model.rotation.y = yaw;
      const hold = rider && handsAt(seat, hands, dir, tilt);
      if (hold) grip(...hold);
      for (let f = 0; f < 4; f++) {
        move(f ? f - 1 : 0, f > 0);
        model.updateMatrixWorld(true);
        renderer.clippingPlanes = [];
        renderer.render(scene, camera);
        const full = grab(w, h);
        toPixelArt(full.data, w, h);
        to.putImageData(full, f * w, dir * h);
        if (!rider) continue;
        // Seen from ahead, what lies before the knees covers the legs; from the side, the near wall; from behind, the back.
        const s = new T.Vector3(...seat).applyMatrix4(model.matrixWorld);
        const near = id === 'bicycle_noel' ? [0.3, 9, 9, 0.34][dir] : [0.5, 0.33, 0.33, 0.2][dir];
        renderer.clippingPlanes = [new T.Plane(new T.Vector3(0, 0, 1), -(s.z + near))];
        if (handles) handles.visible = false;
        renderer.render(scene, camera);
        if (handles) handles.visible = true;
        const front = grab(w, h);
        const solid = toPixelArt(front.data, w, h);
        // The line round the near part only where the whole has one, or it would run across the rider's lap.
        for (let i = 0; i < w * h; i++)
          if (!solid[i] && front.data[i * 4 + 3] && full.data[i * 4] !== EDGE[0]) front.data[i * 4 + 3] = 0;
        to.putImageData(front, f * w, (dir + 4) * h);
      }
      move(0, false);
      model.updateMatrixWorld(true);
      const zero = project([0, 0, 0]);
      own.ground = zero[1];
      const place = (p) => {
        const q = project(p);
        return [q[0], q[1] - zero[1]];
      };
      own.head.push(dir === 3 ? [] : head.map(place));
      own.tail.push(dir === 0 ? [] : tail.map(place));
      if (rider) {
        const q = place(seat);
        own.seat.push([q[0], Math.round((q[1] - PERSON_ANCHOR * RIDER_SCALE) * 10) / 10]);
        own.grip.push(place([hold[2] * HALF_BAR, hold[0], hold[1]]));
      }
    }
    spots[id] = own;
    renderer.clippingPlanes = [];
    files[`${id}/spritesheet`] = sheet.toDataURL();
    // The card: three quarters from the front, as large as it fits.
    grip?.(...handsAt(seat, hands, 0, tilt));
    move(0, false);
    model.rotation.y = 0.75;
    model.updateMatrixWorld(true);
    const size = new T.Box3().setFromObject(model);
    const middle = size.getCenter(new T.Vector3());
    const reach = Math.max(size.max.x - size.min.x, (size.max.y - size.min.y) * 1.25) * 1.06;
    for (const [name, pw, ph] of [
      ['preview', 288, 240],
      ['icon', 96, 80],
    ]) {
      renderer.setSize(pw * FINE, ph * FINE, false);
      renderer.render(scene, cameraFor(reach, (reach * ph) / pw, 0.36, middle));
      const art = grab(pw, ph);
      toPixelArt(art.data, pw, ph);
      const c = document.createElement('canvas');
      [c.width, c.height] = [pw, ph];
      c.getContext('2d').putImageData(art, 0, 0);
      files[`${id}/${name}`] = c.toDataURL();
    }
  }
  return { files, spots };
}, kit);
const out = fileURLToPath(new URL('apps/web/public/vehicles/noel/', root));
for (const [name, url] of Object.entries(made.files)) {
  mkdirSync(`${out}${name.split('/')[0]}`, { recursive: true });
  writeFileSync(`${out}${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
writeFileSync(
  fileURLToPath(new URL('apps/web/src/art/rides.json', root)),
  JSON.stringify(made.spots, null, 2) + '\n',
);
console.log(Object.keys(made.files).join(', '));
await browser.close();
