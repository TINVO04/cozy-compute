/**
 * Turns the 3D person into pictures the 2D world can play.
 *
 * One sheet holds one clip in the four facings. Sheets are drawn a few frames at a time so the game never
 * stalls, shared by everything that shows the same look, and dropped when nobody uses them any more.
 */
import { PERSON_COLORS, personKey, type PersonLook } from '@cozy/game-data';
import type Phaser from 'phaser';
import type * as THREE from 'three';
import type * as Anime from './anime3d';
import type { Anime3D, AnimeClip } from './anime3d';
import { propKey, type PersonProp } from './person-prop-key';
import type * as Props from './person-props';

/** World pixels per metre: a 1.65 m person stands 67 px tall. */
export const PERSON_SCALE = 40;
/** Height of the sprite's anchor above the ground, in world pixels. */
export const PERSON_ANCHOR = 48;
export type PersonDir = 0 | 1 | 2 | 3;

interface Frame {
  w: number;
  h: number;
  /** Row of the ground, from the top. */
  ground: number;
}
const BODY: Frame = { w: 78, h: 98, ground: 89 };
/** Room for a drawn blade or a rod. */
const REACH: Frame = { w: 166, h: 160, ground: 117 };

export interface ClipSheet {
  frame: Frame;
  /** Pictures per facing. */
  count: number;
  /** Seconds one pass takes in the game; the clip is played faster or slower to fit. */
  seconds: number;
  loop: boolean;
  /** The pose a one-shot starts from, so hair and skirt are already hanging right. */
  from?: AnimeClip;
}
export const CLIP_SHEETS: Record<Exclude<AnimeClip, 'water' | 'chop'>, ClipSheet> = {
  idle: { frame: BODY, count: 6, seconds: 2.5, loop: true },
  walk: { frame: BODY, count: 8, seconds: 0.72, loop: true },
  run: { frame: BODY, count: 8, seconds: 0.54, loop: true },
  sit: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  ground: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  squat: { frame: BODY, count: 4, seconds: 1.2, loop: true },
  ride: { frame: BODY, count: 1, seconds: 1, loop: true },
  lift: { frame: { ...BODY, h: 117, ground: 108 }, count: 4, seconds: 2, loop: true },
  lift_walk: { frame: { ...BODY, h: 117, ground: 108 }, count: 8, seconds: 0.72, loop: true },
  lift_run: { frame: { ...BODY, h: 117, ground: 108 }, count: 8, seconds: 0.54, loop: true },
  talk: { frame: BODY, count: 8, seconds: 2.9, loop: true },
  cheer: { frame: { ...BODY, w: 98, h: 112, ground: 103 }, count: 10, seconds: 1, loop: true },
  guard: { frame: REACH, count: 6, seconds: 1.7, loop: true },
  slash1: { frame: REACH, count: 8, seconds: 0.36, loop: false, from: 'guard' },
  slash2: { frame: REACH, count: 8, seconds: 0.4, loop: false, from: 'guard' },
  slash3: { frame: REACH, count: 12, seconds: 0.72, loop: false, from: 'guard' },
  slash4: { frame: REACH, count: 12, seconds: 0.72, loop: false, from: 'guard' },
  jab: { frame: REACH, count: 7, seconds: 0.34, loop: false, from: 'guard' },
  cross: { frame: REACH, count: 7, seconds: 0.38, loop: false, from: 'guard' },
  hook: { frame: REACH, count: 7, seconds: 0.36, loop: false, from: 'guard' },
  smash: { frame: REACH, count: 12, seconds: 0.72, loop: false, from: 'guard' },
  fish_ready: { frame: REACH, count: 2, seconds: 2, loop: true },
  fish_cast: { frame: REACH, count: 12, seconds: 0.9, loop: false, from: 'fish_ready' },
  fish_hold: { frame: REACH, count: 4, seconds: 2, loop: true },
  fish_nibble: { frame: REACH, count: 6, seconds: 0.45, loop: false, from: 'fish_hold' },
  fish_fight: { frame: REACH, count: 8, seconds: 0.9, loop: true },
  fish_reel: { frame: REACH, count: 6, seconds: 0.55, loop: true },
};
export type PersonClip = keyof typeof CLIP_SHEETS;

export interface Sheet {
  key: string;
  clip: PersonClip;
  canvas: HTMLCanvasElement;
  /** The part of the frame anything was drawn in, in world pixels; every picture is cut to it. */
  cell: { x: number; y: number; w: number; h: number };
  res: number;
  ready: boolean;
  /** Rod tip per facing and picture, from the sprite's anchor in world pixels. */
  tips: { x: number; y: number }[][];
  whenReady: Promise<boolean>;
}

