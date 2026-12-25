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
import blows from './blows.json';
import { propKey, type PersonProp } from './person-prop-key';
import type * as Props from './person-props';
import { FINE, MOMENTS, pick, SheetPress, type Piece } from './sheet-press';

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
/** And for one raised as high as it goes. */
const LEAP: Frame = { w: 176, h: 186, ground: 146 };

export interface ClipSheet {
  frame: Frame;
  /** Pictures per facing. */
  count: number;
  /** Seconds one pass takes in the game; the clip is played faster or slower to fit. */
  seconds: number;
  loop: boolean;
  /** Which moments are drawn, 0 to 1, when they are not evenly spread. */
  at?: readonly number[];
  /** The pose a one-shot starts from, so hair and skirt are already hanging right. */
  from?: AnimeClip;
}
/** How long each blow takes, from when the next may take over, and which moments of it are drawn. Made by `tools/anime3d`. */
export const BLOWS: Record<SwordAct, { seconds: number; link: number; hits: number[]; at: number[] }> = blows;
/** Thrusts at the full stretch of an arm go further out to the sides than any cut. */
const FAR = 216;
const blowSheet = (act: SwordAct): ClipSheet => {
  const { seconds, at } = BLOWS[act];
  const frame = seconds > 2 ? LEAP : REACH;
  return {
    frame: /^(thu|fro)/.test(act) ? { ...frame, w: FAR } : frame,
    count: at.length,
    at,
    seconds,
    loop: false,
    from: `g${act.slice(0, 3)}` as SwordGuard,
  };
};
/** Seconds two steps take, walking and running: every sword has its own pace. In step with `GAITS` in `tools/anime3d`. */
const STEPS: Record<SwordGuard, readonly [walk: number, run: number]> = {
  gtre: [0.84, 0.62],
  giro: [0.86, 0.62],
  gcry: [0.88, 0.6],
  ganc: [1.02, 0.72],
  gfla: [0.92, 0.6],
  gfro: [0.9, 0.6],
  gthu: [0.9, 0.62],
  griu: [1, 0.68],
  gdao: [0.84, 0.56],
  gkhi: [0.9, 0.6],
  gtru: [0.98, 0.6],
  gcun: [0.88, 0.58],
};
const guardOf = (clip: string) => clip.split('_')[0] as SwordGuard;
const each = <K extends string>(names: readonly K[], sheet: (name: K) => ClipSheet) =>
  Object.fromEntries(names.map((name) => [name, sheet(name)])) as Record<K, ClipSheet>;
