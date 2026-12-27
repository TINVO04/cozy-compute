import { SHOWROOM_PEDESTALS } from '@cozy/game-data';
import type Phaser from 'phaser';
import { rideOf, rideSheet } from './rides';
import { ensureVehicleTexture, vehicleDensity } from './vehicle-loader';

// Same enamel, brass and winged wheel on the street and on the showroom floor.
const ink = '#182e38',
  deep = '#143c40',
  pine = '#176059',
  jade = '#31897a',
  mint = '#83e0bb',
  brass = '#cb8847',
  gold = '#f6c574',
  light = '#fff2c4',
  ivory = '#fff8e0';

export function garageSurface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const r = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const oval = (color: string, x: number, y: number, rx: number, ry = rx) => {
    for (let i = -ry; i <= ry; i++) {
      const dx = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2));
      r(color, x - dx, y + i, dx * 2 + 1, 1);
    }
  };
  const title = (text: string, x: number, y: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 ' + size + 'px system-ui, sans-serif';
    ctx.fillText(text, x, y);
  };
  const wheel = (x: number, y: number, s: number) => {
    for (let i = 0; i < 3; i++) {
      const span = (18 - i * 3) * s;
      r(i === 0 ? light : gold, x - span, y + (i * 3 - 4) * s, 2 * span, 2 * s);
    }
    oval(deep, x, y, 8 * s);
    oval(gold, x, y, 7 * s);
    oval(ink, x, y, 6 * s);
    oval(mint, x, y, 5 * s);
    oval(pine, x, y, 4 * s);
    r(light, x - 4 * s, y - s, 8 * s, s);
    r(light, x, y, s, 4 * s);
    oval(gold, x, y, 2 * s);
    oval(ivory, x, y, s);
  };
  const plant = (x: number, y: number, s: number) => {
    oval('#19323a47', x, y, 9 * s, 2 * s);
    r(ink, x - 5 * s, y - 8 * s, 10 * s, 8 * s);
    r('#b96d40', x - 4 * s, y - 7 * s, 8 * s, 6 * s);
    r('#eb9c59', x - 4 * s, y - 7 * s, 5 * s, 5 * s);
    r(ink, x - 6 * s, y - 9 * s, 12 * s, 3 * s);
    r(gold, x - 5 * s, y - 8 * s, 10 * s, s);
    for (const [dx, dy, rad] of [
      [0, -17, 5],
      [-4, -14, 4],
      [4, -13, 4],
      [0, -12, 4],
    ] as const) {
      const cx = x + dx * s,
        cy = y + dy * s;
      oval(deep, cx, cy, rad * s);
      oval('#278461', cx, cy - s, (rad - 1) * s);
      oval('#72bf6d', cx - s, cy - 2 * s, (rad - 2) * s);
      r('#d1df7c', cx - 2 * s, cy - 3 * s, 2 * s, s);
    }
  };
  return { canvas, r, oval, title, wheel, plant, ink, deep, pine, jade, mint, gold, light };
}

