/**
 * Turns the 3D person into pictures the 2D world can play.
 *
 * One sheet holds one clip in the four facings. Sheets are drawn a few frames at a time so the game never
 * stalls, shared by everything that shows the same look, and dropped when nobody uses them any more.
 */
import {
  PERSON_COLORS,
  personKey,
  SWORD_ACTS,
  SWORD_GUARDS,
  type PersonLook,
  type SwordAct,
  type SwordGuard,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import type * as THREE from 'three';
import type * as Anime from './anime3d';
import type { Anime3D, AnimeClip } from './anime3d';
import { propKey, type PersonProp } from './person-prop-key';
import type * as Props from './person-props';

/** World pixels per metre: people stand 63 to 69 px tall. */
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
/** And for one raised by somebody in the air. */
const LEAP: Frame = { w: 176, h: 186, ground: 146 };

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
/** Seconds each blow takes, in step with `tools/anime3d/sword.py`. */
const BLOW_SECONDS: Record<SwordAct, number> = {
  tre1: 0.46,
  tre2: 0.46,
  tre3: 0.68,
  iro1: 0.42,
  iro2: 0.42,
  iro3: 0.56,
  iro4: 0.84,
  cry1: 0.44,
  cry2: 0.44,
  cry3: 0.6,
  cry4: 0.54,
  cry5: 0.92,
  anc1: 0.6,
  anc2: 0.6,
  anc3: 0.66,
  anc4: 0.82,
  anc5: 1.16,
  fla1: 0.44,
  fla2: 0.44,
  fla3: 0.62,
  fla4: 0.5,
  fla5: 0.88,
  fla6: 1.04,
  fla7: 2.4,
  fro1: 0.42,
  fro2: 0.6,
  fro3: 0.44,
  fro4: 0.7,
  fro5: 0.54,
  fro6: 0.8,
  fro7: 1.1,
  fro8: 2.7,
};
/** A quick blow needs every picture; a long one has moments to spare. */
const blowSheet = (act: SwordAct): ClipSheet => {
  const seconds = BLOW_SECONDS[act];
  return {
    frame: seconds > 1.5 ? LEAP : REACH,
    count: seconds > 1.5 ? 22 : Math.round(seconds * 20) + 1,
    seconds,
    loop: false,
    from: `g${act.slice(0, 3)}` as SwordGuard,
  };
};
const each = <K extends string>(names: readonly K[], sheet: (name: K) => ClipSheet) =>
  Object.fromEntries(names.map((name) => [name, sheet(name)])) as Record<K, ClipSheet>;
export const CLIP_SHEETS: Record<Exclude<AnimeClip, 'water' | 'chop'>, ClipSheet> = {
  ...each(SWORD_ACTS, blowSheet),
  ...each(SWORD_GUARDS, () => ({ frame: REACH, count: 6, seconds: 1.8, loop: true })),
  ...each(
    SWORD_GUARDS.map((g) => `${g}_walk` as const),
    () => ({ frame: REACH, count: 8, seconds: 0.72, loop: true }),
  ),
  ...each(
    SWORD_GUARDS.map((g) => `${g}_run` as const),
    () => ({ frame: REACH, count: 8, seconds: 0.54, loop: true }),
  ),
  idle: { frame: BODY, count: 6, seconds: 2.5, loop: true },
  walk: { frame: BODY, count: 8, seconds: 0.72, loop: true },
  run: { frame: BODY, count: 8, seconds: 0.54, loop: true },
  sit: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  ground: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  squat: { frame: BODY, count: 4, seconds: 1.2, loop: true },
  ride: { frame: BODY, count: 1, seconds: 1, loop: true },
  row: { frame: REACH, count: 12, seconds: 1.15, loop: true },
  steer: { frame: BODY, count: 4, seconds: 2.6, loop: true },
  lift: { frame: { ...BODY, h: 117, ground: 108 }, count: 4, seconds: 2, loop: true },
  lift_walk: { frame: { ...BODY, h: 117, ground: 108 }, count: 8, seconds: 0.72, loop: true },
  lift_run: { frame: { ...BODY, h: 117, ground: 108 }, count: 8, seconds: 0.54, loop: true },
  talk: { frame: BODY, count: 8, seconds: 2.9, loop: true },
  cheer: { frame: { ...BODY, w: 98, h: 112, ground: 103 }, count: 10, seconds: 1, loop: true },
  fists: { frame: BODY, count: 6, seconds: 1.6, loop: true },
  fists_walk: { frame: BODY, count: 8, seconds: 0.72, loop: true },
  fists_run: { frame: BODY, count: 8, seconds: 0.54, loop: true },
  jab: { frame: REACH, count: 7, seconds: 0.34, loop: false, from: 'fists' },
  cross: { frame: REACH, count: 7, seconds: 0.38, loop: false, from: 'fists' },
  hook: { frame: REACH, count: 7, seconds: 0.36, loop: false, from: 'fists' },
  smash: { frame: REACH, count: 12, seconds: 0.72, loop: false, from: 'fists' },
  fish_ready: { frame: REACH, count: 2, seconds: 2, loop: true },
  fish_cast: { frame: REACH, count: 12, seconds: 0.9, loop: false, from: 'fish_ready' },
  fish_hold: { frame: REACH, count: 4, seconds: 2, loop: true },
  fish_nibble: { frame: REACH, count: 6, seconds: 0.45, loop: false, from: 'fish_hold' },
  fish_fight: { frame: REACH, count: 8, seconds: 0.9, loop: true },
  fish_bite: { frame: REACH, count: 6, seconds: 0.5, loop: true },
  fish_strike: { frame: REACH, count: 8, seconds: 0.42, loop: false, from: 'fish_bite' },
  fish_reel: { frame: REACH, count: 8, seconds: 0.5, loop: true },
  fish_land: { frame: REACH, count: 8, seconds: 0.62, loop: false, from: 'fish_fight' },
  fish_miss: { frame: REACH, count: 10, seconds: 0.95, loop: false, from: 'fish_fight' },
};
/**
 * How far the line bends the rod, in radians, `u` of the way (0..1) through a clip. Below zero the tip trails
 * behind the hands instead.
 */
export function rodBend(clip: AnimeClip, u: number): number {
  const beat = (n: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n * u);
  const hump = (from: number, to: number) =>
    u > from && u < to ? Math.sin((Math.PI * (u - from)) / (to - from)) : 0;
  switch (clip) {
    case 'fish_cast':
      return 0.06 - 0.75 * hump(0.48, 0.64) + 0.6 * hump(0.62, 0.95);
    case 'fish_nibble':
      return 0.12 + 0.45 * hump(0, 1) * beat(3);
    case 'fish_bite':
      return 0.6 + 0.5 * beat(2);
    case 'fish_strike':
      return 0.6 + 0.9 * hump(0, 0.8) + 0.35 * u;
    case 'fish_fight':
      return 1 + 0.25 * beat(2);
    case 'fish_reel':
      return 0.85 + 0.12 * beat(1);
    case 'fish_land':
      return 0.95 * (1 - u) ** 2;
    case 'fish_miss':
      return u < 0.4 ? -0.6 * Math.cos(u * 24) * (1 - u / 0.4) : 0.05;
    default:
      return 0.1;
  }
}
export type PersonClip = keyof typeof CLIP_SHEETS;

export interface Sheet {
  key: string;
  clip: PersonClip;
  canvas: HTMLCanvasElement;
  /** The part of the frame anything was drawn in, in world pixels; every picture is cut to it. */
  cell: { x: number; y: number; w: number; h: number };
  res: number;
  ready: boolean;
  /** Rod tip or sword point per facing and picture, from the sprite's anchor in world pixels. */
  tips: { x: number; y: number }[][];
  /** Where the blade's edge begins, for a drawn sword. */
  roots: { x: number; y: number }[][];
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
/** Dots per world pixel in a sheet. The town is pixel art; at one dot faces are lost, at two they fit in and read. */
export const PERSON_DOTS = 2;
/** Dots drawn per world pixel before shrinking to that, which is what keeps thin lines whole. */
const FINE = 4;
/** Thickness of the lines inside the figure, in world pixels. */
const INK = 0.3;
/** The line round the figure, one dot wide. */
const EDGE = [42, 30, 48] as const;
/** Colours are rounded to this step, so shading falls into flat patches like the rest of the town. */
const TONE = 12;
/** People kept loaded: about 5 MB each. */
const MAX_PEOPLE = 16;
const MAX_THINGS = 24;
/** Pictures per row, so no sheet grows wider than an old phone can hold. */
const COLUMNS = 8;

/** Asks for a sheet. Smaller `urgent` numbers are drawn first; asking again moves a waiting job forward. */
export function requestSheet(
  look: PersonLook,
  clip: PersonClip,
  props: readonly PersonProp[],
  { res = PERSON_DOTS, urgent = 5 }: { res?: number; urgent?: number } = {},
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
    roots: [],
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
  private readonly things = new Map<string, THREE.Object3D>();

  constructor(
    private readonly T: typeof THREE,
    private readonly anime: typeof Anime,
    private readonly props: typeof Props,
  ) {
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.autoClear = false;
    // Asking after each shader makes the game wait for the graphics card; only worth it while developing.
    this.renderer.debug.checkShaderErrors = false;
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
      // Building the shaders takes the browser up to a second; let it do that beside the game.
      p.play('idle', 0);
      this.scene.add(p.root);
      await this.renderer.compileAsync(this.scene, this.anime.animeCamera(1));
      p.root.removeFromParent();
    }
    this.people.set(key, p);
    while (this.people.size > MAX_PEOPLE) {
      const [old, gone] = this.people.entries().next().value!;
      this.people.delete(old);
      gone.dispose();
    }
    return p;
  }

  /** Things to carry are kept: building one anew makes the graphics card prepare its paint again, which stops the game. */
  private prop(prop: PersonProp): THREE.Object3D {
    const key = propKey([prop]);
    const thing = this.things.get(key) ?? this.props.buildProp(prop);
    this.things.delete(key);
    this.things.set(key, thing);
    while (this.things.size > MAX_THINGS) {
      const [old, gone] = this.things.entries().next().value!;
      this.things.delete(old);
      this.props.disposeProp(gone);
    }
    return thing;
  }

  async draw({ sheet, look, props }: Job): Promise<void> {
    const { frame, count, loop, from } = CLIP_SHEETS[sheet.clip];
    const { res } = sheet;
    const p = await this.person(look);
    const things = props.map((prop) => ({
      prop,
      thing: this.prop(prop),
      where: prop.held ? ('hand' as const) : prop.kind === 'rod' ? ('sling' as const) : ('back' as const),
    }));
    const held = things.find(({ prop }) => prop.held)?.thing;
    const rod = held instanceof this.props.Rod ? held : null;
    const sword = held instanceof this.props.Sword ? held : null;
    p.carry(things);
    this.scene.add(p.root);
    try {
      const [w, h] = [frame.w * res, frame.h * res];
      const [bigW, bigH] = [frame.w * FINE, frame.h * FINE];
      const rows = Math.ceil((count * 4) / COLUMNS);
      const page = new ImageData(COLUMNS * w, rows * h);
      const reading: Promise<void>[] = [];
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
      sheet.roots = [[], [], [], []];
      const seen = (o: THREE.Object3D) => {
        o.getWorldPosition(tip).project(camera);
        return {
          x: (tip.x * frame.w) / 2,
          y: ((1 - tip.y) * frame.h) / 2 - (frame.ground - PERSON_ANCHOR),
        };
      };
      const tip = new this.T.Vector3();
      const turned = new this.T.Quaternion();
      const gap = loop ? long / count : (long * 0.995) / Math.max(1, count - 1);
      let since = performance.now();
      for (let i = 0; i < count; i++) {
        if (i) {
          const parts = Math.max(1, Math.round(gap * 60));
          for (let k = 0; k < parts; k++) p.step(gap / parts);
        }
        if (rod) {
          // The line pulls forward and down, whichever way the hands point the rod.
          p.root.updateMatrixWorld(true);
          const u = i / (loop ? count : Math.max(1, count - 1));
          const pull = tip.set(0, -0.8, 1).applyQuaternion(rod.getWorldQuaternion(turned).invert());
          rod.bend(pull, rodBend(sheet.clip, u));
          rod.crank(sheet.clip === 'fish_reel' ? u : 0);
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
          if (rod) sheet.tips[dir]!.push(seen(rod.tip));
          if (sword) {
            sheet.tips[dir]!.push(seen(sword.tip));
            sheet.roots[dir]!.push(seen(sword.root));
          }
        });
        p.root.rotation.y = 0;
        reading.push(
          this.read(2 * bigW, 2 * bigH).then((big) => {
            for (let dir = 0; dir < 4; dir++) {
              const n = dir * count + i;
              const from = { x: (dir % 2) * bigW, y: dir < 2 ? bigH : 0, width: 2 * bigW };
              const to = { x: (n % COLUMNS) * w, y: Math.floor(n / COLUMNS) * h };
              shrink(big, from, page, to, w, h, FINE / res);
            }
          }),
        );
        // Never more than two moments ahead, or the graphics card falls behind and the game waits for it.
        if (reading.length > 1) {
          await reading.shift();
          since = performance.now();
        }
        // Give the game its turn before a picture would cost it a frame.
        if (performance.now() - since > 6) {
          await breathe();
          since = performance.now();
        }
      }
      await Promise.all(reading);
      toPixelArt(page, w, h);
      cut(page, sheet, frame, count * 4, rows);
    } finally {
      p.root.removeFromParent();
      p.carry([]);
    }
  }

  /**
   * The pixels just drawn, bottom row first. The graphics card hands them over when it gets there; asking for
   * them outright would hold up the whole game until it does, up to a second on a laptop.
   */
  private async read(width: number, height: number): Promise<Uint8Array> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const drawn = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    try {
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 4));
        const state = gl.clientWaitSync(drawn, 0, 0);
        if (gl.isContextLost() || state === gl.WAIT_FAILED) throw new Error('the graphics card let go');
        if (state !== gl.TIMEOUT_EXPIRED) break;
      }
      const pixels = new Uint8Array(width * height * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return pixels;
    } finally {
      gl.deleteSync(drawn);
      gl.deleteBuffer(buffer);
    }
  }
}