export const sheetKey = (
  look: PersonLook,
  clip: PersonClip,
  props: readonly PersonProp[],
  res: number,
): string => `person:${personKey(look)}#${propKey(props)}#${clip}@${res}`;

interface Job {
  sheet: Sheet;
  look: PersonLook;
  props: readonly PersonProp[];
  urgent: number;
  done: (ok: boolean) => void;
}
const sheets = new Map<string, Sheet>();
const queue: Job[] = [];
let working = false;
/** Ready sheets nobody shows are kept for whoever walks back in, up to this many dots (about 100 MB). */
const MAX_IDLE_DOTS = 25_000_000;
/** Dots drawn per world pixel before shrinking to the sheet's own size, which is what keeps thin lines whole. */
const FINE = 6;
/** Thickness of the ink line, in world pixels. */
const INK = 0.45;
/** People kept loaded: about 5 MB each. */
const MAX_PEOPLE = 16;
/** Pictures per row, so no sheet grows wider than an old phone can hold. */
const COLUMNS = 8;

/** Asks for a sheet. Smaller `urgent` numbers are drawn first; asking again moves a waiting job forward. */
export function requestSheet(
  look: PersonLook,
  clip: PersonClip,
  props: readonly PersonProp[],
  { res = 3, urgent = 5 }: { res?: number; urgent?: number } = {},
): Sheet {
  const key = sheetKey(look, clip, props, res);
  const known = sheets.get(key);
  if (known) {
    sheets.delete(key);
    sheets.set(key, known);
    const waiting = queue.find((j) => j.sheet === known);
    if (waiting) waiting.urgent = Math.min(waiting.urgent, urgent);
    return known;
  }
  const { frame } = CLIP_SHEETS[clip];
  let done!: Job['done'];
  const sheet: Sheet = {
    key,
    clip,
    canvas: document.createElement('canvas'),
    cell: { x: 0, y: 0, w: frame.w, h: frame.h },
    res,
    ready: false,
    tips: [],
    whenReady: new Promise((resolve) => (done = resolve)),
  };
  sheets.set(key, sheet);
  queue.push({ sheet, look, props, urgent, done });
  void work();
  return sheet;
}

/** Drops waiting work and old pictures nobody asked for lately. `inUse` keeps what is on screen. */
export function forgetSheets(inUse: (key: string) => boolean): void {
  let dots = 0;
  // Newest first: the oldest ones are the ones that no longer fit.
  for (const s of [...sheets.values()].reverse()) {
    if (!s.ready || inUse(s.key)) continue;
    dots += s.canvas.width * s.canvas.height;
    if (dots > MAX_IDLE_DOTS) sheets.delete(s.key);
  }
}

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (queue.length) {
      // Among equals, those who are loaded already go first.
      const rank = (j: Job) => j.urgent * 2 + (drawn?.knows(j.look) ? 0 : 1);
      queue.sort((a, b) => rank(a) - rank(b));
      const job = queue.shift()!;
      let ok = false;
      try {
        await (await studio()).draw(job);
        ok = job.sheet.ready = true;
      } catch (error) {
        console.warn('[person] could not draw', job.sheet.key, error);
        // Forget it, so the next look at this person tries again.
        sheets.delete(job.sheet.key);
      }
      job.done(ok);
    }
  } finally {
    working = false;
  }
}

/** 3D lives in its own chunk and only loads when the first person has to be drawn. */
let opened: Promise<Studio> | null = null;
let drawn: Studio | null = null;
const studio = () =>
  (opened ??= Promise.all([import('three'), import('./anime3d'), import('./person-props')])
    .then(([T, anime, props]) => (drawn = new Studio(T, anime, props)))
    .catch((error: unknown) => {
      opened = null;
      throw error;
    }));