export const CLIP_SHEETS: Record<Exclude<AnimeClip, 'water' | 'chop'>, ClipSheet> = {
  ...each(SWORD_ACTS, blowSheet),
  ...each(SWORD_GUARDS, () => ({ frame: REACH, count: 6, seconds: 1.8, loop: true })),
  ...each(
    SWORD_GUARDS.map((g) => `${g}_walk` as const),
    (name) => ({ frame: REACH, count: 10, seconds: STEPS[guardOf(name)][0], loop: true }),
  ),
  ...each(
    SWORD_GUARDS.map((g) => `${g}_run` as const),
    (name) => ({ frame: REACH, count: 10, seconds: STEPS[guardOf(name)][1], loop: true }),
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
  /** The same for the blade in the left hand; empty when there is none. */
  offTips: { x: number; y: number }[][];
  offRoots: { x: number; y: number }[][];
  whenReady: Promise<boolean>;
}

export const sheetKey = (
  look: PersonLook,
  clip: PersonClip,
  props: readonly PersonProp[],
  res: number,
): string => `person:${personKey(look)}#${propKey(props)}#${clip}@${res}`;

/** What a loose thing does in the course of a clip. */
type Work = (clip: string, u: number) => void;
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
/** What is being drawn right now. */
let current: Job | null = null;
/** From this `urgent` on, a sheet is only drawn ahead of time: slowly, so the game never notices. */
export const AHEAD_OF_TIME = 8;
const REST_MS = 12;
/** Work done in one go before the game gets its turn, in milliseconds. */
const TURN_MS = 6;
const QUIET_TURN_MS = 3;
/** Up to this `urgent` somebody is waiting to see themselves, and longer turns are worth it. */
const HURRY = 2;
const HURRY_TURN_MS = 14;
/** Whether there is memory to keep a whole school of sword play at hand. Browsers that do not tell are judged by their pointer. */
export const ROOMY =
  typeof navigator === 'undefined' ||
  ((navigator as { deviceMemory?: number }).deviceMemory ??
    (globalThis.matchMedia?.('(pointer: coarse)').matches ? 2 : 8)) > 4;
/**
 * Ready sheets nobody shows are kept for whoever walks back in, up to this many dots (100 MB, or 180). The largest
 * sword's own sheets are 29 million.
 */
const MAX_IDLE_DOTS = ROOMY ? 45_000_000 : 25_000_000;
/** Dots per world pixel in a sheet. The town is pixel art; at one dot faces are lost, at two they fit in and read. */
export const PERSON_DOTS = 2;
/**
 * The same for a figure seen at `zoom` screen dots per world pixel. Two dots stretched over three make some lines
 * twice as thick as others, so there a sheet has three. Blows are over too soon for that, and their sheets are huge.
 */
export function dotsFor(clip: PersonClip, zoom: number): number {
  if (!ROOMY || CLIP_SHEETS[clip].at || !(zoom > PERSON_DOTS)) return PERSON_DOTS;
  const uneven = (dots: number) => Math.abs(zoom / dots - Math.round(zoom / dots)) / (zoom / dots);
  return uneven(3) <= uneven(PERSON_DOTS) ? 3 : PERSON_DOTS;
}
/** Thickness of the lines inside the figure, in dots of the sheet. */
const INK = 0.6;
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
    const waiting = current?.sheet === known ? current : queue.find((j) => j.sheet === known);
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
    offTips: [],
    offRoots: [],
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

/**
 * Browsers may put off a frame of the game for a tenth of a second while ordinary messages keep coming, so where they
 * can, the next turn is asked for behind the frames; but not for ever, or a busy game would leave its people unseen.
 * Elsewhere a message still comes back sooner than a timer, which waits at least four milliseconds each time.
 */
const scheduler = (
  globalThis as {
    scheduler?: { postTask(task: () => void, how: { priority: 'background' }): Promise<unknown> };
  }
).scheduler;
const LONGEST_WAIT_MS = 40;
const HURRIED_WAIT_MS = 6;
let bell: MessageChannel | null = null;
const resting: (() => void)[] = [];
const breathe = (ms = 0, atMost = LONGEST_WAIT_MS) =>
  new Promise<void>((resolve) => {
    if (ms) return void setTimeout(resolve, ms);
    if (scheduler) {
      const late = setTimeout(resolve, atMost);
      void scheduler.postTask(
        () => {
          clearTimeout(late);
          resolve();
        },
        { priority: 'background' },
      );
      return;
    }
    if (!bell) {
      bell = new MessageChannel();
      bell.port1.onmessage = () => resting.shift()?.();
    }
    resting.push(resolve);
    bell.port2.postMessage(0);
  });
/** Whether there is time to rest between two pictures: nobody waits for this sheet or for the next. */
const atLeisure = (job: Job) => job.urgent >= AHEAD_OF_TIME && queue.every((j) => j.urgent >= AHEAD_OF_TIME);

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (queue.length) {
      // Among equals, those who are loaded already go first.
      const rank = (j: Job) => j.urgent * 2 + (drawn?.knows(j.look) ? 0 : 1);
      queue.sort((a, b) => rank(a) - rank(b));
      const job = (current = queue.shift()!);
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
    current = null;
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
  private readonly press: SheetPress;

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
    this.press = new SheetPress(T, this.renderer);
  }

  knows(look: PersonLook): boolean {
    return this.people.has(personKey(look));
  }

  private async person(look: PersonLook, pause: () => Promise<void>): Promise<Anime3D> {
    const key = personKey(look);
    let p = this.people.get(key);
    if (p) this.people.delete(key);
    else {
      p = await this.anime.loadAnime3D({ ...look, texture: 256 });
      for (const what of ['hair', 'eyes', 'skin'] as const) {
        const i = look.colors[what];
        p.tint(what, i === null ? null : PERSON_COLORS[what][i]!);
        await pause();
      }
      p.shapeFace(look.face);
      await pause();
      // Building the shaders takes the browser up to a second; let it do that beside the game.
      p.play('idle', 0, false);
      for (let i = 0; i < this.anime.HANG_STEPS; i++) {
        p.step(i ? 1 / 60 : 0);
        await pause();
      }
      // Cuts need shaders of their own, so ask for them before the shaders are built.
      p.outline(INK / 100, true);
      this.scene.add(p.root);
      const camera = this.anime.animeCamera(1);
      await Promise.all([this.renderer.compileAsync(this.scene, camera), this.press.warm()]);
      // The first use of each shader takes a while as well, so use them one by one before all are needed at once.
      const parts: THREE.Object3D[] = [];
      p.root.traverse((o) => void ((o as THREE.Mesh).isMesh && o.visible && parts.push(o)));
      for (const o of parts) o.visible = false;
      for (const o of parts) {
        o.visible = true;
        this.renderer.render(this.scene, camera);
        o.visible = false;
        await pause();
      }
      for (const o of parts) o.visible = true;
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

  async draw(job: Job): Promise<void> {
    const { sheet, look, props } = job;
    const { frame, count, loop, from, at } = CLIP_SHEETS[sheet.clip];
    const { res } = sheet;
    let since = performance.now();
    /** Gives the game its turn, if enough has been done since the last one. */
    const pause = async () => {
      const quiet = atLeisure(job);
      const hurry = job.urgent <= HURRY;
      if (performance.now() - since < (quiet ? QUIET_TURN_MS : hurry ? HURRY_TURN_MS : TURN_MS)) return;
      await breathe(quiet ? REST_MS : 0, hurry ? HURRIED_WAIT_MS : LONGEST_WAIT_MS);
      since = performance.now();
    };
    const p = await this.person(look, pause);
    const things = props.map((prop) => ({
      prop,
      thing: this.prop(prop),
      where: this.props.placeOf(prop),
    }));
    const held = things.find(({ prop }) => prop.held)?.thing;
    const rod = held instanceof this.props.Rod ? held : null;
    const sword = held instanceof this.props.Sword ? held : null;
    p.carry(sword?.off ? [...things, { thing: sword.off, where: 'off' as const }] : things);
    this.scene.add(p.root);
    try {
      const [w, h] = [frame.w * res, frame.h * res];
      const [bigW, bigH] = [w * FINE, h * FINE];
      const pieces: (Piece | null)[] = Array.from({ length: count * 4 }, () => null);
      /** Takes the moments from `first` on, `last` + 1 of them, out of the tray. */
      const unpack = async (first: number, last: number) => {
        const back = await this.press.fetch();
        for (let m = 0; m <= last; m++) {
          for (let dir = 0; dir < 4; dir++) pieces[dir * count + first + m] = pick(back, m, dir, w, h);
          await pause();
        }
        this.press.reuse(back);
      };
      let reading = Promise.resolve();
      this.press.set(w, h);
      // The four facings of one moment share the drawing surface, two by two.
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(2 * bigW, 2 * bigH, false);
      p.outline(INK / h, true);
      const height = frame.h / PERSON_SCALE;
      const camera = this.anime.animeCamera(
        frame.w / frame.h,
        height,
        (frame.ground - frame.h / 2) / PERSON_SCALE,
      );
      camera.updateMatrixWorld();
      const long = p.length(sheet.clip);
      p.root.rotation.y = 0;
      const settle = async (seconds: number) => {
        for (let i = 0; i < seconds * 30; i++) {
          p.step(1 / 30);
          await pause();
        }
      };
      p.play(from ?? sheet.clip, 0);
      await settle(from ? 0.5 : Math.max(0.8, long));
      // From here time is counted from the first picture.
      p.play('idle', 0);
      p.play(sheet.clip, 0);
      p.step(0);
      sheet.tips = [[], [], [], []];
      sheet.roots = [[], [], [], []];
      sheet.offTips = [[], [], [], []];
      sheet.offRoots = [[], [], [], []];
      const seen = (o: THREE.Object3D) => {
        o.getWorldPosition(tip).project(camera);
        return {
          x: (tip.x * frame.w) / 2,
          y: ((1 - tip.y) * frame.h) / 2 - (frame.ground - PERSON_ANCHOR),
        };
      };
      const tip = new this.T.Vector3();
      const turned = new this.T.Quaternion();
      const even = loop ? long / count : (long * 0.995) / Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        if (i) {
          const gap = at ? (at[i]! - at[i - 1]!) * long * 0.995 : even;
          const parts = Math.max(1, Math.round(gap * 45));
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
        for (const { thing } of things)
          (thing.userData.work as Work | undefined)?.(
            sheet.clip,
            i / (loop ? count : Math.max(1, count - 1)),
          );
        if (sword?.off) {
          p.root.updateMatrixWorld(true);
          sword.work(sheet.clip, at ? at[i]! : i / count);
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
            if (sword.offTip && sword.offRoot) {
              sheet.offTips[dir]!.push(seen(sword.offTip));
              sheet.offRoots[dir]!.push(seen(sword.offRoot));
            }
          }
        });
        p.root.rotation.y = 0;
        const place = i % MOMENTS;
        this.press.take(place);
        if (place === MOMENTS - 1 || i === count - 1) {
          // Never more than one trayful ahead, or the graphics card falls behind and the game waits for it.
          await reading;
          reading = unpack(i - place, place);
        }
        await pause();
      }
      await reading;
      await lay(pieces, sheet, frame, pause);
    } finally {
      p.root.removeFromParent();
      p.carry([]);
    }
  }
}