/**
 * Averages every `k` × `k` dots of one drawn picture into a dot of the page. The drawing has its rows bottom
 * first and its colours multiplied by their opacity; the page has neither.
 */
export function shrink(
  big: Uint8Array,
  from: { x: number; y: number; width: number },
  page: ImageData,
  to: { x: number; y: number },
  w: number,
  h: number,
  k: number,
): void {
  // Most of a picture is empty; whole dots at a time tell where.
  const dots = new Uint32Array(big.buffer, big.byteOffset, big.byteLength >> 2);
  const { data, width } = page;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let any = 0;
      for (let v = 0; v < k; v++) {
        const row = (from.y + (h - y) * k - 1 - v) * from.width + from.x + x * k;
        for (let u = 0; u < k; u++) any |= dots[row + u]!;
      }
      if (!any) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let v = 0; v < k; v++) {
        let at = ((from.y + (h - y) * k - 1 - v) * from.width + from.x + x * k) * 4;
        for (let u = 0; u < k; u++, at += 4) {
          r += big[at]!;
          g += big[at + 1]!;
          b += big[at + 2]!;
          a += big[at + 3]!;
        }
      }
      if (!a) continue;
      const at = ((to.y + y) * width + to.x + x) * 4;
      data[at] = (r * 255) / a;
      data[at + 1] = (g * 255) / a;
      data[at + 2] = (b * 255) / a;
      data[at + 3] = a / (k * k);
    }
}

