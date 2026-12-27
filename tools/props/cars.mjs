// Bake regular vehicles from solid geometry. Run against the web dev server:
// node tools/props/cars.mjs http://127.0.0.1:5198 && python scripts/generate_vehicles.py
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url);
const { chromium } = createRequire(new URL('apps/web/package.json', root))('@playwright/test');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(new URL('/anime3d/motion.json', process.argv[2] ?? 'http://127.0.0.1:5173').href);
  const cars = await page.evaluate(bake, process.argv.slice(3));
  mkdirSync(new URL('output/vehicles/refit/', root), { recursive: true });
  for (const [name, { sheet, front, studio, category }] of Object.entries(cars)) {
    const save = (path, data) =>
      writeFileSync(new URL(path, root), Buffer.from(data.split(',')[1], 'base64'));
    const folder = 'assets/vehicles/' + category + '/' + name + '/';
    mkdirSync(new URL(folder, root), { recursive: true });
    save(folder + 'detail.png', sheet);
    if (front) save(folder + 'front.png', front);
    save('output/vehicles/refit/' + name + '.png', studio);
  }
} finally {
  await browser.close();
}

async function bake(only) {
  const T = await import('/@id/three');
  const { GRIP_WIDTH, GRIP_FORWARD, gripHeight, ridingStyle } = await import('/src/art/rider.ts');
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const scene = new T.Scene();
  const sun = new T.DirectionalLight(0xfff6dc, 2.05);
  sun.position.set(-4, 9, 5);
  const rim = new T.DirectionalLight(0xb2e5ff, 1.35);
  rim.position.set(4, 5, -6);
  scene.add(sun, rim, new T.HemisphereLight(0xfaffff, 0xb3a0be, 1.65));
  const ink = '#101827',
    tyre = '#212637',
    steel = '#8194ad',
    chrome = '#e1f6fc',
    glass = '#203c58',
    sky = '#5487a4',
    white = '#fffad2',
    red = '#ff3346',
    amber = '#ffad32';
  const sides = [-1, 1];
  const car = new T.Group(),
    body = new T.Group();
  scene.add(car);
  const materials = new Map();
  function mesh(geometry, color, x = 0, y = 0, z = 0, parent = body) {
    if (!materials.has(color))
      materials.set(
        color,
        new T.MeshLambertMaterial({
          color,
          side: T.DoubleSide,
          emissive: color,
          emissiveIntensity: [red, amber, white].includes(color) ? 0.95 : 0.12,
        }),
      );
    const part = new T.Mesh(geometry, materials.get(color));
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  // X across the axles, Y up, +Z forward. One unit is roughly a legacy sprite pixel.
  const box = (c, x, y, z, w, h, d, parent) => mesh(new T.BoxGeometry(w, h, d), c, x, y, z, parent);
  function disc(c, x, y, z, r, d, axle = false, parent) {
    const o = mesh(new T.CylinderGeometry(r, r, d, 32), c, x, y, z, parent);
    if (axle) o.rotation.z = Math.PI / 2;
    else o.rotation.x = Math.PI / 2;
    return o;
  }
  function quad(c, a, b, d, e) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...d, ...a, ...d, ...e], 3));
    g.computeVertexNormals();
    return mesh(g, c);
  }
  // Loft a run of chamfered cross sections. Windows, belt line and roof share the same corners.
  function shell(rows, pillars) {
    let last;
    for (const [y, w, back, front, k, c] of rows) {
      const p = [
        [-w + k, front],
        [w - k, front],
        [w, front - k],
        [w, back + k],
        [w - k, back],
        [-w + k, back],
        [-w, back + k],
        [-w, front - k],
      ].map(([x, z]) => [x, y, z]);
      if (last)
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          const corner = pillars && i % 2 && (c === glass || c === sky);
          quad(corner ? pillars : c, last[i], last[j], p[j], p[i]);
          if (c === glass && i % 2 === 0) {
            // A pair of sky reflections cut across the flat glass, inset from its edges.
            const point = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
            for (const [t, width] of [
              [0.19, 0.087],
              [0.32, 0.025],
            ]) {
              const shift = i % 4 ? 0.053 : 0.145;
              const gleam = quad(
                '#38607f',
                point(last[i], last[j], t),
                point(last[i], last[j], t + width),
                point(p[i], p[j], t + width + shift),
                point(p[i], p[j], t + shift),
              );
              gleam.position.set([0, 0.08, 0, -0.08][i / 2], 0, [0.08, 0, -0.08, 0][i / 2]);
            }
          }
        }
      last = p;
    }
    for (let i = 1; i < last.length - 1; i++) quad(rows.at(-1)[5], last[0], last[i], last[i + 1], last[0]);
  }
  const wheels = [];
  function runningGear(suv, archPaint, rimPaint, trike = false) {
    const radius = suv ? 4.55 : 4.15;
    const axle = suv ? 11.6 : 11.25;
    const track = suv ? 8.5 : 9;
    box(ink, 0, 4, 0, 16, 2, 32);
    for (const side of sides)
      for (const end of sides) {
        if (trike && end > 0) continue;
        const z = end * axle;
        const wheel = new T.Group();
        car.add(wheel);
        wheels.push(wheel);
        wheel.position.set(track * side, radius, z);
        disc(ink, 0, 0, 0, radius, 3.65, true, wheel);
        disc(tyre, 1.84 * side, 0, 0, radius - 0.38, 0.14, true, wheel);
        disc(suv ? chrome : steel, 1.94 * side, 0, 0, 3.08, 0.15, true, wheel);
        disc(ink, 2.04 * side, 0, 0, 2.74, 0.14, true, wheel);
        box(suv ? red : amber, 2.15 * side, 0, 1.94, 0.2, 2, 0.75, wheel);
        for (let i = 0; i < 5; i++) {
          const a = (i * 2 * Math.PI) / 5;
          box(
            rimPaint ?? (suv ? steel : '#ffca78'),
            side * 2.3,
            Math.cos(a) * 1.53,
            Math.sin(a) * 1.53,
            0.22,
            2.8,
            0.58,
            wheel,
          ).rotation.x = a;
        }
        disc(chrome, side * 2.48, 0, 0, 0.84, 0.2, true, wheel);
        disc(ink, side * 2.61, 0, 0, 0.44, 0.1, true, wheel);
        // Broken tread bars move over the exposed front/rear contact patches.
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5;
          box('#41495b', 0, Math.cos(a) * radius, Math.sin(a) * radius, 2.8, 0.08, 0.46, wheel).rotation.x =
            a;
        }
        const arch = mesh(
          new T.RingGeometry(radius + 0.03, radius + 0.86, suv ? 6 : 16, 1, 0, Math.PI),
          archPaint ?? (suv ? ink : '#087bbb'),
          side * (track + 1.69),
          radius,
          z,
        );
        arch.rotation.y = (side * Math.PI) / 2;
      }
    return { radius, axle, track };
  }
  function g63() {
    const jade = '#18b59e',
      light = '#6eefd0',
      shade = '#087368';
    shell([
      [3.65, 9, -17.4, 17.4, 1],
      [5.1, 9.9, -17.6, 18, 0.85, ink],
      [6.1, 9.9, -17.6, 18, 0.85, shade],
      [10.7, 9.9, -17.6, 18, 0.85, jade],
      [11.3, 9.5, -17.6, 17.7, 0.8, light],
      [12.2, 9.5, -17.6, 17.7, 0.8, jade],
      [12.75, 9, -17.4, 17.1, 0.8, '#38d2ac'],
    ]);
    shell(
      [
        [12.6, 9, -17.4, 7.9, 0.65],
        [13.1, 9, -17.4, 7.6, 0.65, ink],
        [17.55, 8.65, -17.1, 5.8, 0.65, glass],
        [18.9, 8.55, -17, 5.25, 0.65, sky],
        [19.4, 8.8, -17, 5.2, 0.65, ink],
        [20.1, 8.8, -16.95, 5.1, 0.8, jade],
        [20.65, 8.15, -16.4, 4.65, 0.85, light],
      ],
      jade,
    );
    box(jade, 0, 20.66, -5.8, 15.7, 0.14, 20.4);
    box(glass, 0, 20.77, -0.3, 12, 0.13, 6.2);
    for (let i = -2; i <= 2; i++) box('#44d8b4', i * 2.5, 20.78, -10, 0.36, 0.19, 9.67);
    box(ink, 0, 12.89, 8.6, 12.8, 0.23, 0.83);
    box(sky, -2.8, 20.85, -0.3, 1.2, 0.08, 6).rotation.y = -0.24;
    box(ink, 0, 9.18, 18.05, 11.3, 5.82, 0.5);
    for (let i = -4; i <= 4; i++) box(steel, i * 1.13, 9.15, 18.37, 0.36, 5, 0.24);
    disc(chrome, 0, 9.2, 18.65, 1.72, 0.42);
    disc(ink, 0, 9.2, 18.9, 1.35, 0.25);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3;
      box(chrome, Math.sin(a) * 0.58, 9.2 + Math.cos(a) * 0.58, 19.07, 0.32, 1.52, 0.14).rotation.z = -a;
    }
    box(ink, 0, 4.55, 18.05, 19.9, 2.35, 1.44);
    box(steel, 0, 3.85, 18.82, 11, 0.64, 0.22);
    box(chrome, 0, 5.13, 18.86, 5.1, 1.05, 0.24);
    box(ink, 0, 4.3, -17.36, 19.8, 1.8, 1.32);
    disc(ink, 0, 10.2, -18.3, 4.9, 1.75);
    disc(chrome, 0, 10.2, -19.19, 4.47, 0.22);
    disc(shade, 0, 10.2, -19.33, 4.05, 0.2);
    disc(jade, 0, 10.2, -19.46, 3.56, 0.13);
    disc(chrome, 0, 10.2, -19.56, 1.22, 0.15);
    disc(shade, 0, 10.2, -19.67, 0.81, 0.14);
    box(red, 0, 19.46, -17.12, 5, 0.54, 0.32);
    for (const s of sides) {
      disc(ink, s * 7.64, 9.65, 18.05, 2.09, 0.52);
      disc(chrome, s * 7.64, 9.65, 18.42, 1.7, 0.28);
      disc(white, s * 7.64, 9.65, 18.62, 1.23, 0.16);
      box(amber, s * 8, 13, 15.58, 1.62, 0.8, 1.66);
      box(red, s * 7.92, 6.42, -17.74, 3.1, 1.4, 0.56);
      box(white, s * 7.92, 6.2, -18.05, 1.6, 0.36, 0.14);
      box(ink, s * 7.62, 20.92, -5.85, 0.47, 0.48, 19.64);
      box(light, s * 6.5, 12.86, 12, 0.4, 0.2, 8.25);
      for (const z of [-16.58, -9.1, -1.6, 6.02]) {
        box(jade, s * 8.76, 16, z, 0.72, 6.84, 1.02).rotation.x = z > 0 ? -0.365 : 0;
        if (z > -16) box(shade, s * 9.94, 8.12, z, 0.14, 7.9, 0.2);
      }
      box(ink, s * 9.97, 10.9, 0, 0.23, 0.74, 33.7);
      box(chrome, s * 10.12, 11.17, 0, 0.14, 0.18, 33.7);
      for (const z of [-7.54, -0.14]) box(ink, s * 10, 12, z, 0.42, 0.58, 2.25);
      box(ink, s * 10, 14.2, 6, 3.45, 0.68, 0.84);
      box(jade, s * 11, 14.96, 6, 2.93, 1.85, 1.46);
      box(chrome, s * 10.16, 3.58, 0, 1.52, 0.45, 13);
      for (const z of [-4.2, -2.7]) disc(steel, s * 10.51, 2.91, z, 0.66, 1.5, true);
      for (const z of [-11.6, 11.6]) box(shade, s * 9.9, 9.52, z, 1.26, 0.66, 7.3);
    }
  }
  function gt3() {
    const blue = '#0888ea',
      light = '#42c2ff',
      dark = '#074d99';
    shell([
      [2, 9.6, -18.7, 19.2, 2.32],
      [2.9, 10.2, -18.9, 19.3, 2, ink],
      [4.4, 10.52, -18.78, 18.94, 2.32, dark],
      [7, 10.4, -18.46, 18.37, 2.84, blue],
      [8.3, 10.02, -18.21, 17.12, 3, light],
      [9, 9.12, -17.75, 14.51, 3.2, blue],
    ]);
    shell(
      [
        [8.9, 8.5, -15.98, 9.5, 2.42],
        [9.6, 8.47, -14.41, 8.53, 2.25, ink],
        [12.88, 7.33, -9.1, 3.45, 1.4, glass],
        [13.76, 6.83, -7.15, 1.91, 1.32, sky],
        [14.3, 6.17, -5.95, 0.9, 1.22, blue],
        [14.55, 5.46, -4.96, 0.26, 1, light],
      ],
      blue,
    );
    box(ink, 0, 14.56, -2.1, 9.76, 0.14, 4.35);
    box(ink, 0, 4.24, 19, 8.22, 2.28, 0.52);
    box(ink, 0, 6.26, -18.75, 17.25, 1.87, 0.48);
    box(red, 0, 6.68, -19.05, 16.76, 0.61, 0.29);
    box(ink, 0, 14.86, -16.64, 21, 0.83, 3.63).rotation.x = 0.13;
    box(light, 0, 14.61, -14.89, 20, 0.32, 0.45);
    for (let i = -3; i <= 3; i++) box(ink, i * 1.44, 9.12, -16.62, 0.77, 0.27, 1.84);
    for (const s of sides) {
      // Bent swan-neck supports, with daylight under the wing.
      box(ink, s * 5.65, 11.7, -14.09, 0.82, 5.82, 0.94).rotation.x = 0.31;
      box(ink, s * 5.65, 14.22, -14.66, 0.82, 0.89, 3.68);
      box(dark, s * 10.48, 14.87, -16.64, 0.64, 2.22, 4.65).rotation.x = 0.12;
      box(ink, s * 7.97, 11.46, -4.92, 0.68, 4.51, 0.55).rotation.z = s * 0.34;
      box(ink, s * 9.1, 10, 6.03, 3.4, 0.51, 0.76);
      box(blue, s * 10.53, 10.65, 6.1, 2.55, 1.53, 1.71);
      box(ink, s * 6.45, 4.59, 18.68, 3.87, 2.62, 1.16);
      box(steel, s * 6.45, 4.59, 19.31, 3.03, 0.29, 0.24);
      box(red, s * 7, 6.84, -19.23, 2.87, 0.96, 0.22);
      disc(chrome, s * 1.38, 3.17, -18.92, 0.97, 0.72);
      disc(ink, s * 1.38, 3.17, -19.35, 0.67, 0.24);
      for (const [r, c, z] of [
        [2.05, ink, 17.54],
        [1.65, chrome, 17.89],
        [1.21, white, 18.22],
      ]) {
        const lamp = disc(c, s * 7.39, 7.73, z, r, 0.73);
        lamp.rotation.x = 1.09;
        lamp.scale.z = 1.08;
      }
      box(ink, s * 2.48, 9.09, 11.92, 2.69, 0.29, 3.64).rotation.y = -s * 0.24;
      for (let i = 0; i < 3; i++) box(ink, s * 8.52, 9.13, 10 + i * 1.13, 1.55, 0.32, 0.48);
      box(ink, s * 10.58, 3.67, 0, 0.4, 0.99, 13.98);
      box(light, s * 10.6, 4.34, 0, 0.47, 0.32, 13.82);
      const x = s * 10.57;
      quad(ink, [x, 4.48, -5.39], [x, 7.32, -6.78], [x, 7.73, -2.51], [x, 5.84, -3.6]);
    }
  }
  // Roof stations: rear glass foot, rear and front of roof, windshield foot, height.
  // Hood length and the window line change independently of the shared wheelbase.
  function coach(paint, high, low, [a, b, c, d, h], belt, nose = 2.6) {
    shell([
      [2.45, 9.8, -18.85, 18.9, nose],
      [3.18, 10.2, -18.92, 19, nose, ink],
      [4.6, 10.38, -18.65, 18.93, nose, low],
      [belt - 1, 10.4, -18.3, 18.51, nose, paint],
      [belt - 0.35, 10.26, -18.18, 18.19, nose, high],
      [belt, 9.47, -17.65, 17.55, nose, paint],
    ]);
    shell(
      [
        [belt - 0.08, 9.12, a, d, 1.45],
        [belt + 0.5, 8.82, a + 0.72, d - 0.7, 1.35, ink],
        [h - 1.4, 7.65, b - 1.3, c + 1.28, 1.16, glass],
        [h - 0.58, 7.4, b - 0.3, c + 0.4, 1.16, sky],
        [h, 6.94, b, c, 1, paint],
        [h + 0.12, 6.23, b + 0.6, c - 0.58, 0.8, high],
      ],
      paint,
    );
    for (const s of sides) {
      box(ink, s * 9.5, belt + 1.1, d - 1.9, 3.4, 0.38, 0.56);
      box(paint, s * 11, belt + 1.6, d - 1.9, 2.15, 1.42, 1.06);
      box(ink, s * 10.5, 3.46, 0, 0.37, 0.85, 14.12);
      box(high, s * 10.5, 4.05, 0, 0.4, 0.29, 14);
      box(low, s * 10.43, belt - 1.55, Math.max(-5, b), 0.23, 0.52, 1.92);
      box(red, s * 8.04, 6.53, -17.74, 2.31, 1.13, 1.1);
      disc(steel, s * 6, 3.68, -18.86, 0.69, 0.58);
      disc(ink, s * 6, 3.68, -19.15, 0.46, 0.2);
    }
  }
  function wing(h, w, color) {
    for (const s of sides) {
      box(ink, s * 6.54, (h + 8.4) / 2, -16.16, 0.83, h - 8.4, 1.05);
      box(color, s * w, h, -16.32, 0.56, 1.64, 4.18);
    }
    box(color, 0, h, -16.28, w * 2, 0.68, 3.16).rotation.x = 0.12;
  }
  function grille(width, y, h, trim, slots) {
    box(trim, 0, y, 18.87, width + 0.75, h + 0.59, 0.53);
    box(ink, 0, y, 19.17, width, h, 0.28);
    for (let i = 1; i <= slots; i++)
      box(steel, (i / (slots + 1) - 0.5) * width, y, 19.36, 0.29, h - 0.22, 0.21);
  }
  function lights(w, y, angle, tail = red) {
    for (const s of sides) {
      box(ink, s * 7.23, y, 18.34, w + 0.47, 1.62, 0.63).rotation.z = s * angle;
      box(white, s * 7.23, y + 0.1, 18.71, w, 0.64, 0.29).rotation.z = s * angle;
      box(tail, s * 6.36, 6.94, -18.56, 4.8, 0.86, 0.41);
    }
  }
  function amg() {
    coach('#536782', '#9fafc2', '#24334e', [-16, -9, -2.3, 4.8, 14.52], 9.78);
    grille(10, 6.43, 4.82, chrome, 9);
    disc(chrome, 0, 6.5, 19.55, 1.5, 0.31);
    disc(ink, 0, 6.5, 19.78, 1.12, 0.14);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3;
      box(chrome, Math.sin(a) * 0.5, 6.5 + Math.cos(a) * 0.5, 19.91, 0.29, 1.43, 0.1).rotation.z = -a;
    }
    lights(3.65, 8.1, 0.25);
    box(glass, 0, 14.71, -5.6, 10, 0.16, 5.24);
    for (const s of sides) {
      box(ink, s * 7.65, 4.63, 18.68, 3.05, 1.96, 0.79);
      box(ink, s * 4.85, 9.94, 9.04, 2.38, 0.39, 4.84);
      box(steel, s * 4.85, 10.16, 9.04, 0.35, 0.18, 4.05);
      box(ink, s * 10.42, 7.35, 4.68, 0.38, 2.35, 3.95).rotation.x = 0.24;
      box(chrome, s * 10.69, 7.48, 4.68, 0.19, 0.37, 3.61);
      box('#ffe057', s * 10.76, 4.09, 0, 0.39, 0.4, 13.56);
    }
  }
  function wedge(aventador) {
    const paint = aventador ? '#ffbe10' : '#ff6016',
      high = aventador ? '#ffec76' : '#ffaf42';
    coach(
      paint,
      high,
      aventador ? '#b06b0e' : '#b63016',
      aventador ? [-17, -6.3, 1.9, 13, 13.27] : [-15, -5, 2.65, 11.2, 14.14],
      8.3,
      3.52,
    );
    if (aventador) wing(11.9, 10, ink);
    else box(ink, 0, 9.18, -16.82, 18, 0.59, 2.17);
    box(ink, 0, 5.95, -18.64, 15.69, 3.31, 0.51);
    box(ink, 0, 4.1, 19.14, 8.47, 1.06, 0.46);
    for (let i = 0; i < 4; i++) box(ink, 0, 9.43 + i * 0.8, -14.56 + i * 1.74, 12.75, 0.44, 1.35);
    for (const s of sides) {
      const x = 10.55 * s;
      quad(ink, [x, 4.31, -5.6], [x, 8.01, -7.89], [x, 8, -2.75], [x, 5.67, aventador ? 3 : -0.5]);
      box(high, x, 5.36, 0.33, 0.37, 0.44, 11.43).rotation.x = -0.19;
      box(ink, s * 6.54, 4.68, 18.44, 4.8, 2.4, 0.97).rotation.z = s * 0.18;
      box(ink, s * 6.51, 7.44, 18.23, 5.4, 1.69, 0.83).rotation.z = s * 0.24;
      for (const [color, z] of [
        [white, 18.75],
        [red, -19.08],
      ]) {
        box(color, s * 5.95, 7.35, z, 3.7, 0.48, 0.28).rotation.z = s * 0.27;
        box(color, s * 7.75, 7.45, z, 1.62, 0.5, 0.28).rotation.z = -s * 0.57;
        if (aventador) box(color, s * 7.82, 8.05, z, 1.24, 0.4, 0.28).rotation.z = s * 0.64;
      }
      box(ink, s * 6.83, 8.6, 15.98, 2.75, 0.26, 3.6).rotation.y = s * 0.51;
      box(white, s * 7.13, 8.76, 15.99, 0.48, 0.22, 3.38).rotation.y = s * 0.51;
      if (!aventador) disc(chrome, s * 4.06, 5.6, -19.12, 0.89, 0.42);
    }
  }
  function f40() {
    const scarlet = '#f42d28';
    coach(scarlet, '#ff7e59', '#b61929', [-16, -6, 1.85, 11.8, 14.55], 9.12, 2.22);
    box(ink, 0, 5.95, -18.81, 17.65, 4.09, 0.63);
    box(ink, 0, 4.51, 18.98, 12.53, 1.45, 0.57);
    box(scarlet, 0, 14.1, -17.13, 20, 0.83, 3.01);
    for (let i = 0; i < 5; i++) box(ink, 0, 9.45 + i * 0.87, -15.74 + i * 1.54, 12.1, 0.43, 0.84);
    for (const s of sides) {
      box(scarlet, s * 9.47, 11.21, -16.39, 1.04, 6.44, 3.87).rotation.x = -0.13;
      box(ink, s * 10.55, 6.91, 0, 0.26, 0.46, 32.25);
      box(ink, s * 10.49, 5.91, -4.6, 0.38, 1.58, 3.16).rotation.x = -0.32;
      for (let i = 0; i < 3; i++)
        box(ink, s * 10.44, 8.04, -13.6 + i * 1.53, 0.31, 1.42, 0.44).rotation.x = 0.36;
      box(ink, s * 6.74, 9.64, 14.65, 4.34, 1.74, 3.37).rotation.x = 0.23;
      box(white, s * 6.74, 9.48, 16.39, 3.61, 1.14, 0.4);
      box(amber, s * 7.17, 6.43, 18.49, 3.43, 0.74, 0.84);
      for (const x of [4.7, 7.35]) disc(red, x * s, 6.51, -19.24, 1.15, 0.34);
    }
    for (const x of [-1.5, 0, 1.5]) disc(steel, x, 3.32, -19.13, 0.62, 0.54);
  }
  function supra() {
    coach('#f86b19', '#ffc359', '#bf3320', [-15.35, -7.7, 0.76, 8.79, 15.36], 9.74);
    wing(14, 8.5, '#ff7b17');
    grille(10.6, 5.34, 2.87, ink, 0);
    for (const s of sides) {
      box(ink, 7 * s, 8.17, 18.28, 4.74, 2.04, 0.64).rotation.z = 0.19 * s;
      for (let i = 0; i < 2; i++) {
        disc(white, s * (5.85 + i * 2.13), 8.01 + i * 0.36, 18.74, 0.79, 0.4);
        disc(ink, s * (4.45 + i * 2.88), 7.31, -18.53, 1.48, 1);
        disc(red, s * (4.45 + i * 2.88), 7.31, -19.12, 1.06, 0.35);
      }
      box(ink, 10.53 * s, 5.5, -4.29, 0.51, 2.14, 2.57).rotation.x = -0.45;
      box('#ffdf9c', s * 10.67, 4.25, 0, 0.26, 0.61, 13.41);
    }
  }
  function mustang() {
    coach('#2456de', '#75aefa', '#17328c', [-15, -6.2, 0.81, 7.3, 15.32], 10.09, 1.63);
    wing(12.23, 9.36, ink);
    grille(11.32, 7.29, 3.75, steel, 0);
    lights(3.54, 8.38, 0.19, ink);
    for (const s of sides) {
      for (const [y, z, w] of [
        [10.26, 12.56, 9.63],
        [15.53, -2.6, 6.28],
        [10.3, -16, 3.4],
      ])
        box(chrome, s * 1.15, y, z, 1.76, 0.22, w);
      box(ink, s * 10.58, 4.96, 0, 0.4, 1.11, 13.7);
      for (let i = 0; i < 3; i++)
        box(red, s * (4.64 + 1.52 * i), 7.31, -18.96, 0.83, 2.32, 0.53).rotation.z = s * -0.18;
    }
    box(ink, 0, 10.65, 11.3, 8.5, 0.7, 3.46);
    box(ink, 0, 4.23, 19.09, 17.97, 1.87, 0.5);
  }
  function phantom() {
    coach('#26334d', '#647794', '#15182c', [-16.55, -11.34, 2.67, 7.13, 17.37], 11.42, 1.16);
    grille(10, 7.51, 6.81, chrome, 11);
    lights(3.82, 9.16, 0);
    box('#b5c5d1', 0, 17.62, -4.3, 13.38, 0.29, 13.38);
    box(chrome, 0, 12.05, 16.68, 0.62, 1.29, 0.86);
    for (const s of sides) {
      box(chrome, s * 10.47, 10.5, 0, 0.26, 0.39, 33.1);
      box(steel, s * 8.3, 14.46, -4, 0.86, 5.83, 0.92).rotation.z = 0.23 * s;
      box(ink, s * 10.54, 7.22, -4, 0.22, 6.3, 0.27);
      for (const z of [-5.34, -2.65]) box(chrome, s * 10.62, 9.51, z, 0.3, 0.49, 1.79);
      box(red, s * 8.47, 8.47, -18.25, 1.69, 3.84, 0.69);
    }
  }
  function electric(suv) {
    const paint = suv ? '#204796' : '#e0ecf6';
    if (suv) coach(paint, '#609eee', '#102741', [-17.7, -14.66, 3.75, 8.91, 18.38], 11.46, 1.59);
    else coach(paint, '#ffffff', '#8399b6', [-16.7, -6.43, 1.51, 9.42, 15.03], 9.45, 3.3);
    lights(4.23, suv ? 8.31 : 7.59, 0.21);
    box(ink, 0, 4.55, 19.08, 15.81, 1.54, 0.37);
    box(glass, 0, suv ? 18.59 : 15.24, suv ? -5.3 : -2.53, 12.31, 0.23, suv ? 16.38 : 7.27);
    for (const s of sides) {
      for (const z of suv ? [-10, -3.35] : [-3.9])
        box(ink, s * 8.19, suv ? 14.96 : 12.26, z, 1.09, suv ? 6.99 : 5.46, 0.62).rotation.z = 0.21 * s;
      if (suv) {
        box(steel, s * 6.81, 18.96, -5.47, 0.58, 0.59, 16.85);
        for (const z of [19.16, -19.15])
          box(z > 0 ? white : red, s * 3.67, 8.52, z, 7.63, 0.55, 0.47).rotation.z = s * 0.26;
        box(ink, s * 10.48, 5.35, 0, 0.48, 1.67, 14.87);
      } else {
        box(steel, s * 10.5, 7.59, 2.05, 0.31, 0.4, 1.81);
        box(red, s * 3.75, 7.41, -18.99, 6.65, 0.34, 0.52);
      }
    }
  }
  function hyperion() {
    const neon = '#67faff';
    coach('#8337dd', '#ee7cff', '#351463', [-17, -5.82, 3.22, 14, 13.87], 8.58, 4.09);
    wing(13.9, 10.72, '#4e227e');
    box(glass, 0, 14.06, -1.43, 12, 0.26, 7.93);
    for (const s of sides) {
      box(neon, s * 10.58, 4.77, 0, 0.57, 0.61, 14.32);
      box(neon, s * 5.94, 8.91, 14.56, 0.83, 0.53, 8).rotation.y = 0.47 * s;
      box(neon, s * 5.87, 6.28, 18.4, 6.53, 0.73, 0.75).rotation.z = 0.4 * s;
      box('#e269ff', s * 5.34, 6.23, -18.87, 7.44, 0.98, 0.69).rotation.z = -0.23 * s;
      box(neon, s * 9.68, 10.76, -13.5, 0.64, 4.9, 7.57).rotation.x = 0.37;
      disc('#c770ff', s * 4, 4, -19.14, 1.25, 0.5);
    }
    box(neon, 0, 14.27, -1.44, 0.68, 0.43, 7.72);
  }
  function cargo() {
    shell([
      [6.9, 7, -2, 17, 1],
      [7.72, 8, -2, 17, 0.85, ink],
      [11, 8, -2, 16.6, 1, '#0089ce'],
      [12, 7.6, -2, 16.3, 1, chrome],
    ]);
    shell(
      [
        [12, 7.45, -1.98, 16.13, 1],
        [17.95, 7.46, -1.98, 13.63, 1, glass],
        [19, 7.35, -1.98, 13, 1, sky],
        [20, 8, -2, 13.6, 1.1, '#02bcee'],
      ],
      '#0da4df',
    );
    box('#0673bc', 0, 6.25, -10.2, 19.72, 2.41, 16.52);
    for (const z of [-18, -2.33]) box('#068ed5', 0, 9.05, z, 19.86, 3.62, 0.88);
    for (const s of sides) {
      box('#008fe1', s * 9.57, 9.15, -10.16, 0.87, 3.66, 16.6);
      for (const z of [-17.65, -10, -2.6]) box(steel, s * 10, 9.08, z, 0.38, 3.84, 0.57);
      box('#ff54d3', s * 10, 10.76, -10.23, 0.54, 0.47, 16.9);
      box('#4be7ff', s * 8.09, 18.82, 5.77, 0.5, 0.46, 15.01);
      box(white, s * 5.3, 9.35, 16.99, 3.04, 1.34, 0.66);
      box(red, s * 7.8, 6.17, -18.47, 2.2, 1.1, 0.72);
      box(steel, s * 7.34, 14.89, 10, 0.78, 6.31, 0.67);
    }
    for (let i = -2; i <= 2; i++) box(i % 2 ? '#ff59cb' : '#4be7ff', i * 2.8, 19.79, 13.43, 2.35, 0.86, 0.71);
    box(ink, 0, 9.22, 17.18, 5.31, 2.1, 0.45);
    for (const y of [8.84, 9.6]) box(steel, 0, y, 17.43, 4.52, 0.26, 0.26);
    for (const s of sides) {
      box(ink, 8.11 * s, 12.51, 6.2, 0.51, 0.77, 2.52);
      box('#ff71ce', 8.15 * s, 8.41, 7.25, 0.48, 0.42, 15.9);
      disc(chrome, s * 1.94, 4.55, 11.6, 2.62, 0.45, true, car);
      disc(steel, s * 2.24, 4.55, 11.6, 1.67, 0.23, true, car);
    }
    disc(tyre, 0, 4.55, 11.6, 4.55, 3.55, true, car);
  }
  // Bikes use the same four cameras and the same contact line, but a single track.
  function rod(c, p, q, r = 0.39, parent = body) {
    const a = new T.Vector3(...p),
      b = new T.Vector3(...q);
    const bar = mesh(new T.CylinderGeometry(r, r, a.distanceTo(b), 10), c, 0, 0, 0, parent);
    bar.position.copy(a).lerp(b, 0.5);
    bar.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
    return bar;
  }
  function cycle(name, paint, accent, bike) {
    const city = name === 'martin-107',
      cub = name === 'honda-super-cub',
      retro = name === 'vespa-primavera-150',
      evo = name === 'vinfast-evo200',
      cruiser = name === 'harley-davidson-fat-boy',
      tour = name === 'bmw-r1250-gs',
      naked = name === 'kawasaki-z1000',
      scooter = cub || retro || evo,
      sport = !scooter && !bike && !cruiser;
    const radius = bike ? 6.18 : scooter && !cub ? 4.19 : 5.18,
      axle = bike ? 12.18 : cruiser ? 13.41 : 12.5;
    const saddle = bike ? 18.75 : cruiser ? 13.92 : 15.94;
    const width = bike ? 1.42 : cruiser ? 3.91 : sport ? 3.26 : 2.25;
    for (const end of sides) {
      const wheel = new T.Group();
      wheel.position.set(0, radius, end * axle);
      wheels.push(wheel);
      car.add(wheel);
      const tyreR = bike ? (city ? 0.48 : 0.76) : scooter ? 0.98 : 1.24;
      if (!bike)
        for (const s of sides) {
          const rimX = s * (width / 2 + 0.04);
          const rim = mesh(
            new T.TorusGeometry(radius - 1.68, 0.2, 8, 32),
            cruiser ? steel : accent,
            rimX,
            0,
            0,
            wheel,
          );
          rim.rotation.y = Math.PI / 2;
          for (let i = 0; i < 5; i++) {
            const a = (i * 2 * Math.PI) / 5;
            rod(
              i % 2 ? chrome : steel,
              [rimX, 0, 0],
              [rimX, Math.cos(a) * (radius - 1.62), Math.sin(a) * (radius - 1.62)],
              0.26,
              wheel,
            );
          }
        }
      const ring = mesh(new T.TorusGeometry(radius - tyreR, tyreR, 10, 32), ink, 0, 0, 0, wheel);
      ring.rotation.y = Math.PI / 2;
      ring.scale.z = width / (2 * tyreR);
      const inner = radius - tyreR * 1.76;
      const rim = mesh(
        new T.TorusGeometry(inner, bike ? 0.21 : 0.39, 8, 32),
        bike || cruiser ? chrome : accent,
        0,
        0,
        0,
        wheel,
      );
      rim.rotation.y = Math.PI / 2;
      disc(steel, 0, 0, 0, bike ? 0.64 : 1.67, width, true, wheel);
      for (let i = 0; i < (bike ? 12 : 6); i++) {
        const a = (i * Math.PI) / (bike ? 6 : 3);
        rod(
          i % 3 ? steel : chrome,
          [0, 0, 0],
          [0, Math.cos(a) * inner, Math.sin(a) * inner],
          bike ? 0.117 : 0.29,
          wheel,
        );
        if (i < 6)
          box(
            '#41495b',
            0,
            Math.cos(a * 2) * radius,
            Math.sin(a * 2) * radius,
            width * 0.71,
            0.16,
            0.64,
            wheel,
          ).rotation.x = a * 2;
      }
      if (!bike || city) {
        const guard = mesh(
          new T.TorusGeometry(radius + 0.56, bike ? 0.32 : 0.62, 8, 18, 1.96),
          paint,
          0,
          radius,
          end * axle,
        );
        guard.rotation.y = Math.PI / 2;
        guard.rotateZ(0.54);
        guard.scale.z = (width + 0.7) / (bike ? 0.64 : 1.24);
      }
    }
    const stem = bike ? 18.85 : cruiser ? 17.3 : 18.23;
    const bars = new T.Group();
    const handles = new T.Group();
    bars.add(handles);
    body.add(bars);
    const grip = bike ? 25.5 : cruiser ? 18.6 : 20.5;
    // Keep the stem connected even when the end-view projection raises the bars.
    rod(steel, [0, stem - 6, 8.74], [0, grip, 8.74], bike ? 0.47 : 0.72, bars);
    for (const s of sides) {
      const fork = s * (width * 0.5 + 0.39);
      rod(sport ? '#f5af36' : steel, [fork, radius, axle], [fork, stem, 8.74], bike ? 0.4 : 0.62);
      rod(steel, [fork, radius, -axle], [fork, 8, 0], bike ? 0.29 : 0.65);
      rod(paint, [fork, radius, -axle], [s * 0.8, saddle - 1, -4], bike ? 0.29 : 0.57);
      const inner = GRIP_WIDTH - 1.45;
      rod(steel, [0, grip, 8.74], [s * inner, grip, GRIP_FORWARD], 0.41, bars);
      // Brake clamp and lever below the fingers leave both ends of the grip readable.
      box(steel, s * inner, grip, GRIP_FORWARD, 0.52, 1.2, 1.2, bars);
      rod(
        steel,
        [s * inner, grip, GRIP_FORWARD],
        [s * (GRIP_WIDTH + 0.8), grip - 1.12, GRIP_FORWARD + 0.8],
        0.17,
        bars,
      );
      box(ink, s * GRIP_WIDTH, grip, GRIP_FORWARD, 3.1, 0.95, 1.05, handles);
      box(chrome, s * (GRIP_WIDTH + 1.48), grip, GRIP_FORWARD, 0.3, 1.01, 1.11, handles);
      if (bike) {
        rod(ink, [s * inner, grip, GRIP_FORWARD], [s * 2, grip - 3.25, 9], 0.19, bars);
        rod(ink, [s * 2, grip - 3.25, 9], [0, grip - 4, 8.74], 0.19, bars);
      }
      if (!bike) {
        rod(steel, [s * inner, grip, GRIP_FORWARD], [s * 8.6, grip + 3.4, 9.8], 0.25, bars);
        box(ink, s * 8.6, grip + 3.4, 9.8, 2.02, 1.4, 1.17, bars);
        box(chrome, s * 8.6, grip + 3.4, 9.22, 1.52, 0.88, 0.22, bars);
      }
    }
    const seatColor = retro || city ? '#923d25' : ink;
    box(seatColor, 0, saddle, -4, bike ? 3.82 : 6.15, bike ? 1.21 : 1.9, bike ? 5.73 : 10.64);
    box(red, 0, bike ? saddle - 2 : 14, -14.64, bike ? 1.81 : 4.94, 1.27, 1.75);
    if (bike) {
      rod(steel, [0, 7, 0], [0, saddle, -4], 0.51);
      rod(paint, [0, 7, 0], [0, 17, 9.36], 0.83);
      rod(paint, [0, city ? 10 : 15, -3.3], [0, 17, 9.36], 0.59);
      rod(ink, [0, 16.77, 9.47], [0, stem, 8.74], 0.66);
      rod(steel, [0, saddle - 2, -14.6], [0, saddle - 2, -3.65], 0.27);
      rod(steel, [0, saddle - 2, -14.6], [0, radius, -axle], 0.28);
      disc(white, 0, stem + 1, 9.82, 1.017, 1.12);
      const crank = new T.Group();
      crank.position.set(0, 7.9, 0);
      car.add(crank);
      // The seated pose is coasting. Keep the pedals at foot height instead
      // of attaching the crank to the wheel rotation and losing the soles.
      disc(steel, 1, 0, 0, 2.1, 0.55, true, crank);
      for (const s of sides) {
        rod(steel, [1.55 * s, 0, 0], [1.55 * s, 0, s * 1.1], 0.25, crank);
        box(ink, s * 2.4, 0, s * 1.1, 2.04, 0.61, 2.6, crank);
      }
      if (city) {
        box('#bb8349', 0, 16.12, 14.02, 8.7, 5.41, 5.95);
        for (const y of [14.25, 16.2, 18.55]) box('#f6c278', 0, y, 14.07, 9.04, 0.57, 6.32);
        box('#804934', 0, 18.89, 14.04, 7.48, 0.18, 4.55);
        box('#e99377', 0, 16.96, -11.88, 4, 0.94, 6.38);
      } else {
        rod(accent, [0, 10, 3], [0, 13, 6], 0.92);
        box(amber, 0, 15.18, -14.7, 2.13, 0.6, 1.41);
      }
    } else {
      box(ink, 0, 8.32, 0, 5.29, 4.41, 12.84);
      for (const s of sides) {
        box(steel, 2.78 * s, 8.15, 1.65, 0.41, 3.24, 5.19);
        for (let i = 0; i < 3; i++) box(ink, 3.09 * s, 7.65 + i * 0.84, 1.7, 0.18, 0.33, 4.83);
        box(amber, s * 3.83, 13.81, -14.19, 1.19, 0.84, 1.25);
      }
      // The muffler lives on the right, the chain and side stand on the left.
      rod(cruiser ? chrome : steel, [3.31, 6.75, 1.78], [3.31, cruiser ? 6.94 : 10.6, -14.5], 1.07);
      rod(ink, [-2.21, 6.74, 0.23], [-2.21, 5.29, -12.6], 0.74);
      if (scooter) {
        shell([
          [7.38, 3.13, -14.93, -0.6, 1.47],
          [10.81, 4.02, -15.2, 0.67, 2.14, paint],
          [13.81, 3.63, -14.16, 1.06, 1.96, paint],
          [15.25, 2.86, -12.84, 0.65, 1.46, accent],
        ]);
        box(paint, 0, 6.46, 4.14, 7.57, 1.58, 9.13);
        box(cub ? chrome : paint, 0, 12.63, 8.62, 7.49, 12.01, 2.48).rotation.x = 0.11;
        box(accent, 0, 13.08, 10.11, 2.07, 8.31, 0.73).rotation.x = 0.11;
        box(paint, 0, 18.7, 8.71, 8.72, 3.64, 3.18);
        if (evo) box(white, 0, 18.82, 10.42, 5.1, 1.4, 0.47);
        else {
          disc(chrome, 0, 19.16, 10.63, 2.12, 1.46);
          disc(white, 0, 19.16, 11.51, 1.62, 0.38);
        }
        if (cub) box(steel, 0, 16.1, -13.57, 6.57, 0.7, 7.54);
        if (retro)
          for (let i = 0; i < 3; i++)
            box('#852536', 3.95, 11.98, -10.8 + i * 1.26, 0.49, 2.11, 0.47).rotation.x = 0.36;
      } else {
        shell([
          [10.18, 2.74, -3.91, 6.89, 1.89],
          [14.03, 4.55, -3.66, 8.11, 2.01, paint],
          [17.91, 3.46, -1.7, 6.56, 1.35, paint],
          [18.7, 2.14, 0.04, 5.5, 1.12, accent],
        ]);
        box(paint, 0, 14.44, -10.52, 5.41, 2.51, 10.55).rotation.x = 0.21;
        if (cruiser) {
          disc(chrome, 0, 17.53, 10.32, 3.03, 3.81);
          disc(white, 0, 17.53, 12.27, 2.41, 0.54);
          rod(chrome, [3.4, 9.3, 2], [3.4, 9.39, -13.72], 0.89);
          for (const s of sides) disc(chrome, s * 3.3, 9, 1.14, 2.28, 1.28, true);
        } else {
          const ninja = name === 'kawasaki-ninja-h2';
          const yamaha = name === 'yamaha-yzf-r1';
          const height = naked ? 17.54 : tour ? 23 : ninja ? 22.14 : yamaha ? 20 : 21;
          shell(
            [
              [12.72, 2.38, 6.3, 13.43, 1.3],
              [16.63, 5.16, 5.04, 15.37, 2.5, paint],
              [height, 3.23, 5.3, 10.15, 1.24, glass],
            ],
            paint,
          );
          for (const s of sides) {
            if (yamaha) {
              disc(white, s * 2.18, 15.68, 15.13, 0.78, 0.74);
              box(chrome, s * 3.62, 9.1, 4.16, 2.12, 2.41, 7.72).rotation.x = 0.27;
            } else if (ninja) {
              box(ink, s * 5.22, 15.36, 10.84, 3.75, 0.72, 4.51).rotation.z = -s * 0.4;
              box(white, 0, 16.31, 15.24, 2.33, 1.51, 0.96);
              rod(accent, [s * 4.65, 11.7, 1.31], [s * 4.65, 7.95, 5.51], 0.38);
            } else box(white, s * 2.18, 16.31, 14.99, 3.18, 1.01, 0.96).rotation.z = s * 0.29;
            if (!naked) box(paint, s * 3.52, 10.86, 4.16, 1.6, 8.87, 6.72).rotation.x = 0.31;
            rod(accent, [s * 4.65, 11.7, 1.31], [s * 4.65, 15.71, 9.52], 0.68);
            rod(accent, [s * 3.4, 15, -10], [s * 3.4, 12.5, -3], 0.46);
            if (tour) {
              box(steel, s * 5.56, 12.15, -10.22, 4.54, 7.72, 8.17);
              box(ink, s * 5.56, 15.95, -10.22, 4.89, 1.06, 8.56);
              box(amber, s * 5.56, 13.65, -14.38, 2.85, 0.82, 0.48);
            }
          }
        }
      }
    }
    return { radius, axle, track: width / 2 - 1.83, bars, handles, grip };
  }
  const fleet = {
    'mercedes-benz-g63': [g63, true],
    'porsche-911': [gt3],
    'mercedes-amg-gt': [amg, false, ink, chrome],
    'lamborghini-huracan': [() => wedge(false), false, ink, steel],
    'lamborghini-aventador': [() => wedge(true), false, ink, amber],
    'ferrari-f40': [f40, false, '#b61220', chrome],
    'toyota-supra-mk4': [supra, false, '#d94919', chrome],
    'ford-mustang': [mustang, false, ink, steel],
    'rolls-royce-phantom': [phantom, false, ink, chrome],
    'tesla-model-s': [() => electric(false), false, steel, steel],
    'vinfast-vf9': [() => electric(true), true, ink, chrome],
    'astral-hyperion': [hyperion, false, '#ef8df9', '#63fcff'],
    'bagac-cabin-led': [cargo, true, ink, steel],
  };
  const cycles = {
    'trek-marlin-7': ['#1299eb', '#fdba24', true],
    'martin-107': ['#d7e6ec', '#bc8257', true],
    'vespa-primavera-150': ['#f4456d', '#ffe3bf'],
    'honda-super-cub': ['#159dde', '#faf4cf'],
    'vinfast-evo200': ['#13cfd1', ink],
    'harley-davidson-fat-boy': ['#31313e', '#f38b26'],
    'kawasaki-ninja-h2': ['#323c51', '#87fb33'],
    'kawasaki-z1000': ['#0eb281', '#b6fd55'],
    'bmw-r1250-gs': ['#eff6ff', '#267cef'],
    'ducati-panigale-v4': ['#ed1c32', '#fbf4d8'],
    'yamaha-yzf-r1': ['#234ef2', '#72e4fa'],
  };
  const output = {};
  for (const name of [...Object.keys(fleet), ...Object.keys(cycles)]) {
    if (only.length && !only.includes(name)) continue;
    const [build, suv, arch, rimColor] = fleet[name] ?? [];
    const single = cycles[name];
    const category = single ? (single[2] ? 'bicycles' : 'motorcycles') : 'cars';
    car.clear();
    body.clear();
    wheels.length = 0;
    car.add(body);
    const style = single && ridingStyle(category + '/' + name);
    const { radius, axle, track, bars, handles, grip } = single
      ? cycle(name, ...single)
      : runningGear(suv, arch, rimColor, build === cargo);
    build?.();
    function draw(yaw, tilt, scale, frame, dir) {
      car.rotation.y = yaw;
      body.position.y = [0, 0.11, -0.22, 0.05][frame];
      for (const wheel of wheels) wheel.rotation.x = (frame * Math.PI) / 7.5;
      const camera = new T.OrthographicCamera(-24 / scale, 24 / scale, 20 / scale, -20 / scale, 0.1, 200);
      const reach = Math.abs(Math.cos(yaw)) * axle + Math.abs(Math.sin(yaw)) * (track + 1.83);
      const floor = radius * (Math.cos(tilt) - 1) - reach * Math.sin(tilt);
      camera.position.set(0, 90 * Math.sin(tilt), 90 * Math.cos(tilt));
      camera.lookAt(0, 0, 0);
      // The GT3 splitter projects below the tyre contact line in the end views.
      const lip = Math.abs(Math.cos(yaw)) > 0.99 && (build === gt3 || name === 'vinfast-vf9') ? 0.84 : 0;
      // Half a pixel more coverage keeps narrow bicycle tyres visible in the 48×40 fallback.
      const contact = single?.[2] && Math.abs(Math.cos(yaw)) > 0.99 ? 18 : single ? 17.7 : 17.55;
      camera.translateY((contact - lip) / scale + floor);
      if (bars) {
        // Invert the orthographic projection at the near rubber grip, not
        // the steering column. The same target anchors the rider in Phaser.
        const depth = GRIP_WIDTH * Math.abs(Math.sin(yaw)) + GRIP_FORWARD * Math.cos(yaw);
        bars.position.y =
          dir === undefined
            ? 0
            : (gripHeight(style, dir) + contact - 17 + floor + depth * Math.sin(tilt)) / Math.cos(tilt) -
              grip;
      }
      renderer.render(scene, camera);
      return camera;
    }
    const sheet = document.createElement('canvas');
    sheet.width = 576;
    sheet.height = 480;
    const ctx = sheet.getContext('2d');
    const front = single ? sheet.cloneNode() : null;
    const near = front?.getContext('2d');
    renderer.setSize(288, 240);
    for (const [dir, yaw] of [0, -Math.PI / 2, Math.PI / 2, Math.PI].entries()) {
      const side = dir === 1 || dir === 2;
      for (let f = 0; f < 4; f++) {
        const camera = single
          ? // The bicycle has no fairing to hide mismatched foreshortening:
            // use the rider camera for both end views, with a fixed handlebar.
            draw(yaw, side ? 0.16 : single[2] ? 0.12 : 0.34, 1, f, dir)
          : draw(yaw, side ? 0.24 : suv ? 0.47 : 0.365, side ? 0.98 : suv ? 1.1 : 1.22, f);
        ctx.drawImage(renderer.domElement, 144 * f, 120 * dir, 144, 120);
        if (near && !side) {
          // Keep only geometry in front of the legs: fork and fairing going
          // down, rear wheel and luggage rack going up. Never cover the hips.
          renderer.clippingPlanes = [new T.Plane(new T.Vector3(0, 0, 1), dir === 0 ? -5 : -8)];
          // Fingers wrap over the rubber; only the centre bar crosses the torso.
          handles.visible = false;
          renderer.render(scene, camera);
          handles.visible = true;
          near.drawImage(renderer.domElement, 144 * f, 120 * dir, 144, 120);
          renderer.clippingPlanes = [];
        }
      }
    }
    // One dark contour, no coloured halos around the transparent parts.
    const pixels = ctx.getImageData(0, 0, 576, 480);
    const solid = Uint8Array.from({ length: 576 * 480 }, (_, i) => pixels.data[i * 4 + 3] >= 128);
    for (let i = 0; i < solid.length; i++) {
      if (solid[i]) pixels.data[i * 4 + 3] = 255;
      else if (solid[i - 1] || solid[i + 1] || solid[i - 576] || solid[i + 576])
        pixels.data.set([16, 24, 39, 255], 4 * i);
      else pixels.data.set([0, 0, 0, 0], 4 * i);
    }
    ctx.putImageData(pixels, 0, 0);
    if (near) {
      // Use the exact same opaque pixels as the base so the two layers cannot halo.
      const mask = near.getImageData(0, 0, 576, 480);
      for (let i = 0; i < mask.data.length; i += 4) {
        const row = Math.floor(i / (4 * sheet.width));
        const dir = Math.floor(row / 120);
        // The projecting fork alone misses both sides of the motor and the
        // exhaust. Below the seat use their full silhouette, never a box cut
        // across the rider. Keep the pedals and the near leg free in profile.
        const engine =
          category === 'motorcycles' &&
          (dir === 0 || dir === 3) &&
          row % 120 >= (37 - gripHeight(style, dir) + 8) * 3;
        if (!engine && mask.data[i + 3] < 128) pixels.data.fill(0, i, i + 4);
      }
      near.putImageData(pixels, 0, 0);
    }
    renderer.setSize(768, 640);
    draw(0.98, 0.32, 0.97, 0);
    output[name] = {
      category,
      sheet: sheet.toDataURL(),
      front: front?.toDataURL(),
      studio: renderer.domElement.toDataURL(),
    };
  }
  renderer.dispose();
  return output;
}
