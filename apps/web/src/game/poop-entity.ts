import {
  PILE_NAME_REACH_PX,
  POOP_CLEAN_RADIUS_PX,
  SMEAR_FADE_MS,
  SMEAR_MS,
  withinCleanRange,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { ensurePoopPileTexture, ensurePoopSkidTexture } from '../art/poop';
import { timeAgo } from '../lib/time-ago';
import { createNameTag } from './name-tag';

/** Sprite depths: above the ground tile (-10) and below every avatar (depth = y). */
export const POOP_PILE_DEPTH = -2;
export const POOP_SKID_DEPTH = -4;
/** The name goes above everybody, or whoever stands there would hide it. */
const NOTE_DEPTH = 8900;
/** How long a request to clean may take before it is asked again. */
const ASK_AGAIN_MS = 800;

/** A pile as the room tells it. */
export interface PileInfo {
  readonly userId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

interface Pile extends PileInfo {
  readonly id: string;
  readonly sprite: Phaser.GameObjects.Image;
}

/**
 * What lies on the floor of one scene. The piles belong to the room, so everybody sees the same ones and
 * anybody can clean them; the smears of a job cut short are only drawn here, and dry up by themselves.
 */
export class PoopWorld {
  private readonly piles = new Map<string, Pile>();
  private note: { id: string; text: string; tags: Phaser.GameObjects.Image[] } | null = null;
  private asked: { id: string; at: number } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly selfUserId: () => string | undefined = () => undefined,
    private readonly clean: () => void = () => undefined,
  ) {}

  add(id: string, { userId, name, x, y, at }: PileInfo): void {
    if (this.piles.has(id)) return;
    const sprite = this.scene.add
      .image(x, y, ensurePoopPileTexture(this.scene))
      .setOrigin(0.5, 1)
      .setDepth(POOP_PILE_DEPTH);
    this.piles.set(id, { id, userId, name, x, y, at, sprite });
  }

  /** Cleaned, or gone to make room for a newer one. */
  remove(id: string): void {
    const pile = this.piles.get(id);
    if (!pile) return;
    this.piles.delete(id);
    this.fade(pile.sprite, 0, 450);
  }

  /** One smear behind whoever got up too early. */
  smear(x: number, y: number, rotation = 0): void {
    const sprite = this.scene.add
      .image(x, y, ensurePoopSkidTexture(this.scene))
      .setOrigin(0.5, 1)
      .setDepth(POOP_SKID_DEPTH)
      .setRotation(rotation)
      .setAlpha(0.92);
    this.fade(sprite, SMEAR_MS - SMEAR_FADE_MS, SMEAR_FADE_MS);
  }

  private fade(sprite: Phaser.GameObjects.Image, delay: number, duration: number): void {
    this.scene.tweens.add({
      targets: sprite,
      alpha: 0,
      delay,
      duration,
      onComplete: () => sprite.destroy(),
    });
  }

  /** Closest pile within `radius`, or null. */
  nearest(x: number, y: number, radius = POOP_CLEAN_RADIUS_PX): (PileInfo & { id: string }) | null {
    let best: Pile | null = null;
    for (const pile of this.piles.values()) {
      if (!withinCleanRange(x, y, pile.x, pile.y, radius)) continue;
      if (!best || Math.hypot(pile.x - x, pile.y - y) < Math.hypot(best.x - x, best.y - y)) best = pile;
    }
    return best;
  }

  /** Whether to ask the room now; false while the answer about that same pile is still on its way. */
  toClean(id: string, now = Date.now()): boolean {
    if (this.asked?.id === id && now - this.asked.at < ASK_AGAIN_MS) return false;
    this.asked = { id, at: now };
    return true;
  }

  /** Says whose the closest pile is, and since when; within reach also how to be rid of it, by key or by tap. */
  showNote(x: number, y: number): void {
    const pile = this.nearest(x, y, PILE_NAME_REACH_PX);
    const whose = pile && (pile.userId === this.selfUserId() ? 'bạn' : pile.name);
    const reach = pile !== null && this.nearest(x, y) === pile;
    const since = pile && timeAgo(new Date(pile.at).toISOString());
    const lines = pile ? [`Bãi của ${whose}`, reach ? `${since} · E để dọn` : since!] : [];
    const text = lines.join('\n');
    if ((this.note?.id ?? null) === (pile?.id ?? null) && (this.note?.text ?? '') === text) return;
    this.note?.tags.forEach((tag) => tag.destroy());
    this.note = pile
      ? {
          id: pile.id,
          text,
          tags: [
            createNameTag(this.scene, lines[0]!, 'prompt', pile.y - 41),
            createNameTag(this.scene, lines[1]!, 'status', pile.y - 29),
          ],
        }
      : null;
    this.note?.tags.forEach((tag) => tag.setX(pile!.x).setDepth(NOTE_DEPTH));
    if (reach) this.note?.tags[1]!.setInteractive({ useHandCursor: true }).on('pointerdown', this.clean);
  }

  destroy(): void {
    for (const pile of this.piles.values()) pile.sprite.destroy();
    this.piles.clear();
    this.note?.tags.forEach((tag) => tag.destroy());
    this.note = null;
  }
}
