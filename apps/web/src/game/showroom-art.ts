import { addLetters, letteredTexture } from '../art/lettering';
import type Phaser from 'phaser';
import { SHOWROOM_PEDESTALS, VEHICLE_DISPLAYS, vehicleById, type VehicleDef } from '@cozy/game-data';
import { garageSurface } from '../art/garage';
import { ROAD_SCALE } from '../art/rider';
import { RIDE_DOTS, rideOf } from '../art/rides';
import { ensureVehicleTexture } from '../art/vehicle';
import { vehicleDensity } from '../art/vehicle-loader';
import { useUi } from '../lib/store';
import { play } from '../lib/sound';
import { isRightClickPointer, onPrimaryPointerDown } from './farm-pointer';

export const SHOWROOM_TEXTURE_KEY = 'showroom:interior:v3';
export const SHOWROOM_PEDESTAL_WIDTH = 136;
export const SHOWROOM_PEDESTAL_HEIGHT = 66;
export const SHOWROOM_VEHICLE_SCALE = 2;
/** Tyre line relative to the display image, matching row 37 of a 2x road sprite. */
const WHEELS_Y = 22;
/** Puts a vehicle on its pedestal: the finer pictures have more dots, and the longer one is, the less it is enlarged. */
function park(image: Phaser.GameObjects.Image, id: string): number {
  const ride = rideOf(id);
  if (!ride) {
    const size = SHOWROOM_VEHICLE_SCALE / vehicleDensity(id);
    // Keep the tyre contact row (37) above the plinth rim at either density.
    image.setScale?.(size)?.setOrigin?.(0.5, 26 / 40);
    return size;
  }
  const [w, h] = ride.frame as [number, number];
  const scale = Math.min(1.8, Math.sqrt((230 * ROAD_SCALE) / w)) / ROAD_SCALE;
  const size = scale / RIDE_DOTS;
  image
    .setScale(size) // Whoever pulls it stands far out to the right.
    .setOrigin(w > 160 ? 0.65 : 0.5, 0.5 + (ride.ground - WHEELS_Y / scale) / h);
  return size;
}

/** A single cached backdrop. Foreground vehicles and their controls are separate. */
export function buildShowroomTexture(scene: Phaser.Scene): string {
  return letteredTexture(scene, SHOWROOM_TEXTURE_KEY, paintShowroom);
}

