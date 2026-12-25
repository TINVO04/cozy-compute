import type Phaser from 'phaser';
import { SIGN_FONT, withSignFont } from './lettering';

/** The farm's signs come as pictures with 5-dot letters that lose their accents; these go over them. */
interface FarmSign {
  text: string;
  /** Face of the board inside the picture: left, top, width, height. */
  at: readonly [number, number, number, number];
  board: string;
  ink: string;
}
export const FARM_SIGNS: Readonly<Record<string, FarmSign>> = {
  'farm:homestead_house': { text: 'NHÀ VƯỜN', at: [98, 118, 76, 20], board: '#f0e2c2', ink: '#473328' },
  'farm:shop_bac_sau:over': { text: 'TIỆM BÁC SÁU', at: [72, 94, 106, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:silo_warehouse': { text: 'KHO SILO', at: [118, 138, 72, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:artisan_mill': { text: 'XƯỞNG CHẾ BIẾN', at: [138, 156, 122, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:greenhouse:over': {
    text: 'VƯỜN ƯƠM BỐN MÙA',
    at: [152, 140, 144, 20],
    board: '#fcf5e1',
    ink: '#3b4f3a',
  },
  'farm:gate_arch:over': { text: 'NÔNG TRẠI', at: [4, 34, 80, 20], board: '#b83830', ink: '#fff7cc' },
  'farm:order_board': { text: 'ĐƠN HÀNG', at: [8, 4, 72, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:poultry_coop': { text: 'GIA CẦM', at: [28, 42, 64, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:goat_pen': { text: 'DÊ & CỪU', at: [24, 42, 66, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:pig_pen': { text: 'HEO VƯỜN', at: [26, 42, 70, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:cattle_pasture': { text: 'BÒ SỮA', at: [42, 50, 52, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:valley_gate_arch:over': {
    text: 'THUNG LŨNG HOA',
    at: [18, 36, 122, 20],
    board: '#fcf5e1',
    ink: '#473328',
  },
  'farm:valley_return_arch:over': {
    text: 'VỀ NÔNG TRẠI',
    at: [20, 36, 106, 20],
    board: '#fcf5e1',
    ink: '#473328',
  },
  'farm:wharf_arch:over': { text: 'CHỢ NỔI', at: [26, 36, 66, 20], board: '#b83830', ink: '#fff7cc' },
  'farm:tractor_depot:over': {
    text: 'NHÀ XE MÁY CÀY',
    at: [68, 92, 122, 20],
    board: '#fcf5e1',
    ink: '#473328',
  },
  'farm:helper_lodge:over': {
    text: 'NHÀ NHÂN CÔNG',
    at: [70, 94, 118, 20],
    board: '#fcf5e1',
    ink: '#473328',
  },
  'farm:scarecrow_hub': { text: 'TRẠM BÙ NHÌN', at: [44, 136, 106, 20], board: '#fcf5e1', ink: '#473328' },
  'farm:flower_pavilion:over': {
    text: 'ĐÌNH VỌNG HOA',
    at: [88, 70, 114, 20],
    board: '#fcf5e1',
    ink: '#473328',
  },
};
const FINE = 5;

/** Lays readable words over every farm sign on stage; they fade together with the roof they hang on. */
export function letterFarmSigns(scene: Phaser.Scene): void {
  const pairs: [Phaser.GameObjects.Image, Phaser.GameObjects.Image][] = [];
  for (const child of [...scene.children.list]) {
    const image = child as Phaser.GameObjects.Image;
    const sign = image.type === 'Image' ? FARM_SIGNS[image.texture.key] : undefined;
    if (!sign) continue;
    const [x, y, w, h] = sign.at;
    const key = `${image.texture.key}:words`;
    if (!scene.textures.exists(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = w * FINE;
      canvas.height = h * FINE;
      const ctx = canvas.getContext('2d')!;
      const paint = () => {
        ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
        ctx.fillStyle = sign.board;
        // The brass corners and the lit edge of the board stay visible.
        ctx.fillRect(2, 2, w - 4, h - 4);
        ctx.font = `800 13px ${SIGN_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = sign.ink;
        ctx.fillText(sign.text, w / 2, h - 4, w - 6);
      };
      withSignFont(paint, () => {
        if (scene.textures.exists(key)) (scene.textures.get(key) as Phaser.Textures.CanvasTexture).refresh();
      });
      scene.textures.addCanvas(key, canvas)?.setFilter(0);
    }
    const words = scene.add
      .image(
        image.x + (x - image.originX * image.width) * image.scaleX,
        image.y + (y - image.originY * image.height) * image.scaleY,
        key,
      )
      .setName(key)
      .setOrigin(0)
      .setScale(image.scaleX / FINE, image.scaleY / FINE)
      .setDepth(image.depth + 0.004)
      .setAlpha(image.alpha);
    pairs.push([image, words]);
  }
  if (!pairs.length) return;
  const follow = () => {
    for (const [image, words] of pairs) words.setAlpha(image.alpha).setVisible(image.visible);
  };
  scene.events.on('postupdate', follow);
  scene.events.once('shutdown', () => scene.events.off('postupdate', follow));
}
