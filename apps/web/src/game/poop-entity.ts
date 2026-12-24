import {
  MAX_POOP_SKIDS_PER_SCENE,
  POOP_CLEAN_CLUSTER_RADIUS_PX,
  POOP_CLEAN_RADIUS_PX,
  POOP_MESS_FADE_MS,
  withinCleanRange,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { ensurePoopPileTexture, ensurePoopSkidTexture } from '../art/poop';

/**
 * Task 36 — persistent poop entities on the map.
 *
 * The session registry (`PoopRegistry`, pure data, no Phaser) owns every pile and skid smear for
 * the whole play session. A `PoopWorld` is the thin Phaser view attached to one scene: it renders
 * the records that belong to its scene and re-creates them when the player walks back in, so a
 * pile "tồn tại vĩnh viễn trong phiên chơi cho đến khi được dọn" without any server round-trip.
 */

/** Sprite depths: above the ground tile (-10) and below every avatar (depth = y). */
export const POOP_PILE_DEPTH = -2;
export const POOP_SKID_DEPTH = -4;

export type PoopKind = 'pile' | 'skid';

export interface PoopRecord {
  readonly id: string;
  readonly sceneKey: string;
  readonly kind: PoopKind;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly createdAt: number;
  /** Set on what a bang left; anything else stays until it is cleaned. */
  readonly expiresAt?: number;
  /** Whose bang left it: everybody has one such pile at most. */
  readonly owner?: string;
}

export interface SpawnPoopInput {
  sceneKey: string;
  x: number;
  y: number;
  kind?: PoopKind;
  rotation?: number;
  now?: number;
  lastsMs?: number;
  owner?: string;
}

let poopSeq = 0;

/** Monotonic id; deterministic enough for tests while never colliding in a session. */
export function nextPoopId(): string {
  poopSeq += 1;
  return `poop-${poopSeq}`;
}

/** Resets the id counter (tests only). */
export function resetPoopIds(): void {
  poopSeq = 0;
}

const round1 = (value: number): number => (Number.isFinite(value) ? Math.round(value * 10) / 10 : 0);

/** Pure, session-scoped store of every poop entity. No Phaser, no DOM — safe to unit test. */
export class PoopRegistry {
  private readonly records = new Map<string, PoopRecord>();

  spawn(input: SpawnPoopInput): PoopRecord {
    const createdAt = input.now ?? Date.now();
    if (input.owner)
      for (const old of this.records.values()) if (old.owner === input.owner) this.records.delete(old.id);
    const record: PoopRecord = {
      id: nextPoopId(),
      sceneKey: input.sceneKey,
      kind: input.kind ?? 'pile',
      x: round1(input.x),
      y: round1(input.y),
      rotation: Number.isFinite(input.rotation) ? input.rotation! : 0,
      createdAt,
      ...(input.lastsMs ? { expiresAt: createdAt + input.lastsMs } : {}),
      ...(input.owner ? { owner: input.owner } : {}),
    };
    this.records.set(record.id, record);
    if (record.kind === 'skid') this.trimSkids(record.sceneKey);
    return record;
  }

  all(sceneKey?: string): PoopRecord[] {
    const list = sceneKey
      ? [...this.records.values()].filter((r) => r.sceneKey === sceneKey)
      : [...this.records.values()];
    return list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  get(id: string): PoopRecord | undefined {
    return this.records.get(id);
  }

  count(sceneKey?: string, kind?: PoopKind): number {
    let total = 0;
    for (const record of this.records.values()) {
      if (sceneKey !== undefined && record.sceneKey !== sceneKey) continue;
      if (kind !== undefined && record.kind !== kind) continue;
      total += 1;
    }
    return total;
  }

  /** Closest cleanable entity to `x`/`y`, or null when none is in range. */
  nearest(sceneKey: string, x: number, y: number, radius = POOP_CLEAN_RADIUS_PX): PoopRecord | null {
    let best: PoopRecord | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const record of this.records.values()) {
      if (record.sceneKey !== sceneKey) continue;
      if (!withinCleanRange(x, y, record.x, record.y, radius)) continue;
      const dist = Math.hypot(record.x - x, record.y - y);
      if (dist < bestDist) {
        best = record;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Removes a single entity. Returns the removed record, or null when the id was unknown. */
  clean(id: string): PoopRecord | null {
    const record = this.records.get(id);
    if (!record) return null;
    this.records.delete(id);
    return record;
  }

  /**
   * Cleans everything within `radius` of the give point — one press wipes a whole skid smear
   * instead of forcing the player to chase forty individual marks.
   */
  cleanNear(sceneKey: string, x: number, y: number, radius = POOP_CLEAN_CLUSTER_RADIUS_PX): PoopRecord[] {
    const removed: PoopRecord[] = [];
    for (const record of [...this.records.values()]) {
      if (record.sceneKey !== sceneKey) continue;
      if (!withinCleanRange(x, y, record.x, record.y, radius)) continue;
      this.records.delete(record.id);
      removed.push(record);
    }
    return removed.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /** Drops the oldest skid smears once a scene exceeds the cap, so trails cannot leak memory. */
  trimSkids(sceneKey: string, max = MAX_POOP_SKIDS_PER_SCENE): number {
    const skids = this.all(sceneKey).filter((r) => r.kind === 'skid');
    if (skids.length <= max) return 0;
    const excess = skids.slice(0, skids.length - max);
    for (const record of excess) this.records.delete(record.id);
    return excess.length;
  }

  /** Drops what has had its time. */
  expire(now: number): number {
    let removed = 0;
    for (const record of this.records.values())
      if (record.expiresAt !== undefined && record.expiresAt <= now && this.records.delete(record.id))
        removed++;
    return removed;
  }

  clearScene(sceneKey: string): number {
    let removed = 0;
    for (const record of [...this.records.values()]) {
      if (record.sceneKey !== sceneKey) continue;
      this.records.delete(record.id);
      removed += 1;
    }
    return removed;
  }

  clear(): void {
    this.records.clear();
  }

  get size(): number {
    return this.records.size;
  }
}

/** The one registry shared by every scene for the whole play session. */
export const poopRegistry = new PoopRegistry();

/** Phaser view for a single scene. Reuses the session registry so piles survive map switches. */
export class PoopWorld {
  private readonly sprites = new Map<string, Phaser.GameObjects.Image>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly registry: PoopRegistry = poopRegistry,
  ) {
    this.sync();
  }

  get sceneKey(): string {
    return this.scene.scene.key;
  }

  /** Reconciles the on-screen sprites with the registry records for this scene. */
  sync(): void {
    const records = this.registry.all(this.sceneKey);
    const live = new Set(records.map((r) => r.id));
    for (const [id, sprite] of this.sprites) {
      if (live.has(id)) continue;
      sprite.destroy();
      this.sprites.delete(id);
    }
    for (const record of records) {
      if (this.sprites.has(record.id)) {
        const sprite = this.sprites.get(record.id)!;
        sprite.setPosition(record.x, record.y);
        continue;
      }
      this.sprites.set(record.id, this.createSprite(record));
    }
  }

  private createSprite(record: PoopRecord): Phaser.GameObjects.Image {
    const key =
      record.kind === 'pile' ? ensurePoopPileTexture(this.scene) : ensurePoopSkidTexture(this.scene);
    const sprite = this.scene.add
      .image(record.x, record.y, key)
      .setOrigin(0.5, 1)
      .setDepth(record.kind === 'pile' ? POOP_PILE_DEPTH : POOP_SKID_DEPTH);
    if (record.rotation) sprite.setRotation(record.rotation);
    if (record.kind === 'skid') sprite.setAlpha(0.92);
    return sprite;
  }

  /** What a bang leaves: a single pile that goes away by itself, instead of the same player's last one. */
  leavePile(owner: string, x: number, y: number, lastsMs: number): void {
    this.registry.spawn({ sceneKey: this.sceneKey, x, y, owner, lastsMs });
    this.sync();
  }

  /** Lets the pile of a bang fade and go. */
  update(now = Date.now()): void {
    if (this.registry.expire(now)) this.sync();
    for (const [id, sprite] of this.sprites) {
      const end = this.registry.get(id)?.expiresAt;
      if (end !== undefined && end - now < POOP_MESS_FADE_MS)
        sprite.setAlpha(Math.max(0, (end - now) / POOP_MESS_FADE_MS));
    }
  }

  /** Completing the crouched channel drops a permanent pile at the player's feet. */
  spawnPile(x: number, y: number): PoopRecord {
    const record = this.registry.spawn({ sceneKey: this.sceneKey, kind: 'pile', x, y });
    this.sync();
    return record;
  }

  /** A soiled player leaves a brown smear behind every `SOILED_SKID_INTERVAL_PX` walked. */
  dropSkid(x: number, y: number, rotation = 0): PoopRecord {
    const record = this.registry.spawn({ sceneKey: this.sceneKey, kind: 'skid', x, y, rotation });
    this.sync();
    return record;
  }

  /** Closest cleanable entity to the player, for the `[E] Dọn dẹp` prompt. */
  nearest(x: number, y: number): PoopRecord | null {
    return this.registry.nearest(this.sceneKey, x, y);
  }

  /** Cleans one entity by id. Returns true when something was actually removed. */
  clean(id: string): boolean {
    const removed = this.registry.clean(id);
    if (!removed) return false;
    this.sync();
    return true;
  }

  /**
   * Cleans everything close to the player (the pile plus its skid cluster). Returns the removed
   * records so the caller can report how much was tidied.
   */
  cleanNear(x: number, y: number): PoopRecord[] {
    const removed = this.registry.cleanNear(this.sceneKey, x, y);
    if (removed.length) this.sync();
    return removed;
  }

  destroy(): void {
    for (const sprite of this.sprites.values()) sprite.destroy();
    this.sprites.clear();
  }
}
