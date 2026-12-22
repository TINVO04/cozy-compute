import { PixelGrid } from './pixel';

/** Original, feature-neutral mannequin. No hair, clothing, equipment or intimate anatomy. */
export const BASE_CHARACTER = {
  width: 48,
  height: 64,
  frames: 8,
  feet: { x: 24, y: 61 },
  directions: ['down', 'left', 'right', 'up'],
  actions: ['idle', 'walk', 'wave', 'sitDown', 'sit', 'standUp'],
  fps: { idle: 4, walk: 10, wave: 9, sitDown: 10, sit: 4, standUp: 10 },
} as const;

export const BASE_SKINS = ['#edbf98', '#d8a079', '#b77b56', '#80543e', '#543c32'] as const;
export type BaseDirection = (typeof BASE_CHARACTER.directions)[number];
export type BaseAction = (typeof BASE_CHARACTER.actions)[number];
export type BaseView = 'shaded' | 'structure' | 'silhouette';
type Point = readonly [number, number];
type Part = 'main' | 'joint' | 'detail';
const PART_COLORS: Record<Part, string> = { main: '#6ebfc7', joint: '#edb85e', detail: '#cf96d9' };
const EASE = [0, 0.05, 0.16, 0.34, 0.58, 0.79, 0.94, 1];