function paintShowroom(): HTMLCanvasElement {
  const { canvas, r, oval, title, wheel, plant, ink, deep, pine, jade, mint, gold, light } = garageSurface(
    640,
    480,
  );
  // Tiled limestone. Broad bands of light from the clerestory instead of dark grout.
  r(ink, 0, 0, 640, 480);
  r('#beb8a2', 24, 72, 592, 384);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      const x = 26 + i * 49,
        y = 72 + j * 32;
      r((i + j) % 2 ? '#e3dfc8' : '#dedac2', x, y, 48, 31);
      r('#f7efd6', x, y, 48, 1);
      r('#eeead1', x, y, 1, 31);
    }
  for (let i = 0; i < 130; i++)
    for (const x of [90, 158, 502, 570]) {
      r('#fffce335', x - Math.floor(i / 3), 74 + i, 44, 1);
      r('#fffce336', x + 48 - Math.floor(i / 3), 74 + i, 5, 1);
    }
  // Runner, fine double edging and the brass wheel inlaid at the crossing.
  r(deep, 282, 72, 76, 384);
  r(pine, 286, 72, 68, 384);
  for (let y = 72; y < 456; y += 4) r('#ffffff08', 286, y, 68, 2);
  for (const x of [284, 355]) r(gold, x, 72, 1, 384);
  for (const x of [289, 350]) r('#5ba88b', x, 72, 1, 384);
  for (let y = 92; y < 420; y += 30)
    for (const x of [289, 350]) {
      oval(pine, x, y, 3);
      oval(gold, x, y, 1);
    }
  oval(deep, 320, 237, 46, 36);
  oval(gold, 320, 237, 44, 34);
  oval(pine, 320, 237, 42, 32);
  oval(jade, 320, 237, 40, 30);
  oval(deep, 320, 237, 39, 29);
  wheel(320, 237, 2);
  // Sunset behind a wrap-around bank of steel windows.
  r('#55959e', 24, 10, 592, 55);
  for (const [y, color] of [
    [16, '#86bbb4'],
    [23, '#b8d6be'],
    [30, '#ffe5b2'],
    [38, '#ffbe86'],
    [46, '#ed9672'],
  ] as const)
    r(color, 24, y, 592, 55 - y);
  oval('#fff6c4', 128, 33, 13);
  for (const x of [49, 154, 454, 537]) {
    r('#fff4c7', x, 24, 40, 2);
    r('#fff4c7', x + 7, 22, 21, 2);
    r('#fff4c7', x + 14, 20, 8, 2);
  }
  for (let i = 0; i < 45; i++) {
    const h = 10 + ((i * i * 5 + i * 3) % 21),
      x = 26 + i * 13;
    r('#a78277', x, 59 - h, 14, h);
    r('#a78277', x + 4, 56 - h, 5, 3);
  }
  for (let i = 0; i < 32; i++) {
    const h = 9 + ((i * 11 + 3) % 20),
      x = 26 + i * 18;
    r('#416671', x, 62 - h, 17, h);
    r('#345364', x + 11, 62 - h, 6, h);
    for (let j = 0; j < h - 3; j += 5) r(j % 3 ? '#649095' : gold, x + 2, 64 - h + j, 7, 2);
  }
  for (const x of [27, 91, 155, 419, 483, 547]) {
    for (let i = 0; i < 40; i++) {
      r('#ffffff27', x + 24 - Math.floor(i / 2), 14 + i, 10, 1);
      r('#ffffff30', x + 39 - Math.floor(i / 2), 14 + i, 3, 1);
    }
    r(ink, x, 12, 4, 49);
    r('#637c78', x + 4, 12, 1, 49);
  }
  r(ink, 22, 11, 596, 4);
  r(ink, 22, 55, 596, 17);
  r('#926043', 24, 58, 592, 9);
  r(gold, 24, 58, 592, 2);
  // Walnut feature wall, backlit enamel sign and brass sconces.
  r(ink, 192, 6, 256, 64);
  for (let x = 196; x < 444; x += 6) {
    r('#7c4732', x, 8, 5, 58);
    r('#b26d43', x, 8, 3, 58);
    r('#df9c5d', x, 8, 1, 58);
  }
  r(ink, 225, 12, 190, 51);
  r(gold, 227, 14, 186, 47);
  r(deep, 229, 16, 182, 43);
  r(pine, 231, 18, 178, 39);
  r(deep, 232, 19, 176, 37);
  title('GARA BẠC HÀ', 320, 34, 20, light);
  title('M I N T   M O T O R S', 320, 49, 8, mint);
  for (const x of [244, 366]) r(gold, x, 48, 30, 1);
  for (const x of [210, 430]) {
    r(ink, x - 5, 21, 10, 33);
    r(gold, x - 3, 23, 6, 29);
    r(light, x - 2, 26, 4, 23);
  }
  r('#12232d33', 24, 72, 592, 6);
  r('#12232d19', 24, 78, 592, 5);
  // Structural side rails and inset wall lamps, outside the walkable area.
  for (const x of [6, 616]) {
    r('#416461', x, 10, 18, 450);
    r('#294b4c', x + 3, 13, 12, 442);
    r('#19343d', x + 5, 16, 8, 436);
    for (let y = 20; y < 455; y += 48) r('#54746b', x, y, 18, 2);
    for (const y of [40, 180, 332, 412]) {
      r(ink, x - 2, y, 22, 21);
      r('#b4784a', x + 1, y + 3, 16, 15);
      r(light, x + 4, y + 5, 10, 11);
      r('#fffcdf', x + 6, y + 6, 6, 9);
    }
  }
  // Tool chest, pegboard and an alloy wheel in the work bay.
  r(ink, 31, 46, 61, 56);
  r('#456064', 33, 48, 57, 29);
  for (let y = 51; y < 76; y += 4) for (let x = 35; x < 89; x += 4) r(ink, x, y, 1, 1);
  for (const x of [39, 47, 55]) {
    r('#d4ded4', x, 54, 2, 15);
    r('#d4ded4', x - 1, 54, 4, 3);
    r(gold, x - 1, 63, 4, 8);
  }
  oval(ink, 75, 62, 11);
  oval('#85959b', 75, 62, 8);
  oval(ink, 75, 62, 6);
  for (let i = -5; i <= 5; i++) {
    r('#dae3cf', 75 + i, 62 + i, 1, 1);
    r('#dae3cf', 75 - i, 62 + i, 1, 1);
  }
  oval(gold, 75, 62, 2);
  r('#c65c40', 33, 78, 57, 21);
  r(gold, 32, 77, 59, 2);
  for (const y of [81, 87, 93]) {
    r('#7c3934', 35, y, 53, 5);
    r('#e27a4a', 35, y, 53, 3);
    r(light, 53, y, 17, 1);
  }
  // Reception sits under the existing advisor and nameplate.
  r(ink, 542, 82, 65, 30);
  r('#bb7747', 544, 85, 61, 24);
  r('#f4b768', 544, 85, 61, 3);
  for (let x = 546; x < 605; x += 4) r('#865037', x, 91, 2, 18);
  r(ink, 540, 91, 69, 5);
  r(light, 541, 91, 67, 2);
  r(ink, 546, 78, 18, 12);
  r(jade, 548, 80, 14, 7);
  r(mint, 551, 82, 8, 1);
  plant(599, 91, 1);
  // Display islands and layered brushed-metal turntables, mirrored across the aisle.
  for (const { x, y } of SHOWROOM_PEDESTALS) {
    const rx = SHOWROOM_PEDESTAL_WIDTH / 2,
      ry = SHOWROOM_PEDESTAL_HEIGHT / 2;
    oval('#1f393632', x, y + 8, rx + 10, ry + 3);
    oval('#1f39364a', x, y + 7, rx + 6, ry + 2);
    oval(ink, x, y + 6, rx + 2, ry);
    oval(jade, x, y + 4, rx + 1, ry);
    oval(mint, x, y + 2, rx + 1, ry);
    oval(deep, x, y, rx + 1, ry);
    oval(gold, x, y - 4, rx, ry);
    oval(ink, x, y - 4, rx - 2, ry - 2);
    oval('#4b7575', x, y - 4, rx - 5, ry - 4);
    oval('#315357', x, y - 4, rx - 7, ry - 6);
    oval('#6faaa0', x, y - 3, rx - 13, ry - 9);
    oval('#233f48', x, y - 3, rx - 14, ry - 10);
    oval('#112831', x, y + 10, 42, 8);
    for (const side of [-1, 1]) {
      const dx = x + side * 86;
      oval('#14333f38', dx, y + 12, 11, 4);
      r(ink, dx - 8, y + 6, 16, 6);
      r('#b77b49', dx - 4, y - 12, 8, 19);
      r(gold, dx - 3, y - 11, 3, 17);
      r(ink, dx - 10, y - 19, 20, 16);
      r(jade, dx - 8, y - 17, 16, 12);
      r(deep, dx - 7, y - 16, 14, 10);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) r(light, dx - 6 + j * 3, y - 15 + i * 3, 3, 3);
    }
  }
  for (const x of [45, 595]) for (const y of [242, 445]) plant(x, y, 2);
  // Threshold and twin panes echo the front door. Keep the middle of the exit clear.
  for (const x of [22, 384]) {
    r(ink, x, 456, 234, 20);
    r('#8a573c', x, 458, 234, 10);
    r(gold, x, 458, 234, 2);
    for (let i = 3; i < 233; i += 6) r('#bd7c4c', x + i, 461, 3, 7);
  }
  r(ink, 256, 411, 128, 69);
  r(pine, 258, 413, 124, 42);
  for (let y = 415; y < 455; y += 3) r(deep, 260, y, 120, 1);
  for (const x of [260, 324]) {
    r('#478381', x, 457, 56, 20);
    r(mint, x, 457, 56, 2);
    r('#2d605f', x, 470, 56, 7);
    for (let i = 0; i < 17; i++) r('#ffffff47', x + 30 - i, 459 + i, 7, 1);
  }
  for (const x of [310, 327]) r(gold, x, 461, 3, 12);
  return canvas;
}

