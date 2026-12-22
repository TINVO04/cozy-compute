import Phaser from 'phaser';
import { TILE } from '@cozy/game-data';
import {
  TOILET_BACK_KEY,
  TOILET_DISPLAY,
  TOILET_FLOOR_KEY,
  TOILET_FRONT_KEY,
  TOILET_SIGN_KEY,
  ensureRestroomTextures,
} from '../art/toilet';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';

/**
 * Task 35 — Interactive toilet & safe restroom system (Bồn cầu & Nhà Vệ Sinh).
 *
 * `E` on a toilet glides the citizen onto the seat, drains the poop-urge meter to zero over
 * {@link TOILET_DRAIN_MS}, flushes the bowl with a bubble burst and stands them back up at the
 * exact spot they pressed from. The whole sequence is *local and server-silent*: the avatar is
 * parked on the seat with a scripted glide (which suppresses movement reconciliation) and always
 * returns to its original tile, so no other client ever sees a teleport and no schema changed.
 */

/** Seconds on the seat before the urge meter hits zero. */
export const TOILET_DRAIN_MS = 2500;
/** How close the avatar must stand before the prompt appears. */
export const TOILET_INTERACT_RADIUS = 1.6 * TILE;
/** Glide duration for stepping onto / off the seat. */
export const TOILET_SEAT_GLIDE_MS = 320;
/** Spec wording for the proximity prompt. */
export const TOILET_PROMPT = '[E] Đi vệ sinh (Bồn cầu)';
/** Relief line shown once the flush finishes. */
export const TOILET_RELIEF_MESSAGE = 'Nhẹ nhõm cả người!';
/** Seated facing: south, back against the cistern, the way anyone sits on a toilet. */
export const TOILET_SIT_FACING = 0;
/** How far up the bowl the sitter rests, so the hips meet the seat ring and the feet the floor. */
export const TOILET_SEAT_LIFT = 5;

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
  /** Session id + world position of the local avatar, or null before it spawns. */
  restroomSelfSeat?(): { sessionId: string; x: number; y: number } | null;
  /** Glides the local avatar from `from` to `to` without moving it on the server. */
  restroomGlideSelf?(from: { x: number; y: number }, to: { x: number; y: number }, ms: number): void;
  /** Applies the seated posture to the local avatar, mirrored to the room. */
  restroomSetSeated?(seated: boolean): void;
  /** Turns the local avatar without sending a movement packet. */
  restroomFaceSelf?(dir: number): void;
}

/** One seat, in world pixels (the avatar's feet land on this point). */
export interface ToiletSpec {
  x: number;
  y: number;
}

export interface ToiletSystemOptions {
  /** Seat centres; every entry gets its own porcelain sprite pair. */
  toilets: readonly ToiletSpec[];
  /** Floor + wall rect (world pixels) painted behind the toilets. */
  room?: { x: number; y: number; w: number; h: number };
  /** Hangs the WC sign on the room's north wall. */
  sign?: boolean;
  /** Proximity prompt copy; defaults to {@link TOILET_PROMPT}. */
  label?: string;
  /** Interaction radius in pixels; defaults to {@link TOILET_INTERACT_RADIUS}. */
  radius?: number;
}

/**
 * The public restroom on the plaza's south-east shoulder (tiles 25–29 × 19–21): a fenced nook off the
 * main avenue with two porcelain stalls, a tiled floor and a WC board. Kept as data so tests can
 * prove the footprint still sits on walkable, prop-free ground.
 */
export const TOWN_RESTROOM: ToiletSystemOptions = {
  room: { x: 25 * TILE, y: 19 * TILE, w: 5 * TILE, h: 3 * TILE },
  toilets: [
    { x: 26.5 * TILE, y: 20.8 * TILE },
    { x: 28.5 * TILE, y: 20.8 * TILE },
  ],
  sign: true,
};

export class ToiletSystem {
  private toilets: ToiletSpec[];
  private backs: Phaser.GameObjects.Image[] = [];
  private fronts: Phaser.GameObjects.Image[] = [];
  private prompt: Phaser.GameObjects.Text;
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
    this.drawRoom();

    this.toilets.forEach((seat, index) => {
      const back = scene.add
        .image(seat.x, seat.y, TOILET_BACK_KEY)
        .setOrigin(0.5, 1)
        .setDepth(toiletSitPoint(seat).y - 2)
        .setName(`toilet:back:${index}`);
      const front = scene.add
        .image(seat.x, seat.y, TOILET_FRONT_KEY)
        .setOrigin(0.5, 1)
        // Both halves stay behind the sitter: drawn over them, the bowl hid everything but the head.
        .setDepth(toiletSitPoint(seat).y - 1)
        .setName(`toilet:front:${index}`);
      front.setInteractive(
        new Phaser.Geom.Rectangle(2, TOILET_DISPLAY.h - 30, TOILET_DISPLAY.w - 4, 30),
        Phaser.Geom.Rectangle.Contains,
      );
      front.on('pointerdown', () => this.use(index));
      this.backs.push(back);
      this.fronts.push(front);
    });

