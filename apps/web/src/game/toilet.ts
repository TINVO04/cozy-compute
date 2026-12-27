import { onPrimaryPointerDown } from './farm-pointer';
import Phaser from 'phaser';
import { TILE, TOWN_RESTROOM_HOUSE, type Rect } from '@cozy/game-data';
import {
  DOORS,
  DOORS_KEY,
  HOUSE,
  HOUSE_BACK_KEY,
  HOUSE_FRONT_KEY,
  TOILET_DISPLAY,
  TOILET_FLOOR_ROW,
  TOILET_FLUSH_ANIM,
  TOILET_KEY,
  YARD_KEY,
  ensureRestroomTextures,
  stallX,
} from '../art/toilet';
import { play } from '../lib/sound';
import { createNameTag } from './name-tag';
import { playPixelFx } from './pixel-fx';
import { useUi } from '../lib/store';

/**
 * Task 35 — Interactive toilet & safe restroom system (Bồn cầu & Nhà Vệ Sinh).
 *
 * `E` on a toilet glides the citizen onto the seat, drains the poop-urge meter to zero over
 * {@link TOILET_DRAIN_MS}, flushes the bowl and stands them back up at the
 * exact spot they pressed from. The server only knows that they sit on a chair at that spot; every
 * client, theirs included, draws anyone sitting there inside the stall next to it, doors shut.
 */

/** Seconds on the seat before the urge meter hits zero. */
export const TOILET_DRAIN_MS = 2500;
/** How close the avatar must stand before the prompt appears. */
export const TOILET_INTERACT_RADIUS = 1.6 * TILE;
/** Glide duration for stepping onto / off the seat. */
export const TOILET_SEAT_GLIDE_MS = 320;
/** Spec wording for the proximity prompt. */
export const TOILET_PROMPT = 'E · Đi vệ sinh';
export const TOILET_TAKEN = 'Có người rồi';
/** Nobody rides into a stall. */
export const TOILET_DRIVING = 'Xuống xe trước đã';
/** The same seat, for somebody who has something to wash off. */
export const TOILET_WASH_PROMPT = 'E · Vào rửa';
export const TOILET_BUSY = 'Đang giải quyết…';
/** Relief line shown once the flush finishes. */
export const TOILET_RELIEF_MESSAGE = 'Nhẹ nhõm cả người!';
/** Seated facing: south, back against the cistern, the way anyone sits on a toilet. */
export const TOILET_SIT_FACING = 0;
/** How far up the bowl the sitter rests, so the hips meet the seat ring and the feet the floor. */
export const TOILET_SEAT_LIFT = 2;

/** Where the sitter's feet go for a toilet standing on `toilet`. */
export function toiletSitPoint(toilet: { x: number; y: number }): { x: number; y: number } {
  return { x: toilet.x, y: toilet.y - TOILET_SEAT_LIFT };
}

/**
 * Urge meter value `elapsedMs` into a visit that started at `from`. Pure so the drain maths can be
 * pinned by tests without a scene.
 */
export function toiletDrain(from: number, elapsedMs: number, durationMs = TOILET_DRAIN_MS): number {
  if (!Number.isFinite(from) || from <= 0) return 0;
  const total = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : TOILET_DRAIN_MS;
  const t = Math.max(0, Math.min(1, (Number.isFinite(elapsedMs) ? elapsedMs : 0) / total));
  return Math.max(0, Math.round(from * (1 - t)));
}

/** Nearest toilet to `point` inside `radius`, or null. */
export function nearestToilet<T extends { x: number; y: number }>(
  toilets: readonly T[],
  point: { x: number; y: number },
  radius = TOILET_INTERACT_RADIUS,
): T | null {
  let best: T | null = null;
  let bestDistance = radius;
  for (const toilet of toilets) {
    const distance = Math.hypot(toilet.x - point.x, toilet.y - point.y);
    if (distance <= bestDistance) {
      best = toilet;
      bestDistance = distance;
    }
  }
  return best;
}

/** How many restroom sequences are running locally; `WorldScene` freezes movement while > 0. */
let busyCount = 0;

/** True while the local avatar is locked into a restroom sequence. */
export function restroomBusy(): boolean {
  return busyCount > 0;
}

/** Test/teardown hook: clears the lock even if a scene was killed mid-flush. */
export function resetRestroomBusy() {
  busyCount = 0;
}

function needsWash(): boolean {
  const { isSoiled, stinkUntil } = useUi.getState();
  return isSoiled || stinkUntil !== null;
}

function isTyping(): boolean {
  const el = document.activeElement;
  return (
    !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
  );
}