/** Puts all pictures of a sheet on one canvas, cut to the part of the frame any of them needs. */
async function lay(
  pieces: readonly (Piece | null)[],
  sheet: Sheet,
  frame: Frame,
  pause: () => Promise<void>,
): Promise<void> {
  const { canvas, res } = sheet;
  const drawn = pieces.filter((p) => p !== null);
  if (!drawn.length) return;
  const edge = (of: (p: Piece) => number) => drawn.map(of);
  // Two spare pixels all round, so smooth scaling never picks up a neighbour.
  const x = Math.max(0, Math.floor(Math.min(...edge((p) => p.x)) / res) - 2);
  const y = Math.max(0, Math.floor(Math.min(...edge((p) => p.y)) / res) - 2);
  const right = Math.max(...edge((p) => p.x + p.w - 1));
  const bottom = Math.max(...edge((p) => p.y + p.h - 1));
  const cell = {
    x,
    y,
    w: Math.min(frame.w, Math.floor(right / res) + 3) - x,
    h: Math.min(frame.h, Math.floor(bottom / res) + 3) - y,
  };
  const [cw, ch] = [cell.w * res, cell.h * res];
  const rows = Math.ceil(pieces.length / COLUMNS);
  canvas.width = COLUMNS * cw;
  canvas.height = rows * ch;
  // Kept in ordinary memory, where the game picks it up without asking the graphics card for it.
  const to = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let j = 0; j < rows; j++) {
    const strip = new ImageData(COLUMNS * cw, ch);
    const dots = new Uint32Array(strip.data.buffer);
    pieces.slice(j * COLUMNS, (j + 1) * COLUMNS).forEach((p, i) => {
      if (!p) return;
      const start = (p.y - y * res) * strip.width + i * cw + p.x - x * res;
      for (let v = 0; v < p.h; v++)
        dots.set(p.dots.subarray(v * p.w, (v + 1) * p.w), start + v * strip.width);
    });
    to.putImageData(strip, 0, j * ch);
    await pause();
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
  const { frame, count, seconds, loop, at } = CLIP_SHEETS[sheet.clip];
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
      frames: Array.from({ length: count }, (_, i) => ({
        key: sheet.key,
        frame: dir * count + i,
        // Zero leaves it to the even pace.
        duration: at ? ((at[i + 1] ?? 1.03) - at[i]!) * seconds * 1000 : 0,
      })),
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
