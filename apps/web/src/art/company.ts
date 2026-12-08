import { COMPANY_COLS, COMPANY_ROWS, TILE } from '@cozy/game-data';
import { INK, shade } from './pixel';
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

/** Cached room background, using the same desk geometry as server collisions. */
export function paintCompanyOffice(): HTMLCanvasElement {
  return paintOfficeInterior();
}

/** Draws a crisp pixel-art sleeping employee character with dark outlines, hair sheen & desk cozy props */
export function drawSleepingEmployee(emp: SleepingEmployee): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 44;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const skin = '#f8d2b2';
  const skinShadow = '#dfa780';
  const blush = '#f5a5a5';
  const hair = emp.avatarStyle.hairColor;
  const hairHi = shade(hair, 0.32);
  const shirt = emp.avatarStyle.shirtColor;
  const shirtShadow = shade(shirt, -0.26);
  const shirtHi = shade(shirt, 0.22);

  // Subtle floor shadow under ergonomic chair base
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.fillRect(8, 39, 28, 5);

  // Ergonomic mesh office chair backrest with crisp outline, headrest & armrests
  ctx.fillStyle = INK;
  ctx.fillRect(9, 3, 26, 33);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(10, 4, 24, 31);
  ctx.fillStyle = '#334155';
  ctx.fillRect(12, 6, 20, 26);
  // Subtle mesh texture dots + cushioned top headrest highlight
  ctx.fillStyle = '#475569';
  ctx.fillRect(13, 5, 18, 3);
  ctx.fillStyle = '#1e293b';
  for (let my = 10; my < 28; my += 4) {
    for (let mx = 14; mx < 30; mx += 4) {
      ctx.fillRect(mx, my, 2, 1);
    }
  }
  // Chair armrests
  ctx.fillStyle = INK;
  ctx.fillRect(6, 24, 4, 12);
  ctx.fillRect(34, 24, 4, 12);
  ctx.fillStyle = '#475569';
  ctx.fillRect(7, 25, 2, 10);
  ctx.fillRect(35, 25, 2, 10);

  if (emp.avatarStyle.pose === 'slumped' || emp.avatarStyle.pose === 'head_down') {
    const isFemale = emp.avatarStyle.pose === 'head_down';
    // Outlined torso slumped forward over desk
    ctx.fillStyle = INK;
    ctx.fillRect(10, 19, 24, 21);
    ctx.fillStyle = shirtShadow;
    ctx.fillRect(11, 20, 22, 19);
    ctx.fillStyle = shirt;
    ctx.fillRect(13, 20, 18, 17);
    ctx.fillStyle = shirtHi;
    ctx.fillRect(14, 21, 16, 3);
    // Crisp white/mint shirt collar
    ctx.fillStyle = isFemale ? '#d1fae5' : '#e2e8f0';
    ctx.fillRect(17, 20, 10, 3);

    // Folded arms resting on desk with crisp outline & sleeve folds
    ctx.fillStyle = INK;
    ctx.fillRect(6, 28, 32, 11);
    ctx.fillStyle = shirtShadow;
    ctx.fillRect(7, 29, 30, 9);
    ctx.fillStyle = shirt;
    ctx.fillRect(8, 29, 28, 6);
    ctx.fillStyle = shirtHi;
    ctx.fillRect(9, 30, 26, 2);
    // Tucked hands
    ctx.fillStyle = skinShadow;
    ctx.fillRect(15, 32, 14, 6);
    ctx.fillStyle = skin;
    ctx.fillRect(16, 32, 12, 4);

    // Head with crisp dark outline, layered hair highlight & peaceful sleeping face
    ctx.fillStyle = INK;
    ctx.fillRect(13, 12, 18, 17);
    ctx.fillStyle = hair;
    ctx.fillRect(14, 13, 16, 15);
    ctx.fillStyle = hairHi;
    ctx.fillRect(16, 14, 10, 3);
    if (isFemale) {
      // Sleek bob hair locks + cute mint hairclip
      ctx.fillStyle = hair;
      ctx.fillRect(12, 16, 3, 11);
      ctx.fillRect(29, 16, 3, 11);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(25, 16, 4, 2);
    } else {
      // Subtle mentor temple sheen & dark headphones on neck
      ctx.fillStyle = '#64748b';
      ctx.fillRect(14, 19, 2, 2);
      ctx.fillRect(28, 19, 2, 2);
    }
    ctx.fillStyle = skin;
    ctx.fillRect(16, 19, 12, 9);
    ctx.fillStyle = skinShadow;
    ctx.fillRect(16, 26, 12, 2);
    // Cute rosy cheeks
    ctx.fillStyle = blush;
    ctx.fillRect(17, 24, 2, 1);
    ctx.fillRect(25, 24, 2, 1);

    // Closed peaceful sleeping eyes (pixel arcs)
    ctx.fillStyle = INK;
    ctx.fillRect(18, 22, 3, 1);
    ctx.fillRect(17, 23, 1, 1);
    ctx.fillRect(21, 23, 1, 1);
    ctx.fillRect(23, 22, 3, 1);
    ctx.fillRect(22, 23, 1, 1);
    ctx.fillRect(26, 23, 1, 1);

    // Subtle wire glasses for Mr. Hải or tiny drool drop
    if (!isFemale) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(16, 21, 12, 1);
    }
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(22, 27, 2, 4);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(22, 27, 1, 2);
  } else if (emp.avatarStyle.pose === 'lean_back') {
    // Leaning back in hoodie with pink sleep mask & plush duck
    ctx.fillStyle = INK;
    ctx.fillRect(10, 17, 24, 24);
    ctx.fillStyle = shirtShadow;
    ctx.fillRect(11, 18, 22, 22);
    ctx.fillStyle = shirt;
    ctx.fillRect(13, 18, 18, 20);
    ctx.fillStyle = shirtHi;
    ctx.fillRect(14, 19, 16, 3);
    // Hoodie drawstrings
    ctx.fillStyle = '#fdf2f8';
    ctx.fillRect(18, 22, 1, 7);
    ctx.fillRect(25, 22, 1, 7);

    // Head tilted back with rich textured auburn hair
    ctx.fillStyle = INK;
    ctx.fillRect(12, 6, 20, 16);
    ctx.fillStyle = hair;
    ctx.fillRect(13, 7, 18, 14);
    ctx.fillStyle = hairHi;
    ctx.fillRect(15, 8, 11, 3);
    ctx.fillStyle = skin;
    ctx.fillRect(15, 12, 14, 10);
    ctx.fillStyle = skinShadow;
    ctx.fillRect(15, 20, 14, 2);
    // Peaceful sleepy mouth
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(21, 19, 2, 1);

    // Outlined coral-rose sleep mask with cute eye-star print
    ctx.fillStyle = INK;
    ctx.fillRect(13, 12, 18, 7);
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(14, 13, 16, 5);
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(15, 13, 14, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(17, 15, 3, 2);
    ctx.fillRect(24, 15, 3, 2);

    // Outlined plush rubber duck resting in lap
    ctx.fillStyle = INK;
    ctx.fillRect(16, 28, 12, 11);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(17, 29, 10, 9);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(18, 30, 6, 4);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(25, 32, 4, 2);
    ctx.fillStyle = INK;
    ctx.fillRect(23, 31, 1, 1);
  } else {
    // Sleeping on a tall outlined pillow stack of programming books!
    ctx.fillStyle = INK;
    ctx.fillRect(10, 21, 22, 18);
    ctx.fillStyle = shirtShadow;
    ctx.fillRect(11, 22, 20, 16);
    ctx.fillStyle = shirt;
    ctx.fillRect(13, 22, 16, 14);
    ctx.fillStyle = shirtHi;
    ctx.fillRect(14, 23, 14, 3);

    // Outlined stack of 3 hardcover coding books with cream pages
    const books: [number, number, number, string, string][] = [
      [7, 33, 30, '#0284c7', '#7dd3fc'],
      [9, 28, 26, '#dc2626', '#fca5a5'],
      [11, 23, 22, '#16a34a', '#86efac'],
    ];
    for (const [bx, by, bw, col, hi] of books) {
      ctx.fillStyle = INK;
      ctx.fillRect(bx, by, bw, 6);
      ctx.fillStyle = col;
      ctx.fillRect(bx + 1, by + 1, bw - 2, 4);
      ctx.fillStyle = hi;
      ctx.fillRect(bx + 2, by + 1, bw - 4, 1);
      // Cream page edge on right side of book
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(bx + bw - 6, by + 2, 5, 2);
    }

    // Head resting sideways peacefully on top green book
    ctx.fillStyle = INK;
    ctx.fillRect(13, 10, 18, 15);
    ctx.fillStyle = hair;
    ctx.fillRect(14, 11, 16, 13);
    ctx.fillStyle = hairHi;
    ctx.fillRect(16, 12, 10, 3);
    ctx.fillStyle = skin;
    ctx.fillRect(16, 16, 12, 8);
    ctx.fillStyle = blush;
    ctx.fillRect(17, 21, 2, 1);
    ctx.fillRect(24, 21, 2, 1);
    // Peaceful closed eye arc
    ctx.fillStyle = INK;
    ctx.fillRect(19, 19, 4, 1);
    ctx.fillRect(18, 20, 1, 1);
    ctx.fillRect(23, 20, 1, 1);
  }

  return c;
}

/** Draws crisp pixel-outlined floating "Zzz" animated bubbles */
export function drawZzzBubble(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#7dd3fc';

  ctx.font = '900 12px "Inter Variable", Inter, system-ui, sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeText('Z', 5, 25);
  ctx.fillText('Z', 5, 25);

  ctx.font = '800 10px "Inter Variable", Inter, system-ui, sans-serif';
  ctx.fillStyle = '#bae6fd';
  ctx.lineWidth = 2.5;
  ctx.strokeText('z', 14, 18);
  ctx.fillText('z', 14, 18);

  ctx.font = '700 8px "Inter Variable", Inter, system-ui, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.lineWidth = 2;
  ctx.strokeText('z', 22, 12);
  ctx.fillText('z', 22, 12);

  return c;
}
