/**
 * Turns the 3D person into pictures the 2D world can play.
 *
 * One sheet holds one clip in the four facings. Sheets are drawn a few frames at a time so the game never
 * stalls, shared by everything that shows the same look, and dropped when nobody uses them any more.
 */
import {
  PERSON_COLORS,
  personKey,
  SOUL_ACTS,
  SOUL_BLOWS,
  SOUL_GUARDS,
  SWORD_ACTS,
  SWORD_GUARDS,
  type PersonLook,
  type SoulAct,
  type SoulGuard,
  type SwordAct,
  type SwordGuard,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import type * as THREE from 'three';
import type * as Anime from './anime3d';
import type { Anime3D, AnimeClip } from './anime3d';
import blows from './blows.json';
import { OUTER, propKey, type PersonProp } from './person-prop-key';
import type * as Props from './person-props';
import { FINE, momentsPerTray, pick, SheetPress, type Piece } from './sheet-press';
import { SOUL_CLIP_SECONDS, type SoulClip } from './soul-poses';
import type * as Souls from './souls';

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
  from?: AnimeClip | SoulClip;
}
/** How long each blow takes, from when the next may take over, and which moments of it are drawn. Made by `tools/anime3d`. */
export const BLOWS: Record<SwordAct, { seconds: number; link: number; hits: number[]; at: number[] }> = blows;
/** Thrusts at the full stretch of an arm go further out to the sides than any cut. */
const FAR = 216;
const blowSheet = (act: SwordAct): ClipSheet => {
  const { seconds, at } = BLOWS[act];
  // Secret techniques and the sabres' heavy blow leave the ground.
  const frame = seconds > 2 || act === 'dao5' || act === 'chu3' ? LEAP : REACH;
  return {
    frame: /^(thu|fro|roi)/.test(act) ? { ...frame, w: FAR } : frame,
    count: at.length,
    at,
    seconds,
    loop: false,
    from: `g${act.slice(0, 3)}` as SwordGuard,
  };
};
/** Seconds two steps take, walking and running: every sword has its own pace. In step with `GAITS` in `tools/anime3d`. */
const STEPS: Record<SwordGuard, readonly [walk: number, run: number]> = {
  gtre: [0.84, 0.6],
  giro: [0.86, 0.6],
  gcry: [0.88, 0.54],
  ganc: [1.02, 0.7],
  gfla: [0.92, 0.6],
  gfro: [0.9, 0.54],
  gthu: [0.9, 0.6],
  griu: [1, 0.68],
  gdao: [0.84, 0.52],
  gkhi: [0.9, 0.62],
  gtru: [0.98, 0.6],
  gcun: [0.88, 0.58],
  ggam: [0.96, 0.48],
  gboo: [0.88, 0.56],
  gxic: [0.92, 0.64],
  gchu: [0.92, 0.64],
  groi: [0.9, 0.56],
  gdua: [0.9, 0.56],
};
const guardOf = (clip: string) => clip.split('_')[0] as SwordGuard;
const each = <K extends string>(names: readonly K[], sheet: (name: K) => ClipSheet) =>
  Object.fromEntries(names.map((name) => [name, sheet(name)])) as Record<K, ClipSheet>;