/**
 * Local-avatar hooks the host scene provides (implemented by `WorldScene`). Every member is
 * optional so the system degrades to a pure decoration when a scene cannot seat anyone.
 */
export interface ToiletSeatHost {
  /** Session id + world position of the local avatar and whether it is on a ride, or null before it spawns. */
  restroomSelfSeat?(): { sessionId: string; x: number; y: number; driving?: boolean } | null;
  /** Glides the local avatar from `from` to `to` without moving it on the server. */
  restroomGlideSelf?(from: { x: number; y: number }, to: { x: number; y: number }, ms: number): void;
  /** Applies the seated posture to the local avatar, mirrored to the room. */
  restroomSetSeated?(seated: boolean): void;
  /** Asks the server to wash off soiled pants and the smell. */
  restroomWash?(): void;
  /** Turns the local avatar without sending a movement packet. */
  restroomFaceSelf?(dir: number): void;
  /** Other people sitting on some seat, where the server has them. */
  restroomPeers?(): { sessionId: string; x: number; y: number }[];
  /** Draws another person on a seat for the next `ms`; without `to` they go back to where they stand. */
  restroomPlacePeer?(sessionId: string, to: { x: number; y: number } | null, ms: number): void;
}

/** One seat, in world pixels (the avatar's feet land on this point). */
export interface ToiletSpec {
  x: number;
  y: number;
}

export interface ToiletSystemOptions {
  /** Seat centres; every entry gets its own toilet. */
  toilets: readonly ToiletSpec[];
  /** The house around the toilets; its front stands on the bottom edge. */
  house?: Rect;
  /** Proximity prompt copy; defaults to {@link TOILET_PROMPT}. */
  label?: string;
  /** Interaction radius in pixels; defaults to {@link TOILET_INTERACT_RADIUS}. */
  radius?: number;
}

/** The public restroom beside the martial hall: a small house with two stalls behind swing doors. */
export const TOWN_RESTROOM: ToiletSystemOptions = {
  house: TOWN_RESTROOM_HOUSE,
  toilets: [0, 1].map((i) => ({
    x: TOWN_RESTROOM_HOUSE.x + stallX(i),
    y: TOWN_RESTROOM_HOUSE.y + TOWN_RESTROOM_HOUSE.h - 7,
  })),
};

export class ToiletSystem {
  private toilets: ToiletSpec[];
  private bowls: Phaser.GameObjects.Sprite[] = [];
  private doors: Phaser.GameObjects.Image[] = [];
  private lamps: Phaser.GameObjects.Rectangle[] = [];
  /** Folded back (0) to shut (1), per stall. */
  private shut: number[] = [];
  private prompt: Phaser.GameObjects.Image | null = null;
  private promptText = '';
  /** Who is drawn in which stall. */
  private guests = new Map<string, number>();
  private bar: Phaser.GameObjects.Graphics;
  private host: ToiletSeatHost;
  private radius: number;
  private label: string;
  /** Index of the toilet the prompt currently points at. */
  private promptFor = -1;
  /** Index of the toilet being used, or -1 while idle. */
  private active = -1;
  private startedAt = 0;
  private startUrge = 0;
  private origin: { x: number; y: number } | null = null;
  private onKey = (event: KeyboardEvent) => this.handleKey(event);