export const SHOWROOM_ADVISOR_TIPS: readonly string[] = [
  '🏎️ Siêu xe Ferrari F40 (335 px/s) và Lamborghini SVJ (340 px/s) dẫn đầu tốc độ trên đại lộ Biên Hòa!',
  '💡 Đến gần một bục rồi nhấn E hoặc bấm ◀ ▶ để đổi mẫu xe.',
  '🏍️ Muốn lướt phố cực bốc? Ducati Panigale V4 S (310 px/s) và Kawasaki Ninja H2 (330 px/s) luôn sẵn sàng!',
  '🏁 Mua xe xong, ra sân gara chọn xe từ Kho Xe để chạy thử và họp mặt Car-Meet cùng bạn bè nhé!',
  '👑 Rolls-Royce Phantom VIII & Siêu Xe Tinh Hà Hyperion là biểu tượng sưu tầm đẳng cấp nhất thị trấn!',
];

export interface ShowroomDisplayController {
  updatePedestal: (pedestalIndex: number, vehicleId: string) => void;
  triggerAdvisorTip: () => void;
  destroy: () => void;
}

/**
 * Creates dynamic interactive vehicle displays, signage, specular spotlights,
 * interactive kiosks, and receptionist NPC inside the showroom scene.
 */
export function populateShowroomElements(scene: Phaser.Scene): ShowroomDisplayController {
  // 1. Add background texture
  const room = scene.add.image(0, 0, SHOWROOM_TEXTURE_KEY).setOrigin(0, 0).setDepth(-10);
  addLetters(room, SHOWROOM_TEXTURE_KEY, 0.5);

  const exitContainer = scene.add.container(320, 432).setDepth(450);
  const exitGfx = scene.add.graphics();
  exitGfx.fillStyle(0x143c40).fillRoundedRect(-50, -11, 100, 22, 4);
  exitGfx.lineStyle(1, 0xf6c574).strokeRoundedRect(-50, -11, 100, 22, 4);
  exitContainer.add(exitGfx);
  exitContainer.add(
    scene.add
      .text(0, 0, 'RA SÂN GARA  ↓', {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '10px',
        resolution: 3,
        fontStyle: 'bold',
        color: '#fff2c4',
      })
      .setOrigin(0.5),
  );
  const pedestalSlots: Record<
    number,
    { vehicleImg: Phaser.GameObjects.Image; describe: (v: VehicleDef) => void }
  > = {};

  // 3. Vehicles on Display with Enhanced Depth, Labels and Interactive Spec Badges
  for (let i = 0; i < SHOWROOM_PEDESTALS.length; i++) {
    const pedestal = SHOWROOM_PEDESTALS[i]!;
    const display = VEHICLE_DISPLAYS[i] ?? { id: pedestal.vehicles[0]!, x: pedestal.x, y: pedestal.y };
    const currentVehicleId =
      useUi.getState().showroomPedestalOverrides[pedestal.index] ?? pedestal.vehicles[0] ?? display.id;
    const vehicle = vehicleById(currentVehicleId) ?? vehicleById(display.id);
    if (!vehicle) continue;

    // Vehicle Sprite scaled crisply at native integer ratio with pixel-perfect nearest filtering
    const texKey = ensureVehicleTexture(scene, vehicle.id, 2);
    const vehicleImg = scene.add.image(display.x, display.y - 6, texKey).setDepth(display.y);
    park(vehicleImg, vehicle.id);
    vehicleImg.texture?.setFilter?.(0);

    // Keep the complete name and price legible, including the longest festive model.
    const labelContainer = scene.add.container(display.x, display.y + 54).setDepth(display.y + 27);
    const labelGfx = scene.add.graphics();
    labelGfx.fillStyle(0x132937, 0.24).fillRoundedRect(-101, -19, 202, 46, 6);
    labelGfx.fillStyle(0x142f36).fillRoundedRect(-101, -22, 202, 46, 6);
    labelGfx.lineStyle(1, 0xe6b977).strokeRoundedRect(-99, -20, 198, 42, 5);
    labelContainer.add(labelGfx);
    const label = (y: number, size: number, color: string) =>
      scene.add
        .text(0, y, '', {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: size + 'px',
          fontStyle: 'bold',
          color,
          resolution: 3,
        })
        .setOrigin(0.5);
    const categoryText = label(-12, 8, '#99ebc6');
    const title = label(0, 10, '#fffdf2');
    const priceText = label(13, 9, '#ffdb8d');
    const describe = (v: VehicleDef) => {
      const index = pedestal.vehicles.indexOf(v.id);
      categoryText.setText?.(pedestal.category + '   ·   ' + (index + 1) + ' / ' + pedestal.vehicles.length);
      title.setText?.(v.name);
      title.setScale?.(Math.min(1, 146 / title.width));
      priceText.setText?.(
        v.price.toLocaleString('vi-VN') + ' Xu    ·    ×' + (v.speed / 150).toFixed(1) + ' tốc độ',
      );
    };
    describe(vehicle);
    labelContainer.add(categoryText);
    labelContainer.add(title);
    labelContainer.add(priceText);
    for (const direction of [-1, 1] as const) {
      const x = direction * 85;
      labelGfx.fillStyle(0x21544f).fillRoundedRect(x - 11, -15, 22, 32, 4);
      const arrow = scene.add
        .text(x, 0, direction === -1 ? '◀' : '▶', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          color: '#a4f4d2',
          resolution: 2,
          padding: { x: 6, y: 8 },
        })
        .setOrigin(0.5);
      if (typeof arrow.setInteractive === 'function') {
        arrow.setInteractive({ useHandCursor: true });
        onPrimaryPointerDown(arrow, () => useUi.getState().cycleShowroomPedestal(direction, pedestal.index));
      }
      labelContainer.add(arrow);
    }
    pedestalSlots[pedestal.index] = { vehicleImg, describe };
  }

  // 4. Dealership Sales Advisor NPC ("Tư vấn viên Minh Quân") at reception desk
  const triggerAdvisorTip = createShowroomAdvisor(scene, 575, 92);

  return {
    updatePedestal(pedestalIndex: number, vehicleId: string) {
      const slot = pedestalSlots[pedestalIndex];
      if (!slot) return;
      const v = vehicleById(vehicleId);
      if (!v) return;
      const texKey = ensureVehicleTexture(scene, vehicleId, 2);
      slot.vehicleImg.setTexture?.(texKey);
      const size = park(slot.vehicleImg, vehicleId);
      slot.vehicleImg.texture?.setFilter?.(0);
      slot.describe(v);
      if (scene.tweens?.add && !useUi.getState().reducedMotion) {
        scene.tweens.add({
          targets: slot.vehicleImg,
          scaleX: { from: size * 0.85, to: size },
          scaleY: { from: size * 0.85, to: size },
          alpha: { from: 0.6, to: 1.0 },
          duration: 200,
          ease: 'Back.easeOut',
        });
      }
    },
    triggerAdvisorTip,
    destroy() {},
  };
}

