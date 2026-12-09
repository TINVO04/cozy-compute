import type Phaser from 'phaser';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { onPrimaryPointerDown } from './farm-pointer';

/** Original code-authored pixel scenery. Fixed seed, integer pixels, nearest filtering. */
export function buildMartialHall(scene: Phaser.Scene) {
  scene.cameras?.main?.setBackgroundColor?.('#1c302f');
  const key = 'martial:hall:v2';
  if (!scene.textures.exists(key)) {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 720;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const box = (color: string, x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    const ellipse = (color: string, x: number, y: number, rx: number, ry: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const lanternHalo = (x: number, y: number, rOuter: number, coreAlpha = 0.28) => {
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rOuter);
      grad.addColorStop(0, `rgba(255, 224, 140, ${coreAlpha})`);
      grad.addColorStop(0.42, `rgba(245, 178, 86, ${(coreAlpha * 0.52).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(217, 130, 56, ${(coreAlpha * 0.2).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(217, 130, 56, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(
        Math.round(x - rOuter),
        Math.round(y - rOuter),
        Math.round(rOuter * 2),
        Math.round(rOuter * 2),
      );
      // Subtle warm concentric architectural halo rings
      ctx.save();
      ctx.strokeStyle = `rgba(255, 214, 128, ${(coreAlpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, rOuter * 0.42, rOuter * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(245, 184, 96, ${(coreAlpha * 0.26).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rOuter * 0.72, rOuter * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };
    const drawTatamiCushion = (cx: number, cy: number, w: number, h: number, trim: string) => {
      const x = Math.round(cx - w / 2);
      const y = Math.round(cy - h / 2);
      box('rgba(24, 22, 20, 0.36)', x + 2, y + 3, w, h);
      box(trim, x, y, w, h);
      box('#c7b98c', x + 3, y + 3, w - 6, h - 6);
      box('#ded1a6', x + 4, y + 4, w - 8, 2);
      for (let ry = y + 6; ry < y + h - 4; ry += 3) {
        box('#b0a174', x + 4, ry, w - 8, 1);
      }
      // Corner golden brocade stitch accents
      box('#e5c378', x + 1, y + 1, 2, 2);
      box('#e5c378', x + w - 3, y + 1, 2, 2);
      box('#e5c378', x + 1, y + h - 3, 2, 2);
      box('#e5c378', x + w - 3, y + h - 3, 2, 2);
    };

    box('#1c302f', 0, 0, 960, 720);
    box('#253e3c', 16, 12, 928, 696);
    for (let y = 112; y < 690; y += 24)
      for (let x = 40; x < 920; x += 32) {
        const v = (x * 13 + y * 17) % 7;
        box(v < 3 ? '#8d9280' : '#959986', x + 1, y + 1, 30, 22);
        box('#a8ad98', x + 2, y + 2, 28, 1);
        box('#737e72', x + 3, y + 21, 27, 1);
        if (v === 0) {
          box('#687f60', x + 2, y + 19, 5, 2);
          box('#b3b39c', x + 19, y + 8, 4, 1);
        }
      }
    // Side verandas with alternating wood grain; main fighting floor stays quiet.
    for (const x of [52, 716]) {
      box('#3a3531', x - 6, 139, 194, 454);
      box('#997a52', x - 4, 141, 190, 450);
      for (let y = 144; y < 590; y += 14) {
        box('#695449', x, y, 182, 12);
        box('#957659', x + 2, y, 178, 2);
        for (let n = 0; n < 4; n++) box('#58483f', x + 10 + n * 43 + (y % 7), y + 7, 26, 1);
      }
      // Subtle brass veranda corner brackets
      for (const [bx, by] of [
        [x - 3, 142],
        [x + 178, 142],
        [x - 3, 581],
        [x + 178, 581],
      ]) {
        box('#cfa45c', bx!, by!, 7, 7);
        box('#7d5d33', bx! + 2, by! + 2, 3, 3);
      }
    }

    // Woven tatami spectator cushions along both verandas (flat walkable mats, zero collider change)
    for (const cy of [224, 284, 344]) {
      drawTatamiCushion(74, cy, 30, 24, cy === 284 ? '#843139' : '#2f505a');
      drawTatamiCushion(874, cy, 30, 24, cy === 284 ? '#843139' : '#2f505a');
    }
    // Cozy woven tatami tea mats flanking lower tea tables (aligned under disciples & tea area)
    drawTatamiCushion(152, 550, 96, 36, '#345952');
    drawTatamiCushion(824, 550, 96, 36, '#345952');

    // Central Yin-Yang Fighting Arena with Engraved Bronze Bagua / Compass Rim & Stone Sheen
    ellipse('#4a544e', 480, 372, 215, 206);
    ellipse('#d5c5a1', 480, 357, 210, 200);
    ellipse('#7a6548', 480, 355, 203, 193);
    ellipse('#635443', 480, 355, 199, 189);
    ellipse('#bcb39a', 480, 355, 195, 185);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(480, 355, 191, 181, 0, 0, Math.PI * 2);
    ctx.clip();
    for (let y = 176; y < 540; y += 30)
      for (let x = 284; x < 684; x += 48) {
        box('#a59f8b', x, y, 47, 1);
        box('#cec5ab', x + 1, y + 1, 46, 1);
        box('#a59f8b', x, y, 1, 29);
      }
    // Subtle sunlit diagonal stone sheen bands across polished fighting court
    const sheen = ctx.createLinearGradient(310, 190, 650, 520);
    sheen.addColorStop(0, 'rgba(255, 248, 224, 0.16)');
    sheen.addColorStop(0.35, 'rgba(255, 248, 224, 0.03)');
    sheen.addColorStop(0.55, 'rgba(255, 244, 214, 0.12)');
    sheen.addColorStop(1, 'rgba(42, 52, 50, 0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(284, 170, 396, 372);
    ctx.restore();

    // Engraved bronze-gold Bagua rim ring & compass markings around (480, 355, r=196)
    ctx.save();
    ctx.strokeStyle = '#d7b46a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(480, 355, 201, 191, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 200, 128, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(480, 355, 194, 184, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      const rx = 480 + Math.cos(a) * 201;
      const ry = 355 + Math.sin(a) * 191;
      if (i % 4 === 0) {
        // 8 Bagua octant engraved bronze plates with trigram bars
        const oct = i / 4;
        box('#3d3228', rx - 7, ry - 6, 14, 12);
        box('#7f643e', rx - 6, ry - 5, 12, 10);
        // 3 miniature trigram lines encoded from octant index (0..7)
        for (let lineIdx = 0; lineIdx < 3; lineIdx++) {
          const ly = ry - 3 + lineIdx * 3;
          const solid = ((oct >> lineIdx) & 1) === 0;
          if (solid) {
            box('#f1d187', rx - 4, ly, 8, 1);
          } else {
            box('#f1d187', rx - 4, ly, 3, 1);
            box('#f1d187', rx + 1, ly, 3, 1);
          }
        }
        // Extra golden compass stud on N/E/S/W cardinals
        if (oct % 2 === 0) {
          const cx = 480 + Math.cos(a) * 209;
          const cy = 355 + Math.sin(a) * 199;
          box('#614b2b', cx - 3, cy - 3, 6, 6);
          box('#f4d282', cx - 2, cy - 2, 4, 4);
        }
      } else {
        box(i % 2 === 0 ? '#c4a05c' : '#897454', rx - 2, ry - 2, 4, 4);
      }
    }

    // Central Yin-Yang Medallion with antique-gold inlaid border
    ellipse('#8d7244', 480, 355, 57, 57);
    ellipse('#e5c377', 480, 355, 55.5, 55.5);
    ellipse('#5c6560', 480, 355, 54, 54);
    ctx.fillStyle = '#e6dabb';
    ctx.beginPath();
    ctx.arc(480, 355, 54, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ellipse('#5c6560', 480, 328, 27, 27);
    ellipse('#e6dabb', 480, 382, 27, 27);
    ellipse('#e6dabb', 480, 328, 8, 8);
    ellipse('#5c6560', 480, 382, 8, 8);

    // Northern ancestral hall: stepped roof tiles, golden ridge ornaments, carved beams and lattice screens.
    box('#302c35', 36, 18, 888, 106);
    box('#523b37', 48, 36, 864, 78);
    for (let x = 68; x < 912; x += 72) {
      box('#322e32', x, 45, 52, 51);
      for (let n = 0; n < 5; n++) box('#967354', x + 4 + n * 10, 47, 2, 46);
      for (let y = 51; y < 95; y += 10) box('#967354', x + 2, y, 48, 2);
    }
    for (let row = 0; row < 4; row++) {
      const y = 18 + row * 7;
      box('#344f50', 28 - row * 6, y, 904 + row * 12, 8);
      for (let x = 30 - row * 6; x < 930 + row * 6; x += 14) {
        box('#54716a', x, y, 12, 2);
        box('#203d43', x + 11, y + 2, 2, 5);
      }
    }
    // Carved golden roof ridge ornaments & upturned corner scroll finials
    box('#a47a38', 26, 14, 908, 4);
    box('#ecc572', 30, 14, 900, 2);
    for (const [fx, dir] of [
      [26, -1],
      [934, 1],
    ] as const) {
      box('#a47a38', fx + (dir < 0 ? -12 : 0), 10, 12, 7);
      box('#f4d282', fx + (dir < 0 ? -10 : 2), 9, 8, 4);
      box('#ffeab5', fx + (dir < 0 ? -12 : 8), 6, 4, 4);
    }
    // Central carved golden imperial crest crowning the ĐẠI HỘI VÕ THUẬT plaque
    box('#9d7434', 324, 10, 312, 8);
    box('#e9c26e', 330, 11, 300, 4);
    for (const dx of [-136, -92, -48, 0, 48, 92, 136]) {
      box('#b5893e', 480 + dx - 8, 7, 16, 6);
      box('#f7d98c', 480 + dx - 6, 7, 12, 3);
    }
    box('#ffeab5', 474, 4, 12, 5);
    box('#d6af70', 36, 44, 888, 3);

    // Ornate ĐẠI HỘI VÕ THUẬT plaque frame with carved golden corner filigree
    box('#382328', 312, 45, 336, 53);
    box('#ab8256', 316, 48, 328, 47);
    box('#e8c373', 318, 49, 324, 2);
    box('#e8c373', 318, 92, 324, 2);
    box('#48252d', 321, 52, 318, 39);
    box('#7c3a42', 324, 55, 312, 1);
    box('#7c3a42', 324, 88, 312, 1);
    for (const [cx, cy] of [
      [315, 47],
      [633, 47],
      [315, 83],
      [633, 83],
    ]) {
      box('#f3cf7f', cx!, cy!, 12, 3);
      box('#f3cf7f', cx! + (cx! < 480 ? 0 : 9), cy!, 3, 12);
      box('#fff0be', cx! + (cx! < 480 ? 2 : 7), cy! + 2, 3, 3);
    }

    // 4 Red Lacquer Pillars + Crimson-Gold Vertical Silk Calligraphy Banners (KIẾM ĐẠO / VÕ ĐỨC)
    const pillarBanners: readonly { x: number; top: string; bot: string }[] = [
      { x: 56, top: 'KIẾM', bot: 'ĐẠO' },
      { x: 242, top: 'KIẾM', bot: 'ĐẠO' },
      { x: 706, top: 'VÕ', bot: 'ĐỨC' },
      { x: 892, top: 'VÕ', bot: 'ĐỨC' },
    ];
    for (const { x, top, bot } of pillarBanners) {
      box('#342c32', x - 8, 46, 18, 96);
      box('#814b41', x - 5, 48, 12, 82);
      box('#af7055', x - 3, 48, 3, 80);
      box('#a8a58d', x - 12, 129, 26, 9);
      box('#d0c4a5', x - 12, 129, 26, 2);

      // Crimson-gold vertical silk banner hung cleanly along pillar front
      box('#3d151b', x - 13, 54, 26, 68);
      box('#d8af5f', x - 12, 55, 24, 66);
      box('#8b1e28', x - 11, 56, 22, 64);
      box('#a82934', x - 9, 57, 6, 62); // silk vertical sheen
      // Golden scroll roller bars & silk tassel
      box('#a37832', x - 15, 53, 30, 3);
      box('#f6d78a', x - 14, 53, 28, 1);
      box('#a37832', x - 15, 120, 30, 3);
      box('#f6d78a', x - 14, 120, 28, 1);
      box('#e5be6a', x - 1, 123, 2, 7);
      box('#c2353f', x - 3, 129, 6, 4);
      // Gold calligraphy couplet text
      ctx.save();
      ctx.font = 'bold 7.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3f0e13';
      ctx.fillText(top, x, 75);
      ctx.fillText(bot, x, 102);
      ctx.fillStyle = '#fce39c';
      ctx.fillText(top, x, 74);
      ctx.fillText(bot, x, 101);
      // Tiny golden divider diamond between the two words
      box('#f3cd7a', x - 2, 87, 4, 2);
      ctx.restore();
    }

    // Weapon stands, rolled scrolls and cozy celadon tea tables on the verandas.
    for (const x of [96, 790]) {
      box('#352f33', x - 4, 449, 102, 7);
      box('#865c45', x, 407, 6, 45);
      box('#865c45', x + 84, 407, 6, 45);
      box('#b49063', x, 416, 90, 6);
      for (let i = 0; i < 5; i++) {
        box('#dce7d9', x + 13 + i * 14, 388 + (i % 2) * 4, 3, 39);
        box('#e2b66b', x + 8 + i * 14, 422, 12, 3);
        box('#423f45', x + 13 + i * 14, 426, 3, 11);
      }
    }
    for (const x of [102, 774]) {
      box('#443535', x, 511, 100, 8);
      box('#906745', x + 2, 500, 96, 12);
      box('#bb945e', x + 2, 500, 96, 2);
      // Lacquered tea tray, celadon teapot, teacups & rolled martial scroll
      box('#4d2c28', x + 8, 493, 44, 11);
      box('#7c463d', x + 9, 494, 42, 9);
      // Jade celadon teapot
      ellipse('#3c7a6c', x + 20, 495, 7, 5);
      ellipse('#72b8a4', x + 19, 493, 5, 3);
      box('#d6f2e5', x + 18, 490, 3, 2);
      // 3 miniature porcelain teacups
      for (let i = 0; i < 3; i++) {
        box('#d9e3d7', x + 31 + i * 6, 495, 4, 4);
        box('#7aa378', x + 32 + i * 6, 496, 2, 1);
      }
      // Rolled calligraphy martial scrolls on right half of table
      for (let i = 0; i < 2; i++) {
        box('#cab487', x + 58 + i * 17, 490, 14, 10);
        box('#e9d7ad', x + 59 + i * 17, 491, 12, 2);
        box('#9e363c', x + 63 + i * 17, 490, 3, 10);
      }
      box('#473a35', x + 6, 519, 7, 15);
      box('#473a35', x + 88, 519, 7, 15);
    }

    // Multi-tone lush bamboo groves in the 4 stone planters
    for (const x of [76, 244, 704, 872]) {
      // Ground shadow & beveled carved stone planter box
      box('rgba(20, 30, 28, 0.35)', x - 24, 628, 50, 11);
      box('#47584d', x - 21, 601, 42, 30);
      box('#324234', x - 18, 603, 36, 12); // dark rich mossy soil
      box('#7d8574', x - 22, 622, 44, 12);
      box('#b1b398', x - 23, 620, 46, 4);
      box('#d1cfb5', x - 22, 620, 44, 1);
      // 5 staggered multi-tone bamboo stalks with nodal rings
      const stalks: [number, number, string, string][] = [
        [-14, 548, '#4e7450', '#7ca168'],
        [-7, 536, '#658f5e', '#9dc07e'],
        [0, 542, '#578056', '#88ae6e'],
        [7, 534, '#709a64', '#add08b'],
        [13, 550, '#4a6e4e', '#749862'],
      ];
      for (const [dx, topY, bodyCol, hiCol] of stalks) {
        const bx = x + dx;
        box(bodyCol, bx, topY, 4, 616 - topY);
        box(hiCol, bx + 1, topY, 1, 614 - topY);
        for (let ny = topY + 10; ny < 612; ny += 13) {
          box('#2f4b3a', bx - 1, ny, 6, 2);
          box('#c6dc9d', bx, ny - 1, 3, 1);
        }
      }
      // Lush multi-tone layered bamboo leaf canopies fanning organically
      const leaves: [number, number, number, number, string][] = [
        [-22, 544, 15, 5, '#2f5742'],
        [18, 540, 16, 5, '#2f5742'],
        [-16, 560, 14, 5, '#3b6a4e'],
        [16, 558, 15, 5, '#3b6a4e'],
        [-20, 578, 13, 4, '#477a58'],
        [19, 575, 13, 4, '#477a58'],
        [-12, 534, 14, 4, '#598d62'],
        [12, 530, 14, 4, '#598d62'],
        [0, 548, 16, 5, '#689d68'],
        [-8, 566, 13, 4, '#79ac6f'],
        [9, 564, 12, 4, '#79ac6f'],
        [-4, 538, 10, 3, '#a4c884'],
        [8, 546, 9, 3, '#b5d694'],
      ];
      for (const [lx, ly, rx, ry, col] of leaves) {
        ellipse(col, x + lx, ly, rx, ry);
      }
    }

    // Southern stone lanterns framing the courtyard route
    for (const x of [342, 618]) {
      box('#647875', x - 13, 607, 26, 14);
      box('#b3b7a0', x - 7, 574, 14, 36);
      box('#5f6a65', x - 13, 561, 26, 19);
      box('#f4cf7e', x - 8, 565, 16, 12);
      box('#fff6d1', x - 5, 568, 10, 6);
      box('#81918a', x - 18, 556, 36, 6);
      box('#b6bba4', x - 12, 552, 24, 4);
    }

    // Twin ornate bronze incense braziers with glowing embers flanking the south entrance steps
    for (const bx of [382, 578]) {
      // Stepped stone plinth & drop shadow
      ellipse('rgba(16, 26, 25, 0.45)', bx, 675, 19, 7);
      box('#5d6b66', bx - 14, 667, 28, 9);
      box('#9ba391', bx - 13, 667, 26, 2);
      // Bronze tripod legs & belly cauldron
      box('#2f3934', bx - 10, 662, 4, 7);
      box('#2f3934', bx + 6, 662, 4, 7);
      box('#2f3934', bx - 2, 663, 4, 7);
      ellipse('#3c4a42', bx, 656, 13, 9);
      ellipse('#5b6f62', bx - 2, 654, 10, 6);
      // Carved golden handles & rim band
      box('#c99d52', bx - 16, 648, 4, 8);
      box('#c99d52', bx + 12, 648, 4, 8);
      box('#e5be6d', bx - 13, 648, 26, 3);
      // Glowing charcoal ember bed
      ellipse('#4d1c12', bx, 648, 10, 4);
      ellipse('#e86a27', bx, 648, 7, 3);
      ellipse('#ffd86b', bx, 647, 4, 2);
      // Subtle rising pearl-grey incense smoke curls
      ellipse('rgba(232, 242, 236, 0.22)', bx - 2, 636, 5, 4);
      ellipse('rgba(232, 242, 236, 0.16)', bx + 3, 626, 6, 4);
      ellipse('rgba(232, 242, 236, 0.1)', bx - 1, 616, 5, 3);
      lanternHalo(bx, 650, 36, 0.22);
    }

    // Warm multi-ring amber lantern glow halos beneath the 4 hanging lanterns & 2 stone lanterns!
    for (const lx of [94, 216, 744, 866]) {
      lanternHalo(lx, 160, 56, 0.28);
    }
    for (const lx of [342, 618]) {
      lanternHalo(lx, 571, 64, 0.3);
    }

    for (let i = 0; i < 4; i++) {
      box('#58635f', 418 - i * 6, 649 + i * 8, 124 + i * 12, 8);
      box('#c6c0a5', 418 - i * 6, 649 + i * 8, 124 + i * 12, 2);
    }
    scene.textures.addCanvas(key, c);
  }
  scene.add.image(0, 0, key).setOrigin(0).setDepth(-10);
  const label = (x: number, y: number, text: string, size = 12) =>
    scene.add
      .text(x, y, text, {
        fontFamily: 'Inter, sans-serif',
        fontSize: size + 'px',
        color: '#ffebbd',
        stroke: '#293b3b',
        strokeThickness: 3,
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(600);
  label(480, 73, 'ĐẠI HỘI VÕ THUẬT', 22);
  label(480, 116, 'Võ đường Bửu Long · Kiếm đạo giao duyên', 11);
  label(168, 204, 'Võ sư Thanh Sơn', 12);
  label(168, 220, 'E · Học tám thức kiếm', 10);
  label(784, 262, 'Mộc nhân luyện kiếm', 12);
  label(784, 278, '1–8 · Thử chiêu', 10);
  label(480, 678, '↓ Về thị trấn', 12);
  for (const x of [94, 216, 744, 866]) {
    const lantern = scene.add.container(x, 154).setDepth(150);
    const g = scene.add.graphics();
    g.fillStyle(0xf5c578, 0.07).fillCircle(0, 6, 27);
    g.lineStyle(1, 0xdac190).lineBetween(0, -25, 0, -12);
    g.fillStyle(0x9e454b).fillRoundedRect(-9, -11, 18, 23, 5);
    g.fillStyle(0xe38a65).fillRect(-5, -9, 3, 18);
    g.fillStyle(0xf0c17f).fillRect(-8, -12, 16, 3).fillRect(-8, 10, 16, 3);
    g.lineStyle(2, 0xd4a061).lineBetween(0, 13, 0, 24);
    lantern.add(g);
    if (!useUi.getState().reducedMotion)
      scene.tweens.add({ targets: lantern, angle: 4, duration: 1800 + x, yoyo: true, repeat: -1 });
  }
  npc(scene, 168, 300, 'master', 'vo_su_thanh_son');
  npc(scene, 118, 558, 'disciple', 'martial_disciple_left');
  npc(scene, 828, 558, 'disciple', 'martial_disciple_right');
  const dummy = scene.add.graphics().setDepth(360);
  dummy.fillStyle(0x263333, 0.25).fillEllipse(784, 362, 48, 10);
  dummy.fillStyle(0x574333).fillRect(775, 315, 18, 44);
  dummy.fillStyle(0xb28a56).fillRect(778, 310, 12, 48).fillRect(755, 326, 58, 7);
  dummy.fillStyle(0xddbd83).fillRect(781, 313, 3, 43);
  dummy.fillStyle(0x9b5949).fillRect(775, 331, 18, 11);
  dummy.lineStyle(1, 0xdfac78).strokeCircle(784, 336, 5);
  dummy.fillStyle(0xae946b).fillRect(778, 297, 13, 15);
}

function npc(scene: Phaser.Scene, x: number, y: number, kind: 'master' | 'disciple', npcId: string) {
  const key = 'martial:npc:' + kind;
  if (!scene.textures.exists(key)) {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 64;
    const p = c.getContext('2d')!;
    const b = (color: string, x: number, y: number, w: number, h: number) => {
      p.fillStyle = color;
      p.fillRect(x, y, w, h);
    };
    b('#243a3d', 13, 55, 10, 6);
    b('#243a3d', 27, 55, 10, 6);
    b('#28494f', 12, 30, 25, 27);
    b('#46817e', 15, 30, 19, 24);
    b('#72a89b', 15, 30, 4, 24);
    b('#b6cbb1', 21, 29, 4, 23);
    b('#243a3d', 6, 32, 8, 18);
    b('#578e84', 8, 32, 7, 14);
    b('#243a3d', 36, 31, 7, 19);
    b('#69a297', 34, 31, 7, 14);
    b('#e4b68a', 8, 45, 6, 5);
    b('#e4b68a', 35, 44, 6, 5);
    b('#cfb37b', 13, 44, 23, 4);
    b('#79633e', 24, 46, 4, 8);
    b('#4c4946', 15, 12, 19, 19);
    b('#e7bc90', 17, 14, 15, 14);
    b('#f3d4a7', 18, 14, 6, 8);
    b('#384349', 18, 20, 3, 2);
    b('#384349', 28, 20, 3, 2);
    const hair = kind === 'master' ? '#dce7d2' : '#343a43';
    b(hair, 15, 9, 19, 7);
    b(hair, 20, 4, 10, 6);
    b('#a4b8a7', 22, 4, 3, 4);
    b('#dfb670', 16, 8, 21, 2);
    if (kind === 'master') {
      b('#f2edd5', 20, 25, 11, 5);
      b('#d9e0cb', 22, 30, 7, 5);
      b('#becfc0', 24, 35, 3, 6);
      b(hair, 15, 15, 3, 8);
      b(hair, 32, 15, 3, 8);
    }
    b('#59595b', 39, 16, 3, 43);
    b('#e0c18c', 35, 35, 10, 3);
    b('#d4e4dc', 40, 17, 2, 17);
    b('#8db8b8', 40, 16, 1, 16);
    scene.textures.addCanvas(key, c);
  }
  scene.add.ellipse(x, y, 36, 9, 0x233536, 0.3).setDepth(y - 1);
  const sprite = scene.add
    .image(x, y, key)
    .setOrigin(0.5, 1)
    .setDepth(y)
    .setName('martial-npc-' + kind)
    .setInteractive({ useHandCursor: true });
  onPrimaryPointerDown(sprite, () => {
    play('pop');
    useUi.getState().openNpcDialogue(npcId);
  });
  if (!useUi.getState().reducedMotion)
    scene.tweens.add({ targets: sprite, scaleY: 1.018, duration: 1700, yoyo: true, repeat: -1 });
}