class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  /** The last people drawn, kept posed and ready for their next clip. */
  private readonly people = new Map<string, Anime3D>();
  /** All pictures of the sheet at their final size, before the empty border is cut off. */
  private readonly page = document.createElement('canvas').getContext('2d')!;
  /** A small copy of the page, only to see where anything was drawn. */
  private readonly look = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

  constructor(
    private readonly T: typeof THREE,
    private readonly anime: typeof Anime,
    private readonly props: typeof Props,
  ) {
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setScissorTest(true);
    this.scene = new T.Scene();
    this.scene.add(anime.animeLights());
  }

  knows(look: PersonLook): boolean {
    return this.people.has(personKey(look));
  }

  private async person(look: PersonLook): Promise<Anime3D> {
    const key = personKey(look);
    let p = this.people.get(key);
    if (p) this.people.delete(key);
    else {
      p = await this.anime.loadAnime3D({ ...look, texture: 256 });
      for (const what of ['hair', 'eyes', 'skin'] as const) {
        const i = look.colors[what];
        p.tint(what, i === null ? null : PERSON_COLORS[what][i]!);
      }
      p.shapeFace(look.face);
    }
    this.people.set(key, p);
    while (this.people.size > MAX_PEOPLE) {
      const [old, gone] = this.people.entries().next().value!;
      this.people.delete(old);
      gone.dispose();
    }
    return p;
  }

  async draw({ sheet, look, props }: Job): Promise<void> {
    const { frame, count, loop, from } = CLIP_SHEETS[sheet.clip];
    const { res } = sheet;
    const p = await this.person(look);
    const things = props.map((prop) => ({
      prop,
      thing: this.props.buildProp(prop),
      where: prop.held ? ('hand' as const) : prop.kind === 'rod' ? ('sling' as const) : ('back' as const),
    }));
    const rod = things.find(({ prop }) => prop.kind === 'rod' && prop.held)?.thing;
    p.carry(things);
    this.scene.add(p.root);
    try {
      const [w, h] = [frame.w * res, frame.h * res];
      const [bigW, bigH] = [frame.w * FINE, frame.h * FINE];
      const rows = Math.ceil((count * 4) / COLUMNS);
      const { page } = this;
      page.canvas.width = COLUMNS * w;
      page.canvas.height = rows * h;
      page.imageSmoothingQuality = 'high';
      // The four facings of one moment share the drawing surface, two by two.
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(2 * bigW, 2 * bigH, false);
      p.outline(INK / frame.h);
      const height = frame.h / PERSON_SCALE;
      const camera = this.anime.animeCamera(
        frame.w / frame.h,
        height,
        (frame.ground - frame.h / 2) / PERSON_SCALE,
      );
      camera.updateMatrixWorld();
      const long = p.length(sheet.clip);
      p.root.rotation.y = 0;
      const settle = (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 60) p.step(1 / 60);
      };
      p.play(from ?? sheet.clip, 0);
      settle(from ? 0.5 : Math.max(0.8, long));
      // From here time is counted from the first picture.
      p.play('idle', 0);
      p.play(sheet.clip, 0);
      p.step(0);
      sheet.tips = [[], [], [], []];
      const tip = new this.T.Vector3();
      const gap = loop ? long / count : (long * 0.995) / Math.max(1, count - 1);
      let since = performance.now();
      for (let i = 0; i < count; i++) {
        if (i) {
          const parts = Math.max(1, Math.round(gap * 60));
          for (let k = 0; k < parts; k++) p.step(gap / parts);
        }
        this.renderer.setScissor(0, 0, 2 * bigW, 2 * bigH);
        this.renderer.clear();
        this.anime.ANIME_YAW.forEach((yaw, dir) => {
          p.root.rotation.y = yaw;
          p.root.updateMatrixWorld(true);
          const at = [(dir % 2) * bigW, dir < 2 ? bigH : 0] as const;
          this.renderer.setViewport(...at, bigW, bigH);
          this.renderer.setScissor(...at, bigW, bigH);
          this.renderer.render(this.scene, camera);
          if (rod) {
            tip.set(0, this.props.ROD_LENGTH, 0).applyMatrix4(rod.matrixWorld).project(camera);
            sheet.tips[dir]!.push({
              x: (tip.x * frame.w) / 2,
              y: ((1 - tip.y) * frame.h) / 2 - (frame.ground - PERSON_ANCHOR),
            });
          }
        });
        p.root.rotation.y = 0;
        for (let dir = 0; dir < 4; dir++) {
          const n = dir * count + i;
          const [x, y] = [(dir % 2) * bigW, dir < 2 ? 0 : bigH];
          const to = [(n % COLUMNS) * w, Math.floor(n / COLUMNS) * h] as const;
          page.drawImage(this.renderer.domElement, x, y, bigW, bigH, ...to, w, h);
        }
        // Give the game its turn before a picture would cost it a frame.
        if (performance.now() - since > 6) {
          await breathe();
          since = performance.now();
        }
      }
      this.cut(sheet, frame, count * 4, rows);
    } finally {
      p.root.removeFromParent();
      p.carry([]);
      for (const { thing } of things) this.props.disposeProp(thing);
    }
  }

  /** Copies the pictures into the sheet without the empty border they all share. */
  private cut(sheet: Sheet, frame: Frame, pictures: number, rows: number): void {
    const { look, page } = this;
    const [W, H] = [COLUMNS * frame.w, rows * frame.h];
    look.canvas.width = W;
    look.canvas.height = H;
    look.drawImage(page.canvas, 0, 0, W, H);
    const { data } = look.getImageData(0, 0, W, H);
    let [x0, y0, x1, y1] = [frame.w, frame.h, 0, 0];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!data[(y * W + x) * 4 + 3]) continue;
        const [u, v] = [x % frame.w, y % frame.h];
        if (u < x0) x0 = u;
        if (u > x1) x1 = u;
        if (v < y0) y0 = v;
        if (v > y1) y1 = v;
      }
    if (x1 < x0) return;
    // Two spare pixels all round, so smooth scaling never picks up a neighbour.
    const x = Math.max(0, x0 - 2);
    const y = Math.max(0, y0 - 2);
    const cell = { x, y, w: Math.min(frame.w, x1 + 3) - x, h: Math.min(frame.h, y1 + 3) - y };
    const { canvas, res } = sheet;
    canvas.width = COLUMNS * cell.w * res;
    canvas.height = rows * cell.h * res;
    const to = canvas.getContext('2d')!;
    const [w, h] = [cell.w * res, cell.h * res];
    for (let n = 0; n < pictures; n++) {
      const [i, j] = [n % COLUMNS, Math.floor(n / COLUMNS)];
      const [sx, sy] = [(i * frame.w + x) * res, (j * frame.h + y) * res];
      to.drawImage(page.canvas, sx, sy, w, h, i * w, j * h, w, h);
    }
    sheet.cell = cell;
  }
}