export function paintVehicleDealer() {
  const { canvas, r, oval, title, wheel, plant } = garageSurface(162, 142);
  // Recessed shop front, stone piers and a ribbed copper roof.
  r('#17343c52', 5, 129, 152, 11);
  r(ink, 11, 34, 140, 96);
  r('#c58a56', 14, 36, 134, 90);
  for (let x = 15; x < 148; x += 4) {
    r('#844832', x, 40, 2, 85);
    r('#edb877', x + 2, 40, 1, 85);
  }
  for (let row = 0; row < 12; row++) {
    const x = 18 - row;
    r(ink, x, 8 + row * 2, 162 - x * 2, 2);
    r(row < 3 ? jade : pine, x + 2, 8 + row * 2, 158 - x * 2, 2);
    for (let rib = -5; rib <= 5; rib++) {
      const dx = 81 + rib * 11 + Math.round((rib * row) / 6);
      r(deep, dx - 1, 8 + row * 2, 3, 2);
      r('#62b398', dx - 1, 8 + row * 2, 1, 2);
    }
  }
  r(ink, 5, 31, 152, 9);
  r(mint, 6, 32, 150, 2);
  r(jade, 7, 34, 148, 2);
  r(brass, 8, 38, 146, 1);
  // Enamel marquee. The crest rises above the sign but clears the seasonal lights.
  r(ink, 21, 37, 120, 29);
  r(brass, 23, 38, 116, 26);
  r(light, 24, 38, 114, 2);
  r(deep, 25, 40, 112, 22);
  oval(ink, 81, 32, 12);
  oval(gold, 81, 32, 11);
  oval(deep, 81, 32, 10);
  wheel(81, 32, 1);
  title('GARA BẠC HÀ', 81, 52, 13, light);
  for (const x of [29, 131]) {
    r(gold, x, 49, 2, 5);
    r(gold, x - 1, 50, 4, 3);
  }
  for (const x of [12, 142]) {
    r('#eac38b', x, 40, 8, 85);
    r(light, x, 40, 3, 85);
    r('#b48257', x + 7, 40, 1, 85);
    for (let y = 45; y < 125; y += 12) r('#c99159', x, y, 8, 1);
    r(ink, x, 49, 8, 13);
    r(brass, x + 1, 50, 6, 10);
    r(light, x + 2, 51, 4, 8);
    r('#fff', x + 3, 52, 2, 5);
  }
  for (const x of [20, 94]) {
    r(ink, x - 1, 72, 50, 52);
    r('#397474', x + 1, 74, 46, 47);
    r('#234955', x + 2, 76, 44, 42);
    for (let i = 0; i < 14; i++) r('#f7e8b210', x + 17 - i, 80 + i * 2, 14 + i * 2, 2);
    r('#619d95', x + 2, 108, 44, 10);
    oval(deep, x + 24, 114, 22, 4);
    oval('#b9dfc4', x + 24, 113, 21, 3);
    r(mint, x + 2, 80, 44, 1);
    r(light, x + 15, 77, 18, 2);
    r('#ffffed', x + 17, 78, 14, 1);
    for (let i = 0; i < 11; i++) {
      r('#d3fffa52', x + 14 - i, 82 + i, 4, 1);
      r('#d3fffa52', x + 21 - i, 82 + i, 1, 1);
    }
    r(gold, x + 1, 120, 46, 2);
    r('#f5d696', x, 124, 48, 2);
  }
  // Glazed double doors and brass handles. Wreath centre at (81,88) in winter.
  r(ink, 69, 71, 24, 56);
  r('#458485', 71, 74, 20, 49);
  r('#275361', 72, 76, 18, 45);
  for (let i = 0; i < 12; i++) r('#447384', 72, 97 + i, 16 - i, 1);
  r(ink, 80, 76, 2, 46);
  r(jade, 71, 114, 20, 6);
  for (const x of [76, 84]) {
    r(ink, x - 1, 101, 4, 10);
    r(gold, x, 102, 2, 8);
    r(light, x, 102, 1, 6);
  }
  r(ink, 7, 65, 148, 8);
  r('#488e76', 8, 65, 146, 5);
  for (let x = 9; x < 153; x += 8) {
    r((x - 9) % 16 === 0 ? mint : light, x, 65, 8, 4);
    r((x - 9) % 16 === 0 ? jade : brass, x, 69, 8, 2);
  }
  r(ink, 62, 64, 38, 10);
  r(gold, 63, 65, 36, 2);
  r(pine, 64, 67, 34, 4);
  r(light, 70, 72, 22, 1);
  r('#79563f', 7, 126, 148, 8);
  r('#f5dbac', 7, 126, 148, 4);
  r('#fff1c6', 7, 126, 148, 1);
  for (let x = 14; x < 155; x += 16) r('#cdab83', x, 127, 1, 3);
  r(ink, 60, 124, 42, 14);
  r(pine, 61, 124, 40, 13);
  r(jade, 64, 125, 34, 10);
  for (const x of [63, 98]) r(gold, x, 124, 1, 13);
  for (let i = 0; i < 4; i++) {
    r(light, 80 - i * 2, 127 + i * 2, 3, 2);
    r(light, 80 + i * 2, 127 + i * 2, 3, 2);
  }
  for (const x of [14, 148]) plant(x, 131, 1);
  return canvas;
}

/** Keep vehicles live rather than baking a still-empty holiday sheet into the facade. */
export function addDealerWindows(scene: Phaser.Scene, building: Phaser.GameObjects.Image) {
  const row = (first: number) => [
    ...SHOWROOM_PEDESTALS[first]!.vehicles,
    ...SHOWROOM_PEDESTALS[first + 1]!.vehicles,
  ];
  const rows = [row(0), row(2)];
  let selection = 0;
  const windows = rows.map((ids, i) =>
    scene.add
      .image(building.x + (i === 0 ? -37 : 37), building.y - 28, ensureVehicleTexture(scene, ids[0]!, 2))
      .setDepth(building.depth + 0.5),
  );
  const display = () => {
    rows.forEach((ids, i) => {
      const id = ids[selection % ids.length]!;
      const image = windows[i]!;
      const show = () => {
        if (!image.scene || ids[selection % ids.length] !== id) return;
        image.setTexture(ensureVehicleTexture(scene, id, 2));
        const ride = rideOf(id);
        if (ride) {
          const [w, h] = ride.frame as [number, number];
          image.setOrigin(w > 160 ? 0.65 : 0.5, 0.5 + ride.ground / h).setScale(26 / w);
        } else image.setOrigin(0.5, 38 / 40).setScale(1 / vehicleDensity(id));
      };
      if (rideOf(id))
        void rideSheet(id).then(show, () => {}); // Retain the previous model on a failed download.
      else show();
    });
  };
  display();
  const timer = scene.time.addEvent({
    delay: 8000,
    loop: true,
    callback: () => {
      selection++;
      display();
    },
  });
  const stop = () => timer.remove();
  scene.events.once('shutdown', stop);
  scene.events.once('destroy', stop);
}