/** Hard edges, flat tones and a dark line round every figure. `w` and `h` are one picture's size. */
export function toPixelArt({ data: d, width, height }: ImageData, w: number, h: number): void {
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) {
    const at = i * 4;
    if (d[at + 3]! < 110) {
      d[at + 3] = 0;
      continue;
    }
    solid[i] = 1;
    d[at + 3] = 255;
    for (let k = 0; k < 3; k++) {
      const strong = (d[at + k]! - 128) * 1.1 + 130;
      d[at + k] = Math.round(strong / TONE) * TONE;
    }
  }
  // Only the empty dots next to a filled one matter, so walk the filled ones. Neighbours count only inside the same
  // picture.
  const ink = (i: number) => {
    if (solid[i]) return;
    d[i * 4] = EDGE[0];
    d[i * 4 + 1] = EDGE[1];
    d[i * 4 + 2] = EDGE[2];
    d[i * 4 + 3] = 255;
  };
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i]) continue;
    const x = (i % width) % w;
    const y = Math.floor(i / width) % h;
    if (x > 0) ink(i - 1);
    if (x < w - 1) ink(i + 1);
    if (y > 0) ink(i - width);
    if (y < h - 1) ink(i + width);
  }
}

/** Copies the pictures into the sheet without the empty border they all share. */
function cut(page: ImageData, sheet: Sheet, frame: Frame, pictures: number, rows: number): void {
  const { canvas, res } = sheet;
  const [w, h] = [frame.w * res, frame.h * res];
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  const { width, height } = page;
  const dots = new Uint32Array(page.data.buffer, page.data.byteOffset, width * height);
  for (let y = 0; y < height; y++) {
    const v = y % h;
    for (let i = y * width, x = 0; x < width; i++, x++) {
      // The highest byte is the opacity.
      if (dots[i]! >>> 24 === 0) continue;
      const u = x % w;
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) y0 = v;
      if (v > y1) y1 = v;
    }
  }
  if (x1 < 0) return;
  // Two spare pixels all round, so smooth scaling never picks up a neighbour.
  const x = Math.max(0, Math.floor(x0 / res) - 2);
  const y = Math.max(0, Math.floor(y0 / res) - 2);
  const cell = {
    x,
    y,
    w: Math.min(frame.w, Math.floor(x1 / res) + 3) - x,
    h: Math.min(frame.h, Math.floor(y1 / res) + 3) - y,
  };
  const [cw, ch] = [cell.w * res, cell.h * res];
  canvas.width = COLUMNS * cw;
  canvas.height = rows * ch;
  // Kept in ordinary memory, where the game picks it up without asking the graphics card for it.
  const to = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let n = 0; n < pictures; n++) {
    const [i, j] = [n % COLUMNS, Math.floor(n / COLUMNS)];
    const [sx, sy] = [x * res, y * res];
    // The offset puts the wanted part of the page at this picture's place; only that part is copied.
    to.putImageData(page, i * cw - i * w - sx, j * ch - j * h - sy, i * w + sx, j * h + sy, cw, ch);
  }
  sheet.cell = cell;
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