  constructor(
    private scene: Phaser.Scene,
    private options: ToiletSystemOptions,
  ) {
    ensureRestroomTextures(scene);
    this.toilets = options.toilets.map((t) => ({ x: t.x, y: t.y }));
    this.radius = options.radius ?? TOILET_INTERACT_RADIUS;
    this.label = options.label ?? TOILET_PROMPT;
    this.host = scene as unknown as ToiletSeatHost;
    this.drawHouse();

    this.toilets.forEach((seat, index) => {
      const bowl = scene.add
        .sprite(seat.x, seat.y, TOILET_KEY, 0)
        .setOrigin(0.5, TOILET_FLOOR_ROW / TOILET_DISPLAY.h)
        // Behind the sitter: drawn over them, the bowl hid everything but the head.
        .setDepth(toiletSitPoint(seat).y - 1)
        .setName(`toilet:${index}`);
      bowl.setInteractive(
        new Phaser.Geom.Rectangle(2, TOILET_DISPLAY.h - 34, TOILET_DISPLAY.w - 4, 30),
        Phaser.Geom.Rectangle.Contains,
      );
      onPrimaryPointerDown(bowl, () => this.use(index));
      this.bowls.push(bowl);
    });

    this.bar = scene.add.graphics().setDepth(9000).setVisible(false);

    window.addEventListener('keydown', this.onKey);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** World-space seat centres, exposed for tests and future pathing. */
  get seats(): readonly ToiletSpec[] {
    return this.toilets;
  }

  /** True while this restroom holds the local avatar on a seat. */
  get inUse(): boolean {
    return this.active >= 0;
  }

  private drawHouse() {
    const { house } = this.options;
    if (!house) return;
    const floor = house.y + house.h;
    const { add } = this.scene;
    // The room lies behind everyone inside, the front and its doors before them.
    const back = floor - HOUSE.h + HOUSE.roof;
    add.image(house.x, floor, YARD_KEY).setOrigin(0, 0).setDepth(-8);
    add.image(house.x, floor, HOUSE_BACK_KEY).setOrigin(0, 1).setDepth(back);
    add.image(house.x, floor, HOUSE_FRONT_KEY).setOrigin(0, 1).setDepth(floor);
    for (const seat of this.toilets) {
      this.doors.push(
        add
          .image(seat.x, floor - DOORS.floorGap, DOORS_KEY, 0)
          .setOrigin(0.5, 1)
          .setDepth(floor - 1),
      );
      this.lamps.push(add.rectangle(seat.x, floor - HOUSE.h + 21.5, 9, 3, 0x4ade80).setDepth(floor + 1));
      this.shut.push(0);
    }
  }

  private isTaken(index: number): boolean {
    return this.active === index || [...this.guests.values()].includes(index);
  }

  /** Seats everyone else who is using a stall, and lets the doors follow. */
  private showGuests(delta: number) {
    const here = this.host.restroomPeers?.() ?? [];
    const now = new Map<string, number>();
    for (const peer of here) {
      const seat = nearestToilet(this.toilets, peer, this.radius);
      if (!seat) continue;
      const known = this.guests.has(peer.sessionId);
      now.set(peer.sessionId, this.toilets.indexOf(seat));
      this.host.restroomPlacePeer?.(
        peer.sessionId,
        toiletSitPoint(seat),
        known ? 1000 : TOILET_SEAT_GLIDE_MS,
      );
    }
    for (const sessionId of this.guests.keys())
      if (!now.has(sessionId)) this.host.restroomPlacePeer?.(sessionId, null, TOILET_SEAT_GLIDE_MS);
    this.guests = now;
    this.doors.forEach((door, i) => {
      const taken = this.isTaken(i);
      const still = useUi.getState().reducedMotion;
      const step = still ? 1 : delta / 220;
      this.shut[i] = Math.max(0, Math.min(1, this.shut[i]! + (taken ? step : -step)));
      door.setFrame(Math.round(this.shut[i]! * (DOORS.states - 1)));
      this.lamps[i]!.setFillStyle(taken ? 0xf87171 : 0x4ade80);
    });
  }

  /** A small tag over a stall; `null` takes it away. */
  private say(text: string | null, seat?: ToiletSpec) {
    if (text === null || !seat) {
      this.prompt?.setVisible(false);
      return;
    }
    if (text !== this.promptText || !this.prompt) {
      this.prompt?.destroy();
      this.prompt = createNameTag(this.scene, text, 'prompt', 0).setDepth(9000);
      this.promptText = text;
    }
    this.prompt.setPosition(seat.x, this.above(seat)).setVisible(true);
  }

  /** Just over the roof, or over the bowl where there is none. */
  private above(seat: ToiletSpec): number {
    const { house } = this.options;
    return house ? house.y + house.h - HOUSE.h - 4 : seat.y - TOILET_DISPLAY.h - 4;
  }

  /** Per-frame: run the visit, or show/hide the proximity prompt. */
  update(time: number, delta = 16) {
    this.showGuests(delta);
    if (this.active >= 0) {
      this.tick(time);
      return;
    }
    const snap = this.host.restroomSelfSeat?.();
    const nearest = snap ? nearestToilet(this.toilets, snap, this.radius) : null;
    this.promptFor = nearest ? this.toilets.indexOf(nearest) : -1;
    if (nearest) {
      const ui = useUi.getState();
      const blocked =
        isTyping() || ui.panel !== null || ui.activity !== null || !!document.querySelector('.backdrop');
      this.say(
        blocked
          ? null
          : this.isTaken(this.promptFor)
            ? TOILET_TAKEN
            : snap?.driving
              ? TOILET_DRIVING
              : needsWash()
                ? TOILET_WASH_PROMPT
                : this.label,
        nearest,
      );
    } else {
      this.say(null);
    }
  }

  private tick(time: number) {
    const seat = this.toilets[this.active];
    if (!seat) return this.finishUse();
    if (this.startedAt === 0) {
      this.startedAt = time;
      this.startUrge = useUi.getState().poopUrge;
    }
    const elapsed = Math.max(0, time - this.startedAt);
    useUi.getState().setPoopUrge(toiletDrain(this.startUrge, elapsed));
    const t = Math.max(0, Math.min(1, elapsed / TOILET_DRAIN_MS));
    // Re-issue the zero-length glide every frame: keeping the scripted entry alive is what stops
    // PlayerLayer from reconciling the sitter back to their old server tile mid-visit.
    this.host.restroomGlideSelf?.(toiletSitPoint(seat), toiletSitPoint(seat), TOILET_DRAIN_MS);
    this.drawBar(seat, t);
    this.say(TOILET_BUSY, seat);
    if (elapsed >= TOILET_DRAIN_MS) this.flush(seat);
  }

  /** Urge is gone: flush the bowl, celebrate, and stand the citizen back up. */
  private flush(seat: ToiletSpec) {
    const washed = needsWash();
    if (washed) this.host.restroomWash?.();
    useUi.getState().resetPoopUrge();
    play('toilet_flush');
    this.emitFlushFx(seat);
    useUi.getState().toast({
      kind: 'success',
      title: TOILET_RELIEF_MESSAGE,
      body: washed
        ? 'Đã rửa sạch, hết mùi và đi lại bình thường.'
        : 'Thanh mắc ỉa đã về 0%. Rửa tay rồi đi tiếp nhé!',
    });
    this.finishUse();
  }

  /** The water whirls down and kicks up a splash as the sitter gets up. */
  private emitFlushFx(seat: ToiletSpec) {
    if (useUi.getState().reducedMotion) return;
    this.bowls[this.active]?.play(TOILET_FLUSH_ANIM);
    playPixelFx(this.scene, 'splash', { x: seat.x, y: seat.y - 16, depth: seat.y + 40, ground: true });
  }

  private drawBar(seat: ToiletSpec, t: number) {
    const w = 48;
    const h = 6;
    const x = Math.round(seat.x - w / 2);
    const y = Math.round(this.above(seat) - 24);
    this.bar.clear().setVisible(true);
    this.bar.fillStyle(0x1b2430, 0.85).fillRoundedRect(x - 2, y - 2, w + 4, h + 4, 3);
    this.bar.fillStyle(0x4ade80, 1).fillRoundedRect(x, y, Math.max(2, w * t), h, 2);
    this.bar.lineStyle(1, 0xffffff, 0.55).strokeRoundedRect(x, y, w, h, 2);
  }

  /** `E`: sit the local avatar on `index`. */
  private use(index: number) {
    if (this.active >= 0) return;
    const seat = this.toilets[index];
    const snap = this.host.restroomSelfSeat?.();
    if (!seat || !snap || snap.driving || this.isTaken(index)) return;
    if (Math.hypot(seat.x - snap.x, seat.y - snap.y) > this.radius) return;
    this.active = index;
    this.promptFor = -1;
    this.startedAt = 0;
    this.origin = { x: snap.x, y: snap.y };
    busyCount++;
    this.say(null);
    play('pop');
    this.host.restroomGlideSelf?.(this.origin, toiletSitPoint(seat), TOILET_SEAT_GLIDE_MS);
    this.host.restroomFaceSelf?.(TOILET_SIT_FACING);
    this.host.restroomSetSeated?.(true);
  }

  /** Stand up and glide back to the tile the visit started from. */
  private finishUse() {
    const seat = this.active >= 0 ? this.toilets[this.active] : undefined;
    const origin = this.origin;
    this.active = -1;
    this.promptFor = -1;
    this.startedAt = 0;
    this.origin = null;
    this.say(null);
    this.bar.clear().setVisible(false);
    this.host.restroomSetSeated?.(false);
    if (seat && origin) this.host.restroomGlideSelf?.(toiletSitPoint(seat), origin, TOILET_SEAT_GLIDE_MS);
    busyCount = Math.max(0, busyCount - 1);
  }

  private handleKey(event: KeyboardEvent) {
    if (event.repeat || event.key.toLowerCase() !== 'e' || this.active >= 0) return;
    if (isTyping()) return;
    const ui = useUi.getState();
    if (ui.panel !== null || ui.activity !== null || document.querySelector('.backdrop')) return;
    if (this.promptFor >= 0) this.use(this.promptFor);
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    if (this.active >= 0) {
      this.active = -1;
      busyCount = Math.max(0, busyCount - 1);
    }
    this.prompt?.destroy();
    this.bar.destroy();
    this.bowls.forEach((bowl) => bowl.destroy());
    this.bowls = [];
  }
}