function mix(a: string, b: string, t: number): string {
  const color = (hex: string, shift: number) => (Number.parseInt(hex.slice(1), 16) >> shift) & 255;
  return (
    '#' +
    [16, 8, 0]
      .map((s) =>
        Math.round(color(a, s) * (1 - t) + color(b, s) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function baseActionLoops(action: BaseAction): boolean {
  return action === 'idle' || action === 'walk' || action === 'sit';
}

/** Shared playback for both previews: one-shots settle into their destination pose. */
export function baseAnimationAt(
  action: BaseAction,
  elapsedMs: number,
): { action: BaseAction; frame: number } {
  const elapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const frame = Math.floor((elapsed * BASE_CHARACTER.fps[action]) / 1000);
  if (baseActionLoops(action)) return { action, frame: frame % BASE_CHARACTER.frames };
  if (frame < BASE_CHARACTER.frames) return { action, frame };
  const next = action === 'sitDown' ? 'sit' : 'idle';
  return baseAnimationAt(next, elapsed - (BASE_CHARACTER.frames * 1000) / BASE_CHARACTER.fps[action]);
}

/** Separate major masses, articulated joints and small details, all on an integer grid. */
export function drawBaseCharacter(
  direction: BaseDirection = 'down',
  action: BaseAction = 'idle',
  frame = 0,
  skin: string = BASE_SKINS[0],
  view: BaseView = 'shaded',
): PixelGrid {
  if (direction === 'right') return drawBaseCharacter('left', action, frame, skin, view).mirror();
  const g = new PixelGrid(BASE_CHARACTER.width, BASE_CHARACTER.height);
  const f = ((Math.floor(Number.isFinite(frame) ? frame : 0) % 8) + 8) % 8;
  const side = direction === 'left';
  const back = direction === 'up';
  const shadow = mix(skin, '#694b62', 0.32);
  const deep = mix(skin, '#473443', 0.57);
  const light = mix(skin, '#fff0cf', 0.37);
  const edge = mix(skin, '#352b3b', 0.72);
  const eye = '#35303e';
  const blush = mix(skin, '#cd7b79', 0.25);
  const seated =
    action === 'sit' ? 1 : action === 'sitDown' ? EASE[f]! : action === 'standUp' ? EASE[7 - f]! : 0;
  const drop = Math.round(seated * 12);
  const walking = action === 'walk';
  const stride = walking ? [0, 3, 5, 3, 0, -3, -5, -3][f]! : 0;
  const bob = walking ? [0, 1, 0, -1, 0, 1, 0, -1][f]! : 0;
  const breathe = (action === 'idle' || action === 'sit') && f >= 3 && f <= 5 ? -1 : 0;
  const dy = drop + bob;
  const headY = dy + breathe;
  const lean = side ? Math.round(seated * 2) : 0;
  const lerp = (a: number, b: number) => Math.round(a + (b - a) * seated);
  const mapped = (c: string, part: Part) => (view === 'structure' ? PART_COLORS[part] : c);

  // Structural boundaries are diagnostic only. Skin is composited continuously before outlining.
  const part = (kind: Part, paint: (p: PixelGrid) => void, _far = false) => {
    const p = new PixelGrid(g.w, g.h);
    paint(p);
    if (view === 'structure')
      for (let i = 0; i < p.px.length; i++) if (p.px[i]) p.px[i] = mapped(p.px[i]!, kind);
    if (view === 'structure') p.outline('#263949');
    for (let i = 0; i < p.px.length; i++) if (p.px[i]) g.px[i] = p.px[i]!;
  };
  const polygon = (p: PixelGrid, points: readonly Point[], color: string) => {
    for (let y = 0; y < p.h; y++) {
      const crossings: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i]!;
        const [x2, y2] = points[(i + 1) % points.length]!;
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y))
          crossings.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const left = Math.ceil(crossings[i]!);
        p.rect(left, y, Math.floor(crossings[i + 1]!) - left + 1, 1, color);
      }
    }
  };
  const segment = (a: Point, b: Point, radius: number, far = false) => {
    part(
      'main',
      (p) => {
        const dx = b[0] - a[0],
          dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * radius,
          ny = (dx / len) * radius;
        polygon(
          p,
          [
            [a[0] + nx, a[1] + ny],
            [b[0] + nx * 0.75, b[1] + ny * 0.75],
            [b[0] - nx * 0.75, b[1] - ny * 0.75],
            [a[0] - nx, a[1] - ny],
          ],
          far ? shadow : skin,
        );
        p.circle(a[0], a[1], radius, far ? shadow : skin);
        p.circle(b[0], b[1], radius * 0.75, far ? shadow : skin);
        p.line(a[0] - 1, a[1], b[0] - 1, b[1], far ? skin : light);
      },
      far,
    );
  };
  const joint = (point: Point, radius: number, far = false) =>
    part(
      'joint',
      (p) => {
        p.circle(point[0], point[1], radius, far ? shadow : skin);
        // Do not draw a bright ring on joints: that makes a person look like a wooden doll.
      },
      far,
    );

  const leg = (far: boolean) => {
    const x = side ? (far ? 26 : 23) : far ? 19 : 28;
    const step = far ? stride : -stride;
    const hip: Point = [side ? x + Math.round(seated * 3) : x, 42 + dy];
    const knee: Point = [
      side ? lerp(x + Math.round(step / 2), far ? 17 : 14) : lerp(x, far ? 14 : 33),
      lerp(51 - Math.max(0, step) / 2, 51),
    ];
    const ankle: Point = [
      side ? lerp(x + step, far ? 16 : 12) : lerp(x, far ? 15 : 32),
      58 - (walking && step < 0 ? 2 : 0),
    ];
    segment(hip, knee, 3.1, far);
    segment(knee, ankle, 2.3, far);
    joint(knee, 2.6, far);
    joint(ankle, 1.5, far);
    part(
      'detail',
      (p) => {
        const [fx, fy] = ankle;
        polygon(
          p,
          [
            [fx - 2, fy - 1],
            [fx + 2, fy - 1],
            [fx + 3, fy + 1],
            [fx + 2, fy + 2],
            [fx - (side ? 5 : 3), fy + 2],
            [fx - (side ? 5 : 3), fy + 1],
          ],
          far ? shadow : skin,
        );
        p.line(fx - 2, fy, fx + 1, fy, far ? skin : light);
        p.set(fx - (side ? 4 : 2), fy + 1, shadow);
      },
      far,
    );
  };
  const arm = (far: boolean) => {
    const x = side ? (far ? 26 : 22) : far ? 15 : 32;
    const swing = far ? -stride : stride;
    const shoulder: Point = [x - lean, 29 + dy + breathe];
    let elbow: Point = [side ? x + Math.round(swing / 2) : x + (far ? -2 : 2), 36 + dy];
    let wrist: Point = [side ? x + swing : x + (far ? -2 : 2), 43 + dy + (side ? 0 : Math.round(swing / 2))];
    if (seated > 0) {
      elbow = [lerp(elbow[0], side ? 19 : far ? 12 : 35), lerp(elbow[1], 47)];
      wrist = [lerp(wrist[0], side ? 14 : far ? 15 : 32), lerp(wrist[1], 50)];
    }
    if (action === 'wave' && !far) {
      const lift = [0, 0.4, 0.8, 1, 1, 1, 0.6, 0][f]!;
      const tilt = [0, 0, 0, -2, 2, -2, 0, 0][f]!;
      elbow = [Math.round(elbow[0] + (side ? -7 : 4) * lift), Math.round(elbow[1] - 5 * lift)];
      wrist = [Math.round(wrist[0] + (side ? -10 : 6) * lift) + tilt, Math.round(wrist[1] - 24 * lift)];
    }
    segment(shoulder, elbow, 2.5, far);
    segment(elbow, wrist, 1.8, far);
    joint(shoulder, 2.5, far);
    joint(elbow, 2.2, far);
    joint(wrist, 1.5, far);
    part(
      'detail',
      (p) => {
        const [x, y] = wrist;
        p.ellipse(x, y + 1, 2, 2.5, far ? shadow : skin);
        p.line(x - 1, y, x - 1, y + 2, far ? skin : light);
        p.set(x + 1, y + 2, shadow);
        p.set(x + (far ? 2 : -2), y, far ? shadow : skin);
      },
      far,
    );
  };

  leg(true);
  if (side || back) arm(true);
  leg(false);
  // Pelvis/waist link; neutral rounded volume, without anatomy markings.
  part('joint', (p) => {
    p.ellipse(23.5 + (side ? Math.round(seated * 3) : 0), 42 + dy, side ? 5 : 7, 4, skin);
    p.set(28, 43 + dy, shadow);
  });
  part('main', (p) => {
    const points: Point[] = side
      ? [
          [21 - lean, 26 + dy],
          [26 - lean, 26 + dy],
          [29, 30 + dy],
          [28, 35 + dy],
          [28, 41 + dy],
          [21, 43 + dy],
          [19, 39 + dy],
          [19 - lean, 31 + dy],
        ]
      : [
          [19, 26 + dy],
          [28, 26 + dy],
          [31, 29 + dy],
          [30, 34 + dy],
          [28, 39 + dy],
          [29, 42 + dy],
          [18, 42 + dy],
          [19, 38 + dy],
          [17, 33 + dy],
          [16, 29 + dy],
        ];
    polygon(p, points, skin);
    p.line(side ? 27 : 29, 30 + dy, side ? 27 : 27, 40 + dy, shadow);
    p.line(side ? 21 : 19, 29 + dy, side ? 21 : 20, 34 + dy, light);
    if (!back) p.line(22 - lean, 28 + dy, 25 - lean, 28 + dy, light);
    else p.line(24, 29 + dy, 24, 35 + dy, shadow);
  });
  if (!side && !back) arm(true);
  arm(false);
  // Neck connects beneath the jaw rather than attaching the head directly to the shoulders.
  part('joint', (p) => {
    p.rect(21 - lean, 22 + headY, 5, 5, skin);
    p.rect(22 - lean, 23 + headY, 4, 1, shadow);
    p.set(21 - lean, 26 + headY, light);
  });
  part('main', (p) => {
    const hx = -lean;
    const points: Point[] = side
      ? [
          [20, 5],
          [26, 5],
          [30, 7],
          [32, 11],
          [32, 17],
          [29, 21],
          [26, 24],
          [21, 24],
          [18, 22],
          [17, 18],
          [15, 17],
          [16, 15],
          [17, 13],
          [17, 9],
        ]
      : [
          [20, 5],
          [27, 5],
          [31, 7],
          [33, 10],
          [33, 17],
          [31, 21],
          [28, 24],
          [20, 24],
          [17, 22],
          [14, 18],
          [14, 11],
          [16, 8],
        ];
    polygon(
      p,
      points.map(([x, y]) => [x + hx, y + headY] as Point),
      skin,
    );
    polygon(
      p,
      [
        [27 + hx, 7 + headY],
        [31 + hx, 10 + headY],
        [31 + hx, 17 + headY],
        [28 + hx, 22 + headY],
        [21 + hx, 23 + headY],
        [28 + hx, 23 + headY],
        [32 + hx, 19 + headY],
        [33 + hx, 11 + headY],
      ],
      shadow,
    );
    polygon(
      p,
      [
        [19 + hx, 8 + headY],
        [22 + hx, 6 + headY],
        [26 + hx, 6 + headY],
        [28 + hx, 8 + headY],
        [25 + hx, 10 + headY],
        [19 + hx, 11 + headY],
        [17 + hx, 13 + headY],
        [17 + hx, 10 + headY],
      ],
      light,
    );
    p.line(21 + hx, 7 + headY, 24 + hx, 7 + headY, light);
  });
  part('detail', (p) => {
    const ears = side ? [29 - lean] : [14, 33];
    for (const x of ears) {
      p.ellipse(x, 17 + headY, 1.5, 2.5, skin);
      p.set(x, 17 + headY, shadow);
      p.set(x, 16 + headY, light);
    }
  });
  if (!back) {
    // Small facial clusters are kept inside the head, not individually outlined.
    const color = (c: string) => mapped(c, 'detail');
    const blink = (action === 'idle' || action === 'sit') && f === 6;
    for (const x of side ? [18 - lean] : [18, 27]) {
      g.line(x - 1, 13 + headY, x + 1, 13 + headY, color(shadow));
      if (blink) g.line(x - 1, 16 + headY, x + 1, 16 + headY, color(eye));
      else {
        g.rect(x - 1, 15 + headY, 3, 3, color('#fff2dd'));
        g.rect(x, 15 + headY, 2, 3, color(eye));
        g.set(x, 15 + headY, color('#fff8ed'));
      }
      g.line(x - 1, 19 + headY, x + 1, 19 + headY, color(blush));
    }
    g.set(side ? 16 - lean : 23, 18 + headY, color(light));
    g.set(side ? 17 - lean : 24, 19 + headY, color(shadow));
    g.line(side ? 18 - lean : 23, 21 + headY, side ? 19 - lean : 24, 21 + headY, color(shadow));
  }
  if (view !== 'structure') {
    g.outline(edge);
    for (let y = 1; y < g.h - 1; y++)
      for (let x = 1; x < g.w - 1; x++) {
        if (g.get(x, y) === edge && !g.get(x, y - 1) && g.get(x, y + 1)) g.set(x, y, deep);
      }
  }
  if (view === 'silhouette') for (let i = 0; i < g.px.length; i++) if (g.px[i]) g.px[i] = '#c6e7dd';
  return g;
}