const users = new WeakMap<Phaser.Textures.TextureManager, Map<string, number>>();
const countsOf = (scene: Phaser.Scene) => {
  let counts = users.get(scene.textures);
  if (!counts) users.set(scene.textures, (counts = new Map()));
  return counts;
};
const live = new Set<Map<string, number>>();

/** Puts a finished sheet into this game's texture manager, with its frames and animations. */
export function showSheet(scene: Phaser.Scene, sheet: Sheet): void {
  const counts = countsOf(scene);
  live.add(counts);
  counts.set(sheet.key, (counts.get(sheet.key) ?? 0) + 1);
  if (scene.textures.exists(sheet.key)) return;
  const { frame, count, seconds, loop } = CLIP_SHEETS[sheet.clip];
  const texture = scene.textures.addCanvas(sheet.key, sheet.canvas)!;
  // The world is pixel art, the people are not: let them scale smoothly (0 is Phaser's LINEAR).
  texture.setFilter(0);
  const { cell } = sheet;
  const [w, h] = [cell.w * sheet.res, cell.h * sheet.res];
  for (let dir = 0; dir < 4; dir++) {
    for (let i = 0; i < count; i++) {
      const n = dir * count + i;
      const f = texture.add(n, 0, (n % COLUMNS) * w, Math.floor(n / COLUMNS) * h, w, h)!;
      f.customPivot = true;
      f.pivotX = (frame.w / 2 - cell.x) / cell.w;
      f.pivotY = (frame.ground - PERSON_ANCHOR - cell.y) / cell.h;
    }
    scene.anims.create({
      key: `${sheet.key}:${dir}`,
      frames: Array.from({ length: count }, (_, i) => ({ key: sheet.key, frame: dir * count + i })),
      duration: seconds * 1000,
      repeat: loop ? -1 : 0,
    });
  }
}

/** Says goodbye to a sheet; its texture goes once nobody in this game shows it for a while. */
export function leaveSheet(scene: Phaser.Scene, key: string): void {
  const counts = countsOf(scene);
  const left = (counts.get(key) ?? 1) - 1;
  counts.set(key, left);
  if (left > 0) return;
  const { textures, anims } = scene;
  setTimeout(() => {
    if ((counts.get(key) ?? 0) > 0) return;
    counts.delete(key);
    for (let dir = 0; dir < 4; dir++) anims.remove?.(`${key}:${dir}`);
    if (textures.exists?.(key)) textures.remove(key);
    forgetSheets((k) => [...live].some((c) => (c.get(k) ?? 0) > 0));
  }, 15_000);
}
