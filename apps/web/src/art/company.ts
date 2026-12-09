import { COMPANY_COLS, COMPANY_ROWS, TILE } from '@cozy/game-data';
import { shade } from './pixel';
import { paintOfficeInterior } from './interior';

export const COMP_W = COMPANY_COLS * TILE; // 512
export const COMP_H = COMPANY_ROWS * TILE; // 352

export interface SleepingEmployee {
  id: string;
  name: string;
  role: string;
  x: number; // in pixels
  y: number;
  dialogue: string;
  avatarStyle: {
    hairColor: string;
    shirtColor: string;
    pose: 'slumped' | 'lean_back' | 'head_down' | 'pillow_books';
  };
}

export const SLEEPING_EMPLOYEES: SleepingEmployee[] = [
  {
    id: 'hai',
    name: 'Mr. Hải',
    role: 'Tech Lead / Mentor',
    x: 4 * TILE,
    y: 6.2 * TILE,
    dialogue: 'Các bạn nhớ viết test case kỹ nhé... bug production là sếp gõ đầu... khò khò... zzz...',
    avatarStyle: {
      hairColor: '#2b231d',
      shirtColor: '#1e3a8a',
      pose: 'slumped',
    },
  },
  {
    id: 'tuan',
    name: 'Hoàng Tuấn',
    role: 'Frontend Dev',
    x: 6 * TILE,
    y: 6.2 * TILE,
    dialogue: 'Responsive trên mobile sao lại lệch 1px thế này... CSS flexbox ơi là flexbox... zzz...',
    avatarStyle: {
      hairColor: '#7c2d12',
      shirtColor: '#ec4899',
      pose: 'lean_back',
    },
  },
  {
    id: 'nguyetque',
    name: 'Nguyệt Quế',
    role: 'Backend Dev',
    x: 10 * TILE,
    y: 6.2 * TILE,
    dialogue: 'Viết xong 50 endpoint API rồi... mai mới deploy lên AWS... buồn ngủ quá... zzz...',
    avatarStyle: {
      hairColor: '#1e293b',
      shirtColor: '#10b981',
      pose: 'head_down',
    },
  },
  {
    id: 'lanh',
    name: 'Phượng Lành',
    role: 'Intern Tester / QC',
    x: 12 * TILE,
    y: 6.2 * TILE,
    dialogue: 'Tìm ra 99 bugs rồi... dev cứ bảo "nó chạy tốt trên máy của anh"... zzz...',
    avatarStyle: {
      hairColor: '#b45309',
      shirtColor: '#f59e0b',
      pose: 'pillow_books',
    },
  },
];

const LINE = '#191d2b';