/**
 * Creates the showroom advisor NPC sprite and floating interactive dialogue badge.
 */
function createShowroomAdvisor(scene: Phaser.Scene, x: number, y: number): () => void {
  const npcKey = 'showroom:npc:advisor';
  if (!scene.textures.exists(npcKey)) {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 40;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const r = (color: string, rx: number, ry: number, rw: number, rh: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), Math.round(rh));
    };

    // Hair & Head
    r('#1f1917', 10, 4, 12, 10);
    r('#2c221e', 11, 3, 10, 4);
    r('#eec9a3', 11, 7, 10, 9); // Skin face
    r('#1f1917', 13, 10, 2, 2); // Eyes
    r('#1f1917', 17, 10, 2, 2);
    r('#d49774', 14, 13, 4, 1); // Smile

    // Professional Navy Vest & White Collared Shirt
    r('#ffffff', 9, 16, 14, 12); // White shirt
    r('#1a293b', 9, 16, 4, 12); // Navy vest left
    r('#1a293b', 19, 16, 4, 12); // Navy vest right
    r('#c0392b', 15, 17, 2, 8); // Red tie
    r('#ffd700', 11, 20, 2, 3); // Gold dealership badge!

    // Navy trousers
    r('#141d28', 10, 28, 12, 10);
    r('#0d131a', 11, 28, 4, 10);
    r('#0d131a', 17, 28, 4, 10);
    // Shoes
    r('#000000', 10, 37, 5, 3);
    r('#000000', 17, 37, 5, 3);

    scene.textures.addCanvas(npcKey, c);
  }

  const advisor = scene.add.image(x, y, npcKey).setDepth(y + 20);
  if (typeof advisor.setInteractive === 'function') {
    advisor.setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(advisor, () => {
      play('pop');
      useUi.getState().openNpcDialogue('minh_quan_showroom', { openShop: true });
    });
  }

  let tipIdx = 0;
  const triggerAdvisorTip = () => {
    const tip = SHOWROOM_ADVISOR_TIPS[tipIdx % SHOWROOM_ADVISOR_TIPS.length]!;
    tipIdx += 1;
    useUi.getState().toast({
      kind: 'info',
      title: '🧑‍💼 Tư vấn viên Minh Quân',
      body: tip,
    });
    if (scene.tweens?.add && !useUi.getState().reducedMotion) {
      scene.tweens.add({
        targets: advisor,
        y: y - 4,
        duration: 140,
        yoyo: true,
        ease: 'Quad.easeOut',
      });
    }
  };

  // Keep the advisor's name clear of the flags around the north-east turntable.
  const tag = scene.add.container(x, y - 39).setDepth(y + 48);
  const tagGfx = scene.add.graphics();
  tagGfx.fillStyle(0x132328, 0.92).fillRoundedRect(-33, -12, 66, 24, 5);
  tagGfx.lineStyle(1, 0x4eedca, 0.8).strokeRoundedRect(-33, -12, 66, 24, 5);
  tag.add(tagGfx);
  tag.add(
    scene.add
      .text(0, -5, 'Tư vấn viên', {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '7.5px',
        color: '#6ee7b7',
        fontStyle: 'bold',
        resolution: 2,
      })
      .setOrigin(0.5),
  );
  tag.add(
    scene.add
      .text(0, 5, 'Minh Quân', {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '8.5px',
        color: '#ecfdf5',
        fontStyle: 'bold',
        resolution: 2,
      })
      .setOrigin(0.5),
  );
  if (typeof tag.setSize === 'function' && typeof tag.setInteractive === 'function') {
    tag.setSize(66, 24);
    tag.setInteractive({ useHandCursor: true });
    if (typeof tag.on === 'function') {
      tag.on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
        if (isRightClickPointer(pointer)) return;
        triggerAdvisorTip();
      });
    }
  }

  // Gentle breath tween on advisor
  scene.tweens.add({
    targets: advisor,
    y: y - 1,
    duration: 1800,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return triggerAdvisorTip;
}