/** The moments of a soul's blow: most of them where it strikes. */
const soulSheet = (act: SoulAct): ClipSheet => {
  const { seconds, hits } = SOUL_BLOWS[act];
  const count = seconds > 2 ? 24 : seconds > 1 ? 13 : 9;
  const last = hits.at(-1)! / seconds;
  // Even pictures up to the blow and through it, wider ones on the way back.
  const until = Math.min(0.9, last + 0.12);
  const early = Math.round(count * 0.75);
  const at = Array.from({ length: count }, (_, i) =>
    i < early ? (until * i) / (early - 1) : until + ((1 - until) * (i - early + 1)) / (count - early),
  );
  // Every moment it strikes gets a picture of its own, as far as there are enough.
  const taken = new Set<number>([0]);
  for (const hit of hits) {
    const u = hit / seconds;
    const near = at.reduce((best, v, i) => (Math.abs(v - u) < Math.abs(at[best]! - u) ? i : best), 0);
    if (taken.has(near) || (taken.has(near - 1) && at[near - 1]! >= u)) continue;
    taken.add(near);
    at[near] = u;
  }
  return {
    frame: seconds > 1 ? LEAP : REACH,
    count,
    at,
    seconds,
    loop: false,
    from: `g${act.slice(0, 3)}` as SoulGuard,
  };
};
export const CLIP_SHEETS: Record<Exclude<AnimeClip, 'water' | 'chop'> | SoulClip, ClipSheet> = {
  ...each(
    SOUL_GUARDS.flatMap((g) => [g, `${g}_walk`, `${g}_run`] as const),
    (clip) => ({ frame: REACH, count: 10, seconds: SOUL_CLIP_SECONDS[clip], loop: true }),
  ),
  ...each(SOUL_ACTS, soulSheet),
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
  gcun_draw: { frame: REACH, count: 10, seconds: 1, loop: true },
  idle: { frame: BODY, count: 6, seconds: 2.5, loop: true },
  walk: { frame: BODY, count: 8, seconds: 0.72, loop: true },
  run: { frame: BODY, count: 8, seconds: 0.54, loop: true },
  sit: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  ground: { frame: BODY, count: 4, seconds: 2.5, loop: true },
  squat: { frame: BODY, count: 4, seconds: 1.2, loop: true },
  ride: { frame: BODY, count: 1, seconds: 1, loop: true },
  pedal: { frame: BODY, count: 1, seconds: 1, loop: true },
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
export function rodBend(clip: AnimeClip | SoulClip, u: number): number {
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
  /** Centre of the clenched hands per facing, or the nearer fist in profile. */
  grip?: { x: number; y: number }[];
  /** The last picture with an arrow on the string: how a drawn bow is held. */
  nocked?: number;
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
const weaponStances = new Set<string>([
  ...SWORD_GUARDS.flatMap((g) => [g, g + '_walk', g + '_run']),
  'gcun_draw',
]);
/** Dots per world pixel in a sheet. The town is pixel art; at one dot faces are lost, at two they fit in and read. */
export const PERSON_DOTS = 2;
/**
 * The same for a figure seen at `zoom` screen dots per world pixel. Two dots stretched over three make some lines
 * twice as thick as others, so there a sheet has three. Blows are over too soon for that, and their sheets are huge.
 */
export function dotsFor(
  clip: PersonClip,
  zoom: number,
  closeUp: 'auto' | 'high' | 'performance' = 'performance',
  displayed = false,
): number {
  // Only the stance actually on screen gets a close-up. Preloading every
  // guard, gait and attack at this size would evict the whole combat cache.
  if (displayed && closeUp !== 'performance' && weaponStances.has(clip)) {
    return dotsFor('idle', zoom, closeUp);
  }
  const { frame, at } = CLIP_SHEETS[clip];
  if (closeUp !== 'performance' && !at && frame.w <= 98 && zoom >= 1.5 && (ROOMY || closeUp === 'high')) {
    if (ROOMY && frame.w <= BODY.w && zoom >= 5) return 6;
    if (closeUp === 'high' || zoom >= 2.5) return 4;
  }
  if (!ROOMY || CLIP_SHEETS[clip].at || !(zoom > PERSON_DOTS)) return PERSON_DOTS;
  const uneven = (dots: number) => Math.abs(zoom / dots - Math.round(zoom / dots)) / (zoom / dots);
  return uneven(3) <= uneven(PERSON_DOTS) ? 3 : PERSON_DOTS;
}
const smoothSheet = (res: number) => res >= 4;
/** Thickness of the lines inside the figure, in dots of the sheet. */
const INK = 0.6;
/** People kept loaded: about 5 MB each. */
const MAX_PEOPLE = 16;
const MAX_THINGS = 24;
/** Pictures per row, so no sheet grows wider than an old phone can hold. */
const sheetColumns = (width: number) => Math.max(1, Math.min(8, Math.floor(4096 / width)));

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
      const rank = (j: Job) => j.urgent * 2 + (drawn?.knows(j) ? 0 : 1);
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
  (opened ??= Promise.all([import('three'), import('./anime3d'), import('./person-props'), import('./souls')])
    .then(([T, anime, props, souls]) => (drawn = new Studio(T, anime, props, souls)))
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
    private readonly souls: typeof Souls,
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

  // Pixel outlines punch transparent cuts into the model. Keep these materials
  // separate from the wardrobe-style ones, even when the clothes are identical.
  private modelKey({ look, sheet }: Job): string {
    return (smoothSheet(sheet.res) ? 'hd:' : '') + personKey(look);
  }

  knows(job: Job): boolean {
    return this.people.has(this.modelKey(job));
  }

  private async person(job: Job, pause: () => Promise<void>): Promise<Anime3D> {
    const { look, sheet } = job;
    const hd = smoothSheet(sheet.res);
    const key = this.modelKey(job);
    let p = this.people.get(key);
    if (p) this.people.delete(key);
    else {
      const texture = hd ? 512 : 256;
      p = look.soul
        ? await this.souls.loadSoul(look.soul, 2 * texture)
        : await this.anime.loadAnime3D({ ...look, texture });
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
      p.outline(INK / 100, !hd);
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
    // A 512px model costs about four 256px models. Keep at most two close-ups.
    const closeUps = [...this.people.keys()].filter((k) => k.startsWith('hd:'));
    while (this.people.size + 3 * closeUps.length > MAX_PEOPLE || closeUps.length > 2) {
      const old = closeUps.length > 2 ? closeUps[0]! : this.people.keys().next().value!;
      if (old === closeUps[0]) closeUps.shift();
      const gone = this.people.get(old)!;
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
    const { sheet, props } = job;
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
    const p = await this.person(job, pause);
    const things = props.map((prop) => ({
      prop,
      thing: this.prop(prop),
      where: this.props.placeOf(prop),
    }));
    const held = things.find(({ prop }) => prop.held)?.thing;
    const rod = held instanceof this.props.Rod ? held : null;
    const sword = held instanceof this.props.Sword ? held : null;
    const riding = sheet.clip === 'ride' || sheet.clip === 'pedal';
    const hands = riding
      ? (['hand', 'off'] as const).map((where) => ({ where, thing: new this.T.Group() }))
      : [];
    if (riding) sheet.grip = [];
    p.carry(
      sword?.off
        ? [...things, { thing: sword.off, where: 'off' as const }]
        : riding
          ? [...things, ...hands]
          : things,
    );
    this.scene.add(p.root);
    // Of a paddle's outer part there is a sheet without anybody on it.
    const unseen: THREE.Object3D[] = [];
    if (things.some(({ prop }) => prop.kind === 'paddle' && prop.id.endsWith(OUTER))) {
      const kept = new Set<THREE.Object3D>();
      held!.traverse((o) => void kept.add(o));
      p.root.traverse((o) => void ((o as THREE.Mesh).isMesh && o.visible && !kept.has(o) && unseen.push(o)));
      for (const o of unseen) o.visible = false;
    }
    try {
      const [w, h] = [frame.w * res, frame.h * res];
      const hd = smoothSheet(res);
      const fine = hd ? 1 : FINE;
      const [bigW, bigH] = [w * fine, h * fine];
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
      const moments = momentsPerTray(w, h);
      this.press.set(w, h, hd);
      // The four facings of one moment share the drawing surface, two by two.
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(2 * bigW, 2 * bigH, false);
      p.outline(hd ? 0.8 / h : INK / h, !hd);
      const height = frame.h / PERSON_SCALE;
      const camera = this.anime.animeCamera(
        frame.w / frame.h,
        height,
        (frame.ground - frame.h / 2) / PERSON_SCALE,
      );
      camera.updateMatrixWorld();
      const long = p.length(sheet.clip);
      p.root.rotation.y = 0;
      /** A chain or a lash follows the hand from step to step. */
      const sway = (t: number, seconds?: number) => {
        if (!sword?.swings) return;
        p.root.updateMatrixWorld(true);
        sword.sway(sheet.clip, t, long, seconds);
      };
      const settle = async (seconds: number) => {
        for (let i = 0; i < seconds * 30; i++) {
          p.step(1 / 30);
          sway(from ? -1 : i / 30 - seconds, i ? 1 / 30 : undefined);
          await pause();
        }
      };
      p.play(from ?? sheet.clip, 0);
      await settle(from ? 0.5 : sword?.swings ? long * Math.ceil(1.3 / long) : Math.max(0.8, long));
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
      let time = 0;
      const even = loop ? long / count : (long * 0.995) / Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        if (i) {
          const gap = at ? (at[i]! - at[i - 1]!) * long * 0.995 : even;
          const parts = Math.max(1, Math.round(gap * 45));
          for (let k = 0; k < parts; k++) {
            p.step(gap / parts);
            time += gap / parts;
            sway(time, gap / parts);
          }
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
        if (sword) {
          p.root.updateMatrixWorld(true);
          sword.work(sheet.clip, at ? at[i]! : i / count);
          if (sword.nocked) sheet.nocked = i;
        }
        this.renderer.setScissor(0, 0, 2 * bigW, 2 * bigH);
        this.renderer.clear();
        this.anime.ANIME_YAW.forEach((yaw, dir) => {
          p.root.rotation.y = yaw;
          p.faces?.(dir);
          p.root.updateMatrixWorld(true);
          const at = [(dir % 2) * bigW, dir < 2 ? bigH : 0] as const;
          this.renderer.setViewport(...at, bigW, bigH);
          this.renderer.setScissor(...at, bigW, bigH);
          this.renderer.render(this.scene, camera);
          if (sheet.grip && i === 0) {
            // Use the actual grip sockets, after proportions, shoes and the pose
            // have been applied. A side view shows the hand closest to the lens.
            const right = seen(hands[0]!.thing);
            const left = seen(hands[1]!.thing);
            sheet.grip[dir] =
              dir === 1
                ? left
                : dir === 2
                  ? right
                  : {
                      x: (right.x + left.x) / 2,
                      y: (right.y + left.y) / 2,
                    };
          }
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
        const place = i % moments;
        this.press.take(place);
        if (place === moments - 1 || i === count - 1) {
          // Never more than one trayful ahead, or the graphics card falls behind and the game waits for it.
          await reading;
          reading = unpack(i - place, place);
        }
        await pause();
      }
      await reading;
      await lay(pieces, sheet, frame, pause);
    } finally {
      for (const o of unseen) o.visible = true;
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
  const columns = sheetColumns(cw);
  const rows = Math.ceil(pieces.length / columns);
  canvas.width = columns * cw;
  canvas.height = rows * ch;
  // Kept in ordinary memory, where the game picks it up without asking the graphics card for it.
  const to = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let j = 0; j < rows; j++) {
    const strip = new ImageData(columns * cw, ch);
    const dots = new Uint32Array(strip.data.buffer);
    pieces.slice(j * columns, (j + 1) * columns).forEach((p, i) => {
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
/** Which goodbye to a sheet was the last one. */
const goodbyes = new WeakMap<Map<string, number>, Map<string, number>>();
let said = 0;

/** Puts a finished sheet into this game's texture manager, with its frames and animations. */
export function showSheet(scene: Phaser.Scene, sheet: Sheet): void {
  const counts = countsOf(scene);
  live.add(counts);
  counts.set(sheet.key, (counts.get(sheet.key) ?? 0) + 1);
  if (scene.textures.exists(sheet.key)) return;
  const { frame, count, seconds, loop, at } = CLIP_SHEETS[sheet.clip];
  const texture = scene.textures.addCanvas(sheet.key, sheet.canvas)!;
  if (smoothSheet(sheet.res)) texture.setFilter(0); // Phaser.Textures.FilterMode.LINEAR, only on the avatar.
  const { cell } = sheet;
  const [w, h] = [cell.w * sheet.res, cell.h * sheet.res];
  const columns = sheetColumns(w);
  for (let dir = 0; dir < 4; dir++) {
    for (let i = 0; i < count; i++) {
      const n = dir * count + i;
      const f = texture.add(n, 0, (n % columns) * w, Math.floor(n / columns) * h, w, h)!;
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
  let last = goodbyes.get(counts);
  if (!last) goodbyes.set(counts, (last = new Map()));
  const mine = ++said;
  last.set(key, mine);
  setTimeout(() => {
    // Taken up again and left once more meanwhile: that goodbye has a time of its own. Whoever dashes leaves pictures
    // of themselves behind for a moment, and one without a texture stops the whole game.
    if ((counts.get(key) ?? 0) > 0 || last.get(key) !== mine) return;
    counts.delete(key);
    last.delete(key);
    for (let dir = 0; dir < 4; dir++) anims.remove?.(`${key}:${dir}`);
    if (textures.exists?.(key)) textures.remove(key);
    forgetSheets((k) => [...live].some((c) => (c.get(k) ?? 0) > 0));
  }, 15_000);
}