    this.prompt = scene.add
      .text(0, 0, this.label, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10px',
        color: '#f3f0e4',
        backgroundColor: '#263b34',
        padding: { x: 6, y: 4 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(9000)
      .setVisible(false);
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

  /** Tiled floor + back wall + WC board. */
  private drawRoom() {
    const room = this.options.room;
    if (!room) return;
    this.scene.add
      .tileSprite(room.x + room.w / 2, room.y + room.h / 2, room.w, room.h, TOILET_FLOOR_KEY)
      .setName('restroom:floor')
      .setDepth(-8);
    // Back wall: a tiled band the stalls sit against, lit from the left like the rest of the town.
    const wall = this.scene.add.graphics().setDepth(room.y + TILE);
    wall.fillStyle(0x7f8fa0, 1).fillRect(room.x, room.y, room.w, TILE - 10);
    wall.fillStyle(0x9dafbe, 1).fillRect(room.x, room.y, room.w, 6);
    wall.fillStyle(0x63727f, 1).fillRect(room.x, room.y + TILE - 12, room.w, 2);
    for (let x = room.x; x < room.x + room.w; x += TILE) {
      wall.fillStyle(0x6f7f8e, 1).fillRect(x, room.y, 1, TILE - 10);
    }
    if (this.options.sign) {
      // Off-centre so the board clears the plaza bench sitting on the tiles to the east.
      this.scene.add
        .image(room.x + TILE * 0.55, room.y + TILE - 12, TOILET_SIGN_KEY)
        .setOrigin(0.5, 1)
        .setName('restroom:sign')
        .setDepth(room.y + TILE + 1);
    }
  }

  /** Per-frame: run the visit, or show/hide the proximity prompt. */
  update(time: number) {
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
      this.prompt
        .setText(this.label)
        .setPosition(nearest.x, nearest.y - TOILET_DISPLAY.h - 12)
        .setVisible(!blocked);
    } else {
      this.prompt.setVisible(false);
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
    this.prompt
      .setText(`Đang giải quyết… ${Math.round(t * 100)}%`)
      .setPosition(seat.x, seat.y - TOILET_DISPLAY.h - 12)
      .setVisible(true);
    if (elapsed >= TOILET_DRAIN_MS) this.flush(seat);
  }

  /** Urge is gone: flush the bowl, celebrate, and stand the citizen back up. */
  private flush(seat: ToiletSpec) {
    useUi.getState().resetPoopUrge();
    play('toilet_flush');
    this.emitFlushFx(seat);
    useUi.getState().toast({
      kind: 'success',
      title: TOILET_RELIEF_MESSAGE,
      body: 'Thanh mắc ỉa đã về 0%. Rửa tay rồi đi tiếp nhé!',
    });
    this.finishUse();
  }

  /** Bubble burst + expanding ripple inside the bowl. */
  private emitFlushFx(seat: ToiletSpec) {
    if (useUi.getState().reducedMotion) return;
    const bowlY = seat.y - 20;
    const ripple = this.scene.add.ellipse(seat.x, bowlY, 10, 5, 0xffffff, 0).setDepth(seat.y + 40);
    ripple.setStrokeStyle(2, 0xd9edf7, 0.9);
    this.scene.tweens.add({
      targets: ripple,
      scaleX: 2.6,
      scaleY: 2.2,
      alpha: 0,
      duration: 520,
      onComplete: () => ripple.destroy(),
    });
    for (let i = 0; i < 7; i++) {
      const bubble = this.scene.add
        .circle(seat.x - 8 + i * 2.6, bowlY + 2, 1.4 + (i % 3) * 0.7, 0xd9edf7, 0.9)
        .setDepth(seat.y + 41);
      this.scene.tweens.add({
        targets: bubble,
        y: bowlY - 20 - (i % 4) * 4,
        alpha: 0,
        x: bubble.x + (i % 2 === 0 ? 3 : -3),
        duration: 420 + i * 40,
        delay: i * 30,
        onComplete: () => bubble.destroy(),
      });
    }
    // Water droplets kicked up out of the bowl.
    for (let i = 0; i < 6; i++) {
      const drop = this.scene.add
        .rectangle(seat.x + (i % 2 === 0 ? -5 : 5), bowlY - 2, 2, 2, 0x8fd3ef, 0.95)
        .setDepth(seat.y + 42)
        .setRotation(i);
      this.scene.tweens.add({
        targets: drop,
        y: bowlY - 14 - (i % 3) * 5,
        x: drop.x + (i % 2 === 0 ? -6 : 6),
        alpha: 0,
        duration: 460,
        delay: i * 25,
        onComplete: () => drop.destroy(),
      });
    }
  }

  private drawBar(seat: ToiletSpec, t: number) {
    const w = 48;
    const h = 6;
    const x = Math.round(seat.x - w / 2);
    const y = Math.round(seat.y - TOILET_DISPLAY.h - 28);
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
    if (!seat || !snap) return;
    if (Math.hypot(seat.x - snap.x, seat.y - snap.y) > this.radius) return;
    this.active = index;
    this.promptFor = -1;
    this.startedAt = 0;
    this.origin = { x: snap.x, y: snap.y };
    busyCount++;
    this.prompt.setVisible(false);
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
    this.prompt.setVisible(false);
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
    this.prompt.destroy();
    this.bar.destroy();
    this.backs.forEach((image) => image.destroy());
    this.fronts.forEach((image) => image.destroy());
    this.backs = [];
    this.fronts = [];
  }
}