/** Cached room background, using the same desk geometry as server collisions. */
export function paintCompanyOffice(): HTMLCanvasElement {
  return paintOfficeInterior();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(rad) * r;
    const y = cy + Math.sin(rad) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.22, cy - r * 0.22, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.22, cy + r * 0.22, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.22, cy + r * 0.22, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.22, cy - r * 0.22, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRosyCheeks(ctx: CanvasRenderingContext2D, cx: number, cy: number, spread: number, rx = 4.6) {
  for (const dir of [-1, 1]) {
    const bx = cx + dir * spread;
    const grad = ctx.createRadialGradient(bx, cy, 0.5, bx, cy, rx);
    grad.addColorStop(0, 'rgba(244, 114, 148, 0.46)');
    grad.addColorStop(0.65, 'rgba(244, 114, 148, 0.18)');
    grad.addColorStop(1, 'rgba(244, 114, 148, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(bx, cy, rx, rx * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSleepingEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  happyArc: boolean,
  withLash = false,
) {
  ctx.save();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (happyArc) {
    // Serene arched eye (⌒)
    ctx.moveTo(cx - halfW, cy + 1.1);
    ctx.quadraticCurveTo(cx, cy - 2.8, cx + halfW, cy + 1.1);
  } else {
    // Soft resting downturned curve (◡)
    ctx.moveTo(cx - halfW, cy - 0.8);
    ctx.quadraticCurveTo(cx, cy + 2.4, cx + halfW, cy - 0.8);
  }
  ctx.stroke();

  if (withLash) {
    ctx.lineWidth = 1.6;
    const side = cx < 44 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + side * halfW, cy + (happyArc ? 0.6 : -0.5));
    ctx.lineTo(cx + side * (halfW + 1.8), cy - 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Curved Herman Miller-style ergonomic mesh chair rendered at 2× HD (88×96).
 * Features floor shadow, slim caster glimpses, contoured lumbar mesh shell,
 * floating headrest cushion, and sculpted armrests.
 */
function drawErgonomicChair(ctx: CanvasRenderingContext2D) {
  // 1. Soft multi-stop floor ambient occlusion shadow
  const shadowGrad = ctx.createRadialGradient(44, 86, 6, 44, 86, 33);
  shadowGrad.addColorStop(0, 'rgba(12, 22, 26, 0.36)');
  shadowGrad.addColorStop(0.6, 'rgba(12, 22, 26, 0.18)');
  shadowGrad.addColorStop(1, 'rgba(12, 22, 26, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(44, 86, 33, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle caster base legs peeking beneath seat
  ctx.save();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(22, 84);
  ctx.lineTo(44, 79);
  ctx.lineTo(66, 84);
  ctx.stroke();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  // 2. Slim floating contoured headrest cushion + brushed steel twin stems
  ctx.save();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(36, 15);
  ctx.lineTo(37, 22);
  ctx.moveTo(52, 15);
  ctx.lineTo(51, 22);
  ctx.stroke();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const headGrad = ctx.createLinearGradient(44, 6, 44, 17);
  headGrad.addColorStop(0, '#475569');
  headGrad.addColorStop(0.45, '#2b394a');
  headGrad.addColorStop(1, '#172130');
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(28, 12);
  ctx.quadraticCurveTo(28, 6.5, 44, 6.5);
  ctx.quadraticCurveTo(60, 6.5, 60, 12);
  ctx.quadraticCurveTo(60, 16.5, 44, 16);
  ctx.quadraticCurveTo(28, 16.5, 28, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Specular highlight across top crest of headrest
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.36)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(33, 9.2);
  ctx.quadraticCurveTo(44, 7.6, 55, 9.2);
  ctx.stroke();
  ctx.restore();

  // 3. Curved contoured backrest outer graphite shell (hourglass ergonomic profile)
  const backPath = new Path2D();
  backPath.moveTo(44, 18);
  backPath.bezierCurveTo(62, 18, 69, 23, 68, 37);
  backPath.bezierCurveTo(67, 48, 65, 56, 67, 67);
  backPath.quadraticCurveTo(67, 76, 56, 77);
  backPath.lineTo(32, 77);
  backPath.quadraticCurveTo(21, 76, 21, 67);
  backPath.bezierCurveTo(23, 56, 21, 48, 20, 37);
  backPath.bezierCurveTo(19, 23, 26, 18, 44, 18);
  backPath.closePath();

  const frameGrad = ctx.createLinearGradient(20, 18, 68, 77);
  frameGrad.addColorStop(0, '#334155');
  frameGrad.addColorStop(0.5, '#1e293b');
  frameGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = frameGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.8;
  ctx.fill(backPath);
  ctx.stroke(backPath);

  // Subtle metallic rim catchlight along upper shoulder curve
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(25, 25);
  ctx.quadraticCurveTo(44, 18.5, 63, 25);
  ctx.stroke();
  ctx.restore();

  // 4. Semi-translucent breathable Pellicle mesh inner panel + curved lumbar arch
  ctx.save();
  const meshPath = new Path2D();
  meshPath.moveTo(44, 22);
  meshPath.bezierCurveTo(58, 22, 63.5, 26, 63, 38);
  meshPath.bezierCurveTo(62, 48, 61, 56, 62.5, 65);
  meshPath.quadraticCurveTo(62.5, 72, 54, 72.5);
  meshPath.lineTo(34, 72.5);
  meshPath.quadraticCurveTo(25.5, 72, 25.5, 65);
  meshPath.bezierCurveTo(27, 56, 26, 48, 25, 38);
  meshPath.bezierCurveTo(24.5, 26, 30, 22, 44, 22);
  meshPath.closePath();

  const meshGrad = ctx.createLinearGradient(44, 22, 44, 73);
  meshGrad.addColorStop(0, 'rgba(51, 65, 85, 0.82)');
  meshGrad.addColorStop(0.55, 'rgba(30, 41, 59, 0.88)');
  meshGrad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
  ctx.fillStyle = meshGrad;
  ctx.fill(meshPath);

  ctx.clip(meshPath);
  // Spine rib & lumbar arch bar visible softly behind mesh
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(41.5, 22, 5, 52);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(25, 57);
  ctx.quadraticCurveTo(44, 51, 63, 57);
  ctx.stroke();

  // Fine breathable woven mesh texture
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 0.85;
  for (let my = 24; my < 74; my += 3.5) {
    ctx.beginPath();
    ctx.moveTo(23, my);
    ctx.lineTo(65, my);
    ctx.stroke();
  }
  for (let mx = 26; mx < 64; mx += 4.5) {
    ctx.beginPath();
    ctx.moveTo(mx, 21);
    ctx.lineTo(mx, 74);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Contoured ergonomic armrests (left & right)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(44, 0);
    ctx.scale(side, 1);

    // Metallic lower bracket arm
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(22, 69);
    ctx.quadraticCurveTo(28, 69, 29, 61);
    ctx.stroke();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Soft-touch sculpted polyurethane armrest pad
    const padGrad = ctx.createLinearGradient(25, 48, 33, 66);
    padGrad.addColorStop(0, '#475569');
    padGrad.addColorStop(0.5, '#2b394a');
    padGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = padGrad;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(24.5, 48, 8.5, 20, 4.2);
    ctx.fill();
    ctx.stroke();

    // Top pad rim sheen
    ctx.fillStyle = 'rgba(203, 213, 225, 0.28)';
    ctx.beginPath();
    ctx.roundRect(26.5, 50, 3.2, 11, 1.8);
    ctx.fill();

    ctx.restore();
  }
}

/** Smooth anime-chibi rounded head shape with soft cheeks & subtle ears. */
function drawChibiFaceBase(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  skin: string,
  skinShadow: string,
) {
  // Cute tiny ears peeking cleanly
  ctx.fillStyle = skin;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.4;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + dir * (rx - 0.5), cy + 2, 3.6, 4.4, dir * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e5a482';
    ctx.beginPath();
    ctx.arc(cx + dir * (rx - 0.4), cy + 2.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = skin;
  }

  // Plump rounded anime chibi head contour
  const faceGrad = ctx.createRadialGradient(cx - 3, cy - 5, 2, cx, cy + 2, Math.max(rx, ry) * 1.15);
  faceGrad.addColorStop(0, '#ffe7d1');
  faceGrad.addColorStop(0.68, skin);
  faceGrad.addColorStop(1, skinShadow);

  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.bezierCurveTo(cx + rx * 0.95, cy - ry, cx + rx * 1.05, cy - ry * 0.15, cx + rx * 0.98, cy + ry * 0.36);
  ctx.bezierCurveTo(cx + rx * 0.9, cy + ry * 0.95, cx + rx * 0.35, cy + ry * 1.03, cx, cy + ry * 1.02);
  ctx.bezierCurveTo(
    cx - rx * 0.35,
    cy + ry * 1.03,
    cx - rx * 0.9,
    cy + ry * 0.95,
    cx - rx * 0.98,
    cy + ry * 0.36,
  );
  ctx.bezierCurveTo(cx - rx * 1.05, cy - ry * 0.15, cx - rx * 0.95, cy - ry, cx, cy - ry);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** 1. Mr. Hải (Tech Lead / Mentor — slumped forward with navy zip-polo, neck headphones, wire glasses & sleepy bubble) */
function drawMrHai(
  ctx: CanvasRenderingContext2D,
  hair: string,
  shirt: string,
  skin: string,
  skinShadow: string,
) {
  const shirtDark = shade(shirt, -0.34);
  const shirtLight = shade(shirt, 0.24);
  const hairHi = shade(hair, 0.36);

  // Tailored navy tech-lead zip-hoodie / polo torso
  const torsoGrad = ctx.createLinearGradient(22, 42, 66, 78);
  torsoGrad.addColorStop(0, shirtLight);
  torsoGrad.addColorStop(0.42, shirt);
  torsoGrad.addColorStop(1, shirtDark);

  ctx.fillStyle = torsoGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(24, 53);
  ctx.quadraticCurveTo(26, 43, 44, 43);
  ctx.quadraticCurveTo(62, 43, 64, 53);
  ctx.lineTo(66, 74);
  ctx.quadraticCurveTo(66, 80, 58, 80);
  ctx.lineTo(30, 80);
  ctx.quadraticCurveTo(22, 80, 22, 74);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp white polo collar + silver quarter-zip seam
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(33, 44);
  ctx.lineTo(44, 53);
  ctx.lineTo(55, 44);
  ctx.lineTo(51, 55);
  ctx.lineTo(44, 51);
  ctx.lineTo(37, 55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(44, 52);
  ctx.lineTo(44, 62);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(42.5, 59, 3, 4);

  // Dark studio headphones resting cozily around his neck
  ctx.save();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(44, 46, 15, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  for (const dir of [-1, 1]) {
    const ex = 44 + dir * 13.5;
    const ey = 55;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(dir * 0.28);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Brushed metallic ring & emerald power dot
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.8, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(0, 2.4, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Folded cozy arms resting forward
  const armGrad = ctx.createLinearGradient(44, 61, 44, 81);
  armGrad.addColorStop(0, shirtLight);
  armGrad.addColorStop(0.5, shirt);
  armGrad.addColorStop(1, shirtDark);

  ctx.fillStyle = armGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.roundRect(14, 62, 60, 17, 8.5);
  ctx.fill();
  ctx.stroke();

  // Sleeve overlap fold curve
  ctx.strokeStyle = shirtDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(27, 65);
  ctx.quadraticCurveTo(44, 71, 61, 65);
  ctx.stroke();

  // Warm tucked chibi hands peeking gently at center
  ctx.fillStyle = skin;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(39, 73, 7, 5, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(49, 73, 7, 5, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Chibi head slightly nodded forward
  ctx.save();
  ctx.translate(44, 39);
  ctx.rotate(-0.04);
  ctx.translate(-44, -39);

  drawChibiFaceBase(ctx, 44, 41, 16.5, 15, skin, skinShadow);

  // Layered dark mentor hair with neat side-part & warm sheen streaks
  const hairGrad = ctx.createLinearGradient(44, 21, 44, 43);
  hairGrad.addColorStop(0, hairHi);
  hairGrad.addColorStop(0.45, hair);
  hairGrad.addColorStop(1, shade(hair, -0.25));
  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(26.5, 40);
  ctx.bezierCurveTo(25, 28, 32, 21, 44, 21);
  ctx.bezierCurveTo(56, 21, 63, 28, 61.5, 40);
  // Crisp anime bangs framing forehead
  ctx.lineTo(59, 36);
  ctx.quadraticCurveTo(55, 40, 52, 34);
  ctx.quadraticCurveTo(47, 41, 42, 34.5);
  ctx.quadraticCurveTo(37, 41, 33, 35);
  ctx.quadraticCurveTo(30, 39, 26.5, 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glossy crown hair sheen streaks
  ctx.strokeStyle = 'rgba(248, 224, 198, 0.34)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(34, 27);
  ctx.quadraticCurveTo(42, 24, 51, 26.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(29, 36);
  ctx.lineTo(29.5, 40);
  ctx.moveTo(59, 36);
  ctx.lineTo(58.5, 40);
  ctx.stroke();

  // Rosy cheeks & peaceful curved sleeping eyes (⌒ ⌒)
  drawRosyCheeks(ctx, 44, 48.5, 9.5, 4.4);
  drawSleepingEye(ctx, 37.5, 44.5, 3.6, true);
  drawSleepingEye(ctx, 50.5, 44.5, 3.6, true);

  // Sleek round wire glasses slightly tilted from dozing off!
  ctx.save();
  ctx.translate(44, 44.5);
  ctx.rotate(0.06);
  // Subtle translucent glass tint + diagonal catchlight
  for (const gx of [-6.5, 6.5]) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.beginPath();
    ctx.arc(gx, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(gx - 2.6, -2.2);
    ctx.lineTo(gx + 0.5, -3.5);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.arc(gx, 0, 5.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Glasses bridge & temples
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-1.3, -0.4);
  ctx.quadraticCurveTo(0, -1.6, 1.3, -0.4);
  ctx.moveTo(-11.7, -0.4);
  ctx.lineTo(-15.5, -1.2);
  ctx.moveTo(11.7, -0.4);
  ctx.lineTo(15.5, -1.2);
  ctx.stroke();
  ctx.restore();

  // Peaceful little dozing mouth + cute sky-blue translucent sleeping bubble!
  ctx.fillStyle = '#c06c64';
  ctx.beginPath();
  ctx.ellipse(44, 51, 2.2, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();

  const bubGrad = ctx.createRadialGradient(47.5, 51.5, 0.8, 49, 53, 5.2);
  bubGrad.addColorStop(0, 'rgba(240, 249, 255, 0.95)');
  bubGrad.addColorStop(0.55, 'rgba(125, 211, 252, 0.72)');
  bubGrad.addColorStop(1, 'rgba(56, 189, 248, 0.88)');
  ctx.fillStyle = bubGrad;
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(49, 53.2, 4.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Glossy highlight dot on bubble
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(47.5, 51.6, 1.3, 0, Math.PI * 2);
  ctx.fill();
  drawSparkle(ctx, 56, 48, 3.2, '#e0f2fe');

  ctx.restore();
}

/** 2. Hoàng Tuấn (Frontend Dev — coral-rose oversized hoodie, golden-star satin sleep mask & plush 3D yellow duck) */
function drawHoangTuan(
  ctx: CanvasRenderingContext2D,
  hair: string,
  shirt: string,
  skin: string,
  skinShadow: string,
) {
  const hoodieMid = '#f43f7e';
  const hoodieLight = '#fb71a5';
  const hoodieDark = shade(shirt, -0.32);
  const hairHi = '#c2592b';

  // Plush bunched hoodie collar behind neck
  ctx.fillStyle = hoodieDark;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(44, 47, 20, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Trendy coral-rose oversized studio hoodie torso
  const bodyGrad = ctx.createLinearGradient(20, 44, 68, 82);
  bodyGrad.addColorStop(0, hoodieLight);
  bodyGrad.addColorStop(0.45, hoodieMid);
  bodyGrad.addColorStop(1, hoodieDark);
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(21, 54);
  ctx.quadraticCurveTo(24, 44, 44, 44);
  ctx.quadraticCurveTo(64, 44, 67, 54);
  ctx.lineTo(69, 76);
  ctx.quadraticCurveTo(69, 82, 60, 82);
  ctx.lineTo(28, 82);
  ctx.quadraticCurveTo(19, 82, 19, 76);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Soft hoodie drape folds + cream drawstrings with gold aglets
  ctx.strokeStyle = 'rgba(131, 24, 67, 0.36)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(29, 53);
  ctx.quadraticCurveTo(27, 65, 30, 76);
  ctx.moveTo(59, 53);
  ctx.quadraticCurveTo(61, 65, 58, 76);
  ctx.stroke();

  ctx.strokeStyle = '#fff7ed';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(37, 48);
  ctx.quadraticCurveTo(35, 54, 37, 59);
  ctx.moveTo(51, 48);
  ctx.quadraticCurveTo(53, 54, 51, 59);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(36, 58.5, 2.2, 3);
  ctx.fillRect(50, 58.5, 2.2, 3);

  // Adorable shaded 3D yellow plush rubber duck hugged in front!
  ctx.save();
  // Soft shadow cast onto hoodie
  ctx.fillStyle = 'rgba(80, 12, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(44, 78, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Duck plump plush body
  const duckBody = ctx.createRadialGradient(40, 68, 2, 44, 72, 15);
  duckBody.addColorStop(0, '#fef9c3');
  duckBody.addColorStop(0.55, '#facc15');
  duckBody.addColorStop(1, '#ca8a04');
  ctx.fillStyle = duckBody;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(44, 72, 12.5, 9.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tiny scalloped plush wing on duck's flank
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(39.5, 73, 5.2, 3.2, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Duck rounded head
  const duckHead = ctx.createRadialGradient(42, 59, 1.5, 44, 62, 10);
  duckHead.addColorStop(0, '#fef9c3');
  duckHead.addColorStop(0.55, '#fde047');
  duckHead.addColorStop(1, '#eab308');
  ctx.fillStyle = duckHead;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(44.5, 62.5, 8.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cute plush tuft on duck head
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.ellipse(43.5, 53.5, 3, 2, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Plump orange beak
  const beakGrad = ctx.createLinearGradient(51, 61, 59, 66);
  beakGrad.addColorStop(0, '#fb923c');
  beakGrad.addColorStop(1, '#ea580c');
  ctx.fillStyle = beakGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(54.2, 64, 5.2, 3, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glossy duck bead eye + cute plush pink cheek
  ctx.fillStyle = LINE;
  ctx.beginPath();
  ctx.arc(48.2, 61.5, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(47.7, 60.9, 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.beginPath();
  ctx.ellipse(45.6, 64.5, 2.2, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Hoodie sleeves & chibi hands hugging the plush duck snugly
  for (const dir of [-1, 1]) {
    const sx = 44 + dir * 19;
    ctx.fillStyle = hoodieMid;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(sx, 69, 7, 10.5, dir * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cozy chibi hand resting on duck
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(44 + dir * 12.5, 73, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Head leaning comfortably back against the headrest!
  ctx.save();
  ctx.translate(44, 31);
  ctx.rotate(0.05);
  ctx.translate(-44, -31);

  drawChibiFaceBase(ctx, 44, 33, 16.5, 14.5, skin, skinShadow);

  // Tousled warm chestnut hair with playful spiky tufts & glossy strand highlights
  const hairGrad = ctx.createLinearGradient(44, 10, 44, 34);
  hairGrad.addColorStop(0, hairHi);
  hairGrad.addColorStop(0.52, hair);
  hairGrad.addColorStop(1, shade(hair, -0.28));
  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(26, 33);
  ctx.bezierCurveTo(23, 21, 29, 13, 38, 13);
  ctx.lineTo(41, 9.5); // playful tuft 1
  ctx.lineTo(45, 13);
  ctx.lineTo(50, 10.5); // playful tuft 2
  ctx.lineTo(52, 14.5);
  ctx.bezierCurveTo(60, 15, 64, 22, 62, 33);
  ctx.lineTo(58.5, 28);
  ctx.quadraticCurveTo(53, 32, 48, 26.5);
  ctx.quadraticCurveTo(43, 33, 37, 26.5);
  ctx.quadraticCurveTo(32, 31, 26, 33);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glossy chestnut strand highlight arcs
  ctx.strokeStyle = 'rgba(253, 186, 116, 0.48)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(33, 19);
  ctx.quadraticCurveTo(41, 15.5, 48, 17.5);
  ctx.moveTo(51, 18.5);
  ctx.quadraticCurveTo(55, 20, 57, 23);
  ctx.stroke();

  // Rosy cheeks & content peaceful sleepy smile beneath mask
  drawRosyCheeks(ctx, 44, 40.5, 9.8, 4.2);
  ctx.strokeStyle = '#9f3d4d';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(41, 42.2);
  ctx.quadraticCurveTo(44, 44.8, 47, 42.2);
  ctx.stroke();

  // Dark-coral satin sleep mask with piped trim & twin golden stars!
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(26.5, 32.5);
  ctx.lineTo(61.5, 32.5);
  ctx.stroke();

  const maskGrad = ctx.createLinearGradient(44, 27, 44, 39);
  maskGrad.addColorStop(0, '#e11d48');
  maskGrad.addColorStop(0.55, '#be123c');
  maskGrad.addColorStop(1, '#881337');
  ctx.fillStyle = maskGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(28, 32);
  ctx.bezierCurveTo(28, 27.5, 37, 26.5, 44, 28.5);
  ctx.bezierCurveTo(51, 26.5, 60, 27.5, 60, 32);
  ctx.bezierCurveTo(60, 37.8, 52, 39.2, 46.5, 37.2);
  ctx.quadraticCurveTo(44, 35.8, 41.5, 37.2);
  ctx.bezierCurveTo(36, 39.2, 28, 37.8, 28, 32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Satin sheen highlight along top of sleep mask
  ctx.strokeStyle = 'rgba(253, 164, 175, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(31.5, 30);
  ctx.quadraticCurveTo(37, 28.5, 41.5, 29.8);
  ctx.moveTo(46.5, 29.8);
  ctx.quadraticCurveTo(51, 28.5, 56.5, 30);
  ctx.stroke();

  // Twin gleaming golden stars on sleep mask
  for (const sx of [36.2, 51.8]) {
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 0.9;
    drawStar(ctx, sx, 33.2, 3.6, 1.6, 5);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/** 3. Nguyệt Quế (Backend Dev — emerald-mint knitted cardigan, sleek dark bob with gold-mint hairpin, serene smile) */
function drawNguyetQue(
  ctx: CanvasRenderingContext2D,
  hair: string,
  shirt: string,
  skin: string,
  skinShadow: string,
) {
  const cardLight = '#34d399';
  const cardMid = shirt;
  const cardDark = shade(shirt, -0.34);

  // Cozy emerald-mint knitted cardigan over soft cream tee
  const bodyGrad = ctx.createLinearGradient(22, 43, 66, 80);
  bodyGrad.addColorStop(0, cardLight);
  bodyGrad.addColorStop(0.5, cardMid);
  bodyGrad.addColorStop(1, cardDark);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(24, 53);
  ctx.quadraticCurveTo(26, 44, 44, 44);
  ctx.quadraticCurveTo(62, 44, 64, 53);
  ctx.lineTo(66, 75);
  ctx.quadraticCurveTo(66, 80, 58, 80);
  ctx.lineTo(30, 80);
  ctx.quadraticCurveTo(22, 80, 22, 75);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle knit-rib lines on cardigan
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.25)';
  ctx.lineWidth = 1.2;
  for (const kx of [29, 34, 54, 59]) {
    ctx.beginPath();
    ctx.moveTo(kx, 48);
    ctx.lineTo(kx, 64);
    ctx.stroke();
  }

  // Cream inner tee V-neck + pearl cardigan buttons
  ctx.fillStyle = '#fefce8';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(35, 45);
  ctx.quadraticCurveTo(44, 48, 53, 45);
  ctx.lineTo(44, 61);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cute little pearl buttons on cardigan placket
  ctx.fillStyle = '#fef3c7';
  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(44, 62.5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Folded cozy knitted cardigan sleeves resting forward
  const armGrad = ctx.createLinearGradient(44, 62, 44, 81);
  armGrad.addColorStop(0, cardLight);
  armGrad.addColorStop(0.55, cardMid);
  armGrad.addColorStop(1, cardDark);
  ctx.fillStyle = armGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.roundRect(15, 62, 58, 17, 8.5);
  ctx.fill();
  ctx.stroke();

  // Cream ribbed sleeve cuff hints + tucked cozy hands
  ctx.strokeStyle = 'rgba(236, 253, 245, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(28, 66);
  ctx.quadraticCurveTo(44, 71, 60, 66);
  ctx.stroke();

  ctx.fillStyle = skin;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(40, 73, 6.2, 4.6, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(48.5, 73, 6.2, 4.6, -0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sleek dark bob back-hair volume cradling cheeks
  const hairGrad = ctx.createLinearGradient(44, 21, 44, 62);
  hairGrad.addColorStop(0, '#334155');
  hairGrad.addColorStop(0.35, hair);
  hairGrad.addColorStop(1, '#090e1a');

  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.moveTo(44, 21);
  ctx.bezierCurveTo(60, 21, 67, 30, 65.5, 48);
  ctx.bezierCurveTo(64.5, 58, 59, 63, 52, 62);
  ctx.lineTo(36, 62);
  ctx.bezierCurveTo(29, 63, 23.5, 58, 22.5, 48);
  ctx.bezierCurveTo(21, 30, 28, 21, 44, 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head resting peacefully forward onto her folded arms
  drawChibiFaceBase(ctx, 44, 43.5, 15.8, 14.5, skin, skinShadow);

  // Glossy sleek bob front bangs + cheek-framing inward-curled locks
  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(25.5, 54);
  ctx.bezierCurveTo(22.5, 41, 25, 22, 44, 21.5);
  ctx.bezierCurveTo(63, 22, 65.5, 41, 62.5, 54);
  ctx.quadraticCurveTo(58, 57, 56, 52);
  ctx.bezierCurveTo(58, 46, 58, 39, 55.5, 36);
  // Soft wispy anime bangs
  ctx.lineTo(52, 41);
  ctx.lineTo(49, 35.5);
  ctx.lineTo(44.5, 41.5);
  ctx.lineTo(40, 35.5);
  ctx.lineTo(36, 40.5);
  ctx.lineTo(32.5, 36);
  ctx.bezierCurveTo(30, 39, 30, 46, 32, 52);
  ctx.quadraticCurveTo(30, 57, 25.5, 54);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Anime glossy halo sheen arc across dark bob hair
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(32, 29);
  ctx.quadraticCurveTo(44, 24.5, 56, 29);
  ctx.stroke();

  // Gleaming golden-mint hairpin pinned neatly on right side!
  ctx.save();
  ctx.translate(54.5, 35);
  ctx.rotate(0.28);
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-5.5, -2, 11, 4, 2);
  ctx.fill();
  ctx.stroke();
  // Emerald-mint jewel gem on hairpin
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(3.5, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ecfdf5';
  ctx.beginPath();
  ctx.arc(2.9, -0.6, 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rosy cheeks, serene closed-eye smile & peaceful expression
  drawRosyCheeks(ctx, 44, 50.5, 9.6, 4.6);
  drawSleepingEye(ctx, 37.8, 46.5, 3.6, true, true);
  drawSleepingEye(ctx, 50.2, 46.5, 3.6, true, true);

  ctx.strokeStyle = '#b45a65';
  ctx.lineWidth = 1.85;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(41.5, 52.2);
  ctx.quadraticCurveTo(44, 54.6, 46.5, 52.2);
  ctx.stroke();
}

/** 4. Phượng Lành (Intern Tester / QC — honey-amber knit sweater, bun & ribbon, 3D stack of 3 hardcover coding books) */
function drawPhuongLanh(
  ctx: CanvasRenderingContext2D,
  hair: string,
  shirt: string,
  skin: string,
  skinShadow: string,
) {
  const knitLight = '#fcd34d';
  const knitMid = shirt;
  const knitDark = shade(shirt, -0.3);
  const hairHi = '#e08a2e';

  // Cozy warm honey-amber knit sweater torso behind book pillow
  const bodyGrad = ctx.createLinearGradient(22, 42, 66, 74);
  bodyGrad.addColorStop(0, knitLight);
  bodyGrad.addColorStop(0.48, knitMid);
  bodyGrad.addColorStop(1, knitDark);
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.moveTo(24, 52);
  ctx.quadraticCurveTo(26, 43, 44, 43);
  ctx.quadraticCurveTo(62, 43, 64, 52);
  ctx.lineTo(66, 72);
  ctx.lineTo(22, 72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cream ribbed knit crew collar
  ctx.fillStyle = '#fef3c7';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(44, 46, 10, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Detailed 3D beveled stack of 3 hardcover coding books!
  const books: {
    x: number;
    y: number;
    w: number;
    h: number;
    cover: string;
    hi: string;
    dark: string;
  }[] = [
    { x: 11, y: 70, w: 66, h: 12, cover: '#0284c7', hi: '#7dd3fc', dark: '#075985' }, // Cobalt Blue
    { x: 15, y: 59, w: 58, h: 12, cover: '#dc2626', hi: '#fca5a5', dark: '#991b1b' }, // Crimson Red
    { x: 19, y: 48, w: 50, h: 12, cover: '#16a34a', hi: '#86efac', dark: '#166534' }, // Emerald Green
  ];

  for (const b of books) {
    // Contact drop shadow beneath book
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.roundRect(b.x + 1.5, b.y + b.h - 1, b.w - 1, 3.2, 1.5);
    ctx.fill();

    // Hardcover outer shell with rounded spine on left
    const coverGrad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    coverGrad.addColorStop(0, b.hi);
    coverGrad.addColorStop(0.28, b.cover);
    coverGrad.addColorStop(1, b.dark);
    ctx.fillStyle = coverGrad;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, [4, 2.5, 2.5, 4]);
    ctx.fill();
    ctx.stroke();

    // Decorative gold spine binding ridges on left
    ctx.fillStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.fillRect(b.x + 6, b.y + 2, 2, b.h - 4);
    ctx.fillRect(b.x + 11, b.y + 2, 1.4, b.h - 4);

    // Recessed cream stacked paper block on right side with crisp ruled page lines
    const pageW = 16;
    const px = b.x + b.w - pageW - 2;
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(px, b.y + 2.3, pageW, b.h - 4.6, 1.2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(180, 140, 90, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(px + 1.5, b.y + 4.8);
    ctx.lineTo(px + pageW - 1.5, b.y + 4.8);
    ctx.moveTo(px + 1.5, b.y + 7.2);
    ctx.lineTo(px + pageW - 1.5, b.y + 7.2);
    ctx.stroke();

    // Top edge glossy specular bevel
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fillRect(b.x + 3, b.y + 1.3, b.w - 6, 1.5);
  }

  // Hanging crimson satin bookmark ribbon draping gracefully from top emerald book!
  ctx.save();
  ctx.fillStyle = '#f43f5e';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(56, 56);
  ctx.lineTo(61.5, 56);
  ctx.lineTo(62.5, 75);
  ctx.lineTo(59, 71.5);
  ctx.lineTo(55.5, 75);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Cozy sweater sleeve & small chibi hand tucked beside top green book
  ctx.fillStyle = knitMid;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.ellipse(25, 49, 7.5, 5.2, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(31, 49.5, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head resting adorably sideways onto the top emerald hardcover book!
  ctx.save();
  ctx.translate(45, 36);
  ctx.rotate(-0.14);
  ctx.translate(-45, -36);

  // Cute high caramel hair bun + coral-rose ribbon bow on top!
  const bunGrad = ctx.createRadialGradient(48, 12, 1.5, 49, 14, 9);
  bunGrad.addColorStop(0, hairHi);
  bunGrad.addColorStop(0.6, hair);
  bunGrad.addColorStop(1, shade(hair, -0.3));
  ctx.fillStyle = bunGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(49, 14.5, 8.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cute ribbon bow around hair bun
  ctx.fillStyle = '#fb7185';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(43, 19, 4.4, 2.7, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(54.5, 19.5, 4.4, 2.7, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(48.8, 19.2, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wavy back hair framing her cheek against the book
  const hairGrad = ctx.createLinearGradient(45, 18, 45, 52);
  hairGrad.addColorStop(0, hairHi);
  hairGrad.addColorStop(0.5, hair);
  hairGrad.addColorStop(1, shade(hair, -0.28));
  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(45, 34, 19.5, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  drawChibiFaceBase(ctx, 45, 36.5, 15.5, 13.8, skin, skinShadow);

  // Soft wavy caramel-brown bangs + curving side locks
  ctx.fillStyle = hairGrad;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(27.5, 42);
  ctx.bezierCurveTo(25, 29, 31, 19.5, 45, 19.5);
  ctx.bezierCurveTo(59, 19.5, 65, 29, 62.5, 42);
  ctx.quadraticCurveTo(58.5, 45, 57, 39);
  ctx.quadraticCurveTo(57.5, 33, 54.5, 31);
  ctx.quadraticCurveTo(51, 36, 47.5, 30.5);
  ctx.quadraticCurveTo(43, 36.5, 38.5, 30.5);
  ctx.quadraticCurveTo(34, 35.5, 32, 32);
  ctx.quadraticCurveTo(30.5, 38, 31.5, 41);
  ctx.quadraticCurveTo(29.5, 44.5, 27.5, 42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Silky warm-amber hair sheen highlight
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(35, 25);
  ctx.quadraticCurveTo(44, 21.5, 54, 25);
  ctx.stroke();

  // Peaceful rosy cheek, gentle curved sleeping eyes & sweet smile
  drawRosyCheeks(ctx, 45, 43, 9.2, 4.5);
  drawSleepingEye(ctx, 39, 39.2, 3.5, false, true);
  drawSleepingEye(ctx, 51, 39.2, 3.5, false, true);

  ctx.strokeStyle = '#b45a65';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(42.8, 44.4);
  ctx.quadraticCurveTo(45, 46.8, 47.2, 44.4);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a 2× HD (`88 × 96`, displayed at `44 × 48`) warm anime-chibi sleeping developer
 * resting inside a curved Herman Miller ergonomic mesh chair.
 */
export function drawSleepingEmployee(emp: SleepingEmployee): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 88;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const skin = '#f9d5b7';
  const skinShadow = '#e2aa84';
  const hair = emp.avatarStyle.hairColor;
  const shirt = emp.avatarStyle.shirtColor;

  // Curved Herman Miller ergonomic mesh chair backdrop
  drawErgonomicChair(ctx);

  if (emp.avatarStyle.pose === 'slumped') {
    drawMrHai(ctx, hair, shirt, skin, skinShadow);
  } else if (emp.avatarStyle.pose === 'lean_back') {
    drawHoangTuan(ctx, hair, shirt, skin, skinShadow);
  } else if (emp.avatarStyle.pose === 'head_down') {
    drawNguyetQue(ctx, hair, shirt, skin, skinShadow);
  } else {
    drawPhuongLanh(ctx, hair, shirt, skin, skinShadow);
  }

  return c;
}

/** Draws 2× HD (`64 × 64`, displayed at `scale(0.28)`) dreamy soft-glow floating "Zzz" lettering. */
export function drawZzzBubble(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const letters: {
    ch: string;
    x: number;
    y: number;
    size: number;
    weight: number;
    rot: number;
    strokeW: number;
  }[] = [
    { ch: 'Z', x: 16, y: 49, size: 25, weight: 900, rot: -0.1, strokeW: 6.2 },
    { ch: 'z', x: 34, y: 34, size: 20, weight: 800, rot: 0.08, strokeW: 5.2 },
    { ch: 'z', x: 49, y: 20, size: 15, weight: 800, rot: -0.06, strokeW: 4.2 },
  ];

  for (const l of letters) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.rot);
    ctx.font = `${l.weight} ${l.size}px "Inter Variable", Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Dreamy outer sky-blue glow halo
    ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 7;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = l.strokeW;
    ctx.strokeText(l.ch, 0, 0);

    // Sky-blue to ice-white gradient fill sheen
    ctx.shadowBlur = 0;
    const grad = ctx.createLinearGradient(0, -l.size * 0.85, 0, 2);
    grad.addColorStop(0, '#f0f9ff');
    grad.addColorStop(0.45, '#bae6fd');
    grad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = grad;
    ctx.fillText(l.ch, 0, 0);
    ctx.restore();
  }

  // Tiny dreamy stars floating near top-right z
  drawSparkle(ctx, 56, 9, 3.2, '#e0f2fe');
  drawSparkle(ctx, 22, 18, 2.4, '#bae6fd');

  return c;
}