export function baseCharacterManifest() {
  const { width, height, frames, directions, actions, feet, fps } = BASE_CHARACTER;
  return {
    image: 'base-character.png',
    frameWidth: width,
    frameHeight: height,
    sheetWidth: width * frames,
    sheetHeight: height * directions.length * actions.length,
    anchor: feet,
    animations: Object.fromEntries(
      actions.flatMap((action, a) =>
        directions.map((direction, d) => [
          `${action}-${direction}`,
          {
            fps: fps[action],
            loop: baseActionLoops(action),
            next:
              action === 'sitDown'
                ? `sit-${direction}`
                : action === 'standUp' || action === 'wave'
                  ? `idle-${direction}`
                  : null,
            frames: Array.from({ length: frames }, (_, frame) => ({
              index: (a * directions.length + d) * frames + frame,
              x: frame * width,
              y: (a * directions.length + d) * height,
              width,
              height,
            })),
          },
        ]),
      ),
    ),
  };
}

export function baseCharacterSheet(skin: string = BASE_SKINS[0]): HTMLCanvasElement {
  const manifest = baseCharacterManifest();
  const canvas = document.createElement('canvas');
  canvas.width = manifest.sheetWidth;
  canvas.height = manifest.sheetHeight;
  const ctx = canvas.getContext('2d')!;
  BASE_CHARACTER.actions.forEach((action, a) =>
    BASE_CHARACTER.directions.forEach((direction, d) => {
      for (let f = 0; f < BASE_CHARACTER.frames; f++)
        drawBaseCharacter(direction, action, f, skin).drawTo(
          ctx,
          f * BASE_CHARACTER.width,
          (a * BASE_CHARACTER.directions.length + d) * BASE_CHARACTER.height,
          1,
        );
    }),
  );
  return canvas;
}
