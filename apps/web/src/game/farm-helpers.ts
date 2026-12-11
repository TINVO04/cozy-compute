import {
  FARM_HELPERS,
  TILE,
  getAnyFarmPlotRect,
  getFarmPlotMapKind,
  helperScopeMatchesMap,
  type FarmHelperId,
  type FarmHelperState,
  type FarmMapKind,
  type FarmSnapshot,
} from '@cozy/game-data';
import Phaser from 'phaser';
import { useFarmUi, type FarmHelperMarker, type FarmNearbyTarget } from '../lib/farm-store';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { isPrimaryCanvasPointerEvent } from './farm-pointer';

type HumanHelperId = Exclude<FarmHelperId, 'ai_scarecrow'>;

const HUMAN_HELPER_IDS: readonly HumanHelperId[] = [
  'helper_waterer',
  'helper_harvester',
  'helper_rancher',
  'helper_botanist',
] as const;

interface PatrolWaypoint {
  x: number;
  y: number;
  workFacing: 0 | 1 | 2 | 3;
}

const FARM_PATROL_ROUTES: Record<HumanHelperId, readonly PatrolWaypoint[]> = {
  helper_waterer: [
    { x: 35.0 * TILE, y: 25.2 * TILE, workFacing: 0 },
    { x: 39.8 * TILE, y: 28.5 * TILE, workFacing: 1 },
    { x: 39.8 * TILE, y: 33.2 * TILE, workFacing: 2 },
    { x: 45.0 * TILE, y: 32.8 * TILE, workFacing: 0 },
    { x: 35.0 * TILE, y: 32.8 * TILE, workFacing: 0 },
  ],
  helper_harvester: [
    { x: 45.0 * TILE, y: 25.2 * TILE, workFacing: 0 },
    { x: 39.8 * TILE, y: 37.0 * TILE, workFacing: 1 },
    { x: 35.0 * TILE, y: 40.6 * TILE, workFacing: 3 },
    { x: 45.0 * TILE, y: 40.6 * TILE, workFacing: 3 },
    { x: 31.0 * TILE, y: 13.5 * TILE, workFacing: 3 }, // Silo drop-off stroll!
  ],
  helper_rancher: [
    { x: 14.5 * TILE, y: 24.5 * TILE, workFacing: 1 },
    { x: 14.5 * TILE, y: 30.0 * TILE, workFacing: 0 },
    { x: 20.5 * TILE, y: 29.6 * TILE, workFacing: 3 },
    { x: 14.5 * TILE, y: 36.5 * TILE, workFacing: 1 },
    { x: 20.5 * TILE, y: 40.8 * TILE, workFacing: 3 },
  ],
  helper_botanist: [
    { x: 54.0 * TILE, y: 21.5 * TILE, workFacing: 2 },
    { x: 54.0 * TILE, y: 26.5 * TILE, workFacing: 2 },
    { x: 54.0 * TILE, y: 31.5 * TILE, workFacing: 2 },
    { x: 54.0 * TILE, y: 37.5 * TILE, workFacing: 2 },
    { x: 54.0 * TILE, y: 17.0 * TILE, workFacing: 0 },
  ],
};

const VALLEY_PATROL_ROUTES: Record<HumanHelperId, readonly PatrolWaypoint[]> = {
  helper_waterer: [
    { x: 7.0 * TILE, y: 20.4 * TILE, workFacing: 0 },
    { x: 11.0 * TILE, y: 20.4 * TILE, workFacing: 0 },
    { x: 11.0 * TILE, y: 27.4 * TILE, workFacing: 3 },
    { x: 7.0 * TILE, y: 27.4 * TILE, workFacing: 3 },
  ],
  helper_harvester: [
    { x: 24.0 * TILE, y: 20.4 * TILE, workFacing: 0 },
    { x: 28.0 * TILE, y: 20.4 * TILE, workFacing: 0 },
    { x: 28.0 * TILE, y: 27.4 * TILE, workFacing: 3 },
    { x: 24.0 * TILE, y: 27.4 * TILE, workFacing: 3 },
    { x: 19.0 * TILE, y: 14.2 * TILE, workFacing: 3 },
  ],
  helper_rancher: [
    { x: 17.5 * TILE, y: 13.4 * TILE, workFacing: 0 },
    { x: 22.5 * TILE, y: 13.4 * TILE, workFacing: 0 },
    { x: 17.5 * TILE, y: 17.2 * TILE, workFacing: 2 },
  ],
  helper_botanist: [
    { x: 14.5 * TILE, y: 23.8 * TILE, workFacing: 1 },
    { x: 17.5 * TILE, y: 28.0 * TILE, workFacing: 0 },
    { x: 20.8 * TILE, y: 23.8 * TILE, workFacing: 2 },
    { x: 26.0 * TILE, y: 20.4 * TILE, workFacing: 0 },
  ],
};

const REST_SPOTS: Record<FarmMapKind, Record<HumanHelperId, { x: number; y: number }>> = {
  farm: {
    helper_waterer: { x: 8.6 * TILE, y: 11.4 * TILE },
    helper_harvester: { x: 10.2 * TILE, y: 11.4 * TILE },
    helper_rancher: { x: 4.8 * TILE, y: 11.4 * TILE },
    helper_botanist: { x: 6.4 * TILE, y: 11.4 * TILE },
  },
  farm_valley: {
    helper_waterer: { x: 17.4 * TILE, y: 11.4 * TILE },
    helper_harvester: { x: 19.2 * TILE, y: 11.4 * TILE },
    helper_rancher: { x: 21.0 * TILE, y: 11.4 * TILE },
    helper_botanist: { x: 22.6 * TILE, y: 11.4 * TILE },
  },
};

interface ActiveHelperActor {
  helperId: HumanHelperId;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Image | null;
  route: readonly PatrolWaypoint[];
  waypointIndex: number;
  state: 'walk' | 'work' | 'rest';
  workUntilMs: number;
  facing: 0 | 1 | 2 | 3;
  isActive: boolean;
  tier: number;
  overrideGoal?: { x: number; y: number } | null;
}

export function preloadFarmHelperAssets(scene: Phaser.Scene): void {
  for (const hid of HUMAN_HELPER_IDS) {
    const key = `farm:helper:${hid}`;
    if (!scene.textures.exists(key)) {
      scene.load.spritesheet(key, `/farm/sprites/${hid}.png`, { frameWidth: 32, frameHeight: 48 });
    }
  }
  if (!scene.textures.exists('farm:helper:ai_scarecrow')) {
    scene.load.spritesheet('farm:helper:ai_scarecrow', '/farm/sprites/ai_scarecrow.png', {
      frameWidth: 52,
      frameHeight: 72,
    });
  }
}

/**
 * Renders animated 2x Farm Helper NPCs visibly patrolling & working on valid aisles
 * and the 3-tier animated Smart AI Scarecrow based on authoritative FarmSnapshot state.
 */
export class FarmHelperVisualManager {
  public actors = new Map<HumanHelperId, ActiveHelperActor>();
  public aiScarecrowSprite: Phaser.GameObjects.Sprite | null = null;
  private scarecrowGlow: Phaser.GameObjects.Image | null = null;
  private scarecrowState: FarmHelperState | null = null;
  private markerAccMs = 0;
  private destroyed = false;

  constructor(
    private scene: Phaser.Scene,
    private mapKind: FarmMapKind,
  ) {}

  init(): void {
    for (const hid of HUMAN_HELPER_IDS) {
      this.scene.textures.get(`farm:helper:${hid}`)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }
    this.scene.textures.get('farm:helper:ai_scarecrow')?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    this.registerAnimations();
    this.initScarecrowSprite();
  }

  private registerAnimations(): void {
    for (const hid of HUMAN_HELPER_IDS) {
      const tex = `farm:helper:${hid}`;
      if (!this.scene.textures.exists(tex)) continue;
      for (let d = 0; d < 4; d++) {
        const off = d * 6;
        const idleKey = `${tex}:idle:${d}`;
        const walkKey = `${tex}:walk:${d}`;
        const workKey = `${tex}:work:${d}`;
        if (!this.scene.anims.exists(idleKey)) {
          this.scene.anims.create({
            key: idleKey,
            frames: this.scene.anims.generateFrameNumbers(tex, { frames: [off, off + 1] }),
            frameRate: 2,
            repeat: -1,
          });
        }
        if (!this.scene.anims.exists(walkKey)) {
          this.scene.anims.create({
            key: walkKey,
            frames: this.scene.anims.generateFrameNumbers(tex, { frames: [off + 2, off + 3] }),
            frameRate: 6,
            repeat: -1,
          });
        }
        if (!this.scene.anims.exists(workKey)) {
          this.scene.anims.create({
            key: workKey,
            frames: this.scene.anims.generateFrameNumbers(tex, { frames: [off + 4, off + 5] }),
            frameRate: 5,
            repeat: -1,
          });
        }
      }
    }

    const scTex = 'farm:helper:ai_scarecrow';
    if (this.scene.textures.exists(scTex)) {
      for (let tier = 1; tier <= 3; tier++) {
        const key = `${scTex}:lv${tier}`;
        const off = (tier - 1) * 4;
        if (!this.scene.anims.exists(key)) {
          this.scene.anims.create({
            key,
            frames: this.scene.anims.generateFrameNumbers(scTex, { start: off, end: off + 3 }),
            frameRate: 4 + tier,
            repeat: -1,
          });
        }
      }
    }
  }

  private scarecrowAnchor(): { x: number; y: number } {
    if (this.mapKind === 'farm_valley') {
      return { x: Math.round(30 * TILE), y: Math.round(8.7 * TILE) };
    }
    return { x: Math.round(40 * TILE), y: Math.round(25.6 * TILE) };
  }

  private initScarecrowSprite(): void {
    const pos = this.scarecrowAnchor();
    if (!this.scene.textures.exists('farm:helper:ai_scarecrow')) return;

    this.aiScarecrowSprite = this.scene.add
      .sprite(pos.x, pos.y, 'farm:helper:ai_scarecrow', 0)
      .setOrigin(0.5, 1)
      .setDepth(pos.y + 2)
      .setName(`${this.mapKind}:estate:ai_scarecrow`)
      .setVisible(this.mapKind === 'farm_valley');

    this.aiScarecrowSprite
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
        play('pop');
        useFarmUi.getState().requestFarmInteract(this.getScarecrowTarget());
      });
  }

  getScarecrowTarget(): FarmNearbyTarget {
    const pos = this.scarecrowAnchor();
    const rec = this.scarecrowState;
    const active = Boolean(rec && rec.isActive && !rec.isExpired && rec.energy > 0);
    return {
      kind: 'scarecrow',
      id: 'ai_scarecrow',
      poiId: 'valley_scarecrow_hub',
      label: active && rec ? `Bù Nhìn Trợ Lý AI (Lv.${rec.tier})` : 'Trạm Bù Nhìn Trợ Lý AI',
      sublabel:
        active && rec
          ? `Đang hoạt động · Năng lượng ${rec.energy}/${rec.maxEnergy}`
          : 'Kích hoạt để tưới & tăng chất lượng nông sản',
      actionHint: 'Mở Bảng Trợ Lý & Bù Nhìn AI',
      worldX: pos.x,
      worldY: pos.y + 10,
    };
  }

  syncFromSnapshot(snapshot: FarmSnapshot | null): void {
    if (this.destroyed || !this.scene.sys || this.scene.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
    const reduced = useUi.getState().reducedMotion;

    // 1. Sync Smart AI Scarecrow
    const scRec = snapshot?.helpers?.find((h) => h.helperId === 'ai_scarecrow') ?? null;
    this.scarecrowState = scRec;
    const scActive = Boolean(scRec && scRec.isActive && !scRec.isExpired && scRec.energy > 0);

    // Hide static main farm scarecrow whenever AI Scarecrow is hired!
    if (this.mapKind === 'farm') {
      const staticSc = this.scene.children.getByName(
        'farm:estate:scarecrow',
      ) as Phaser.GameObjects.Image | null;
      if (staticSc) staticSc.setVisible(!scRec);
    }

    if (this.aiScarecrowSprite && this.aiScarecrowSprite.active) {
      const show = this.mapKind === 'farm_valley' || Boolean(scRec);
      this.aiScarecrowSprite.setVisible(show);
      if (show) {
        const tier = scRec?.tier ?? (this.mapKind === 'farm_valley' && !snapshot ? 3 : 1);
        const animKey = `farm:helper:ai_scarecrow:lv${tier}`;
        this.aiScarecrowSprite.setAlpha(scActive || (!snapshot && this.mapKind === 'farm_valley') ? 1 : 0.65);
        if (
          !reduced &&
          (scActive || (!snapshot && this.mapKind === 'farm_valley')) &&
          this.scene.anims.exists(animKey)
        ) {
          if (this.aiScarecrowSprite.anims.currentAnim?.key !== animKey) {
            this.aiScarecrowSprite.play(animKey);
          }
        } else {
          this.aiScarecrowSprite.stop();
          this.aiScarecrowSprite.setFrame((tier - 1) * 4);
        }
      }
    }

    // 2. Sync Human Farm Helpers (strictly authentic to snapshot.helpers, fixing 'valley' <-> 'farm_valley' scope!)
    const desired = new Map<HumanHelperId, FarmHelperState>();
    if (snapshot?.helpers) {
      for (const h of snapshot.helpers) {
        if (h.helperId === 'ai_scarecrow') continue;
        if (helperScopeMatchesMap(h.assignedScope, this.mapKind)) {
          desired.set(h.helperId, h);
        }
      }
    }

    // Remove helpers no longer assigned to this map
    for (const [hid, actor] of this.actors.entries()) {
      if (!desired.has(hid)) {
        actor.sprite.destroy();
        actor.label.destroy();
        actor.badge?.destroy();
        this.actors.delete(hid);
      }
    }

    // Spawn or update active/resting helpers
    for (const [hid, rec] of desired.entries()) {
      const working = rec.isActive && !rec.isExpired && rec.energy > 0;
      const existing = this.actors.get(hid);
      if (existing) {
        existing.isActive = working;
        existing.tier = rec.tier;
        if (!working && existing.state !== 'rest') {
          const rest = REST_SPOTS[this.mapKind][hid];
          existing.state = 'rest';
          existing.sprite.setPosition(Math.round(rest.x), Math.round(rest.y));
          existing.sprite.setDepth(Math.round(rest.y));
          existing.facing = 0;
          this.playActorAnim(existing, 'idle');
        } else if (working && existing.state === 'rest') {
          existing.state = 'walk';
        }
        existing.badge?.setVisible(working);
        continue;
      }

      const texKey = `farm:helper:${hid}`;
      if (!this.scene.textures.exists(texKey)) continue;
      const route = this.mapKind === 'farm_valley' ? VALLEY_PATROL_ROUTES[hid] : FARM_PATROL_ROUTES[hid];
      const startPos = working ? route[0]! : REST_SPOTS[this.mapKind][hid];
      const def = FARM_HELPERS[hid];

      const sprite = this.scene.add
        .sprite(Math.round(startPos.x), Math.round(startPos.y), texKey, 0)
        .setOrigin(0.5, 0.92)
        .setDepth(Math.round(startPos.y))
        .setName(`${this.mapKind}:helper:${hid}`);

      const label = this.scene.add
        .text(Math.round(startPos.x), Math.round(startPos.y - 46), def.name, {
          fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
          fontSize: '10px',
          fontStyle: '600',
          color: '#fef9c3',
          backgroundColor: 'rgba(38, 30, 50, 0.78)',
          padding: { x: 4, y: 1 },
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(Math.round(startPos.y) + 22);

      const badge = this.scene.textures.exists('farm:icons')
        ? this.scene.add
            .image(Math.round(startPos.x), Math.round(startPos.y - 60), 'farm:icons', 17)
            .setOrigin(0.5, 1)
            .setScale(0.45)
            .setDepth(Math.round(startPos.y) + 24)
            .setVisible(working)
        : null;

      const actor: ActiveHelperActor = {
        helperId: hid,
        sprite,
        label,
        badge,
        route,
        waypointIndex: 0,
        state: working ? 'walk' : 'rest',
        workUntilMs: 0,
        facing: 0,
        isActive: working,
        tier: rec.tier,
      };

      sprite.setInteractive({ useHandCursor: true }).on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!isPrimaryCanvasPointerEvent(this.scene, pointer)) return;
        play('pop');
        useFarmUi.getState().requestFarmInteract(this.actorTarget(actor));
      });

      this.playActorAnim(actor, working ? 'walk' : 'idle');
      this.actors.set(hid, actor);
    }

    this.pushHelperMarkers();
  }

  private actorTarget(actor: ActiveHelperActor): FarmNearbyTarget {
    const def = FARM_HELPERS[actor.helperId];
    return {
      kind: 'helper',
      id: actor.helperId,
      poiId: 'valley_helper_lodge',
      label: `${def.name} (Lv.${actor.tier})`,
      sublabel: actor.isActive ? `${def.title} · Đang làm việc` : 'Đang nghỉ ngơi · Gia hạn ca làm',
      actionHint: 'Mở Bảng Quản Lý Trợ Lý',
      worldX: actor.sprite.x,
      worldY: actor.sprite.y,
    };
  }

  private playActorAnim(actor: ActiveHelperActor, kind: 'idle' | 'walk' | 'work'): void {
    const reduced = useUi.getState().reducedMotion;
    const tex = `farm:helper:${actor.helperId}`;
    const key = `${tex}:${kind}:${actor.facing}`;
    if (reduced) {
      actor.sprite.stop();
      actor.sprite.setFrame(actor.facing * 6 + (kind === 'work' ? 4 : 0));
      return;
    }
    if (this.scene.anims.exists(key) && actor.sprite.anims.currentAnim?.key !== key) {
      actor.sprite.play(key, true);
    }
  }

  getNearestTarget(x: number, y: number, radius = 2.4 * TILE): FarmNearbyTarget | null {
    let best: FarmNearbyTarget | null = null;
    let bestDist = radius;

    if (this.aiScarecrowSprite?.visible) {
      const scTarget = this.getScarecrowTarget();
      const d = Math.hypot(scTarget.worldX - x, scTarget.worldY - y);
      if (d < bestDist) {
        bestDist = d;
        best = { ...scTarget, distance: d };
      }
    }

    for (const actor of this.actors.values()) {
      const d = Math.hypot(actor.sprite.x - x, actor.sprite.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = { ...this.actorTarget(actor), distance: d };
      }
    }

    return best;
  }

  private pushHelperMarkers(): void {
    const markers: FarmHelperMarker[] = [];
    for (const actor of this.actors.values()) {
      markers.push({
        helperId: actor.helperId,
        mapKind: this.mapKind,
        col: Math.floor(actor.sprite.x / TILE),
        row: Math.floor(actor.sprite.y / TILE),
        active: actor.isActive,
      });
    }
    if (this.scarecrowState && this.aiScarecrowSprite?.visible) {
      const pos = this.scarecrowAnchor();
      markers.push({
        helperId: 'ai_scarecrow',
        mapKind: this.mapKind,
        col: Math.floor(pos.x / TILE),
        row: Math.floor(pos.y / TILE),
        active:
          this.scarecrowState.isActive && !this.scarecrowState.isExpired && this.scarecrowState.energy > 0,
      });
    }
    useFarmUi.getState().setHelperMarkers(markers);
  }

  /** Sends a live hired helper walking directly toward a real DB-worked plot when online tick executes! */
  dispatchRealWork(helperId?: FarmHelperId, plotIndices?: number[]): void {
    if (this.destroyed || !this.scene.sys?.isActive()) return;
    const validPlots = (plotIndices ?? []).filter((idx) => getFarmPlotMapKind(idx) === this.mapKind);
    const targetRect = validPlots.length > 0 ? getAnyFarmPlotRect(validPlots[0]!) : null;
    const goal = targetRect
      ? { x: targetRect.x + targetRect.w / 2, y: targetRect.y + targetRect.h + 6 }
      : null;

    if (helperId && helperId !== 'ai_scarecrow') {
      const actor = this.actors.get(helperId);
      if (actor && actor.isActive) {
        if (goal) actor.overrideGoal = goal;
        actor.state = 'walk';
      }
      return;
    }
    if (goal) {
      for (const actor of this.actors.values()) {
        if (
          actor.isActive &&
          (actor.helperId === 'helper_waterer' || actor.helperId === 'helper_harvester')
        ) {
          actor.overrideGoal = goal;
          actor.state = 'walk';
          break;
        }
      }
    }
  }

  update(time: number, delta: number): void {
    if (!this.scene.sys?.isActive()) return;
    const reduced = useUi.getState().reducedMotion;
    const dt = Math.min(delta, 50) / 1000;

    for (const actor of this.actors.values()) {
      if (!actor.sprite.active) continue;

      if (!actor.isActive || reduced) {
        actor.label.setPosition(Math.round(actor.sprite.x), Math.round(actor.sprite.y - 46));
        actor.badge?.setPosition(Math.round(actor.sprite.x), Math.round(actor.sprite.y - 60));
        continue;
      }

      if (actor.state === 'work') {
        if (time >= actor.workUntilMs) {
          actor.overrideGoal = null;
          actor.waypointIndex = (actor.waypointIndex + 1) % actor.route.length;
          actor.state = 'walk';
        }
      } else if (actor.state === 'walk') {
        const wp = actor.overrideGoal
          ? { x: actor.overrideGoal.x, y: actor.overrideGoal.y, workFacing: 3 as const }
          : actor.route[actor.waypointIndex]!;
        const dx = wp.x - actor.sprite.x;
        const dy = wp.y - actor.sprite.y;
        const dist = Math.hypot(dx, dy);
        const speed = (actor.overrideGoal ? 74 : 50) + actor.tier * 8;

        if (dist <= 6) {
          actor.sprite.setPosition(Math.round(wp.x), Math.round(wp.y));
          actor.facing = wp.workFacing;
          actor.state = 'work';
          actor.workUntilMs = time + 2400 + (actor.waypointIndex % 3) * 400;
          this.playActorAnim(actor, 'work');
        } else {
          const step = Math.min(dist, speed * dt);
          const nx = actor.sprite.x + (dx / dist) * step;
          const ny = actor.sprite.y + (dy / dist) * step;
          actor.sprite.setPosition(nx, ny);
          actor.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
          this.playActorAnim(actor, 'walk');
        }
      }

      const depth = Math.round(actor.sprite.y);
      if (actor.sprite.depth !== depth) actor.sprite.setDepth(depth);
      actor.label.setPosition(Math.round(actor.sprite.x), Math.round(actor.sprite.y - 46));
      if (actor.label.depth !== depth + 22) actor.label.setDepth(depth + 22);
      if (actor.badge && actor.badge.active) {
        const bob = Math.sin(time * 0.005 + actor.waypointIndex) * 2.5;
        actor.badge.setPosition(Math.round(actor.sprite.x), Math.round(actor.sprite.y - 60 + bob));
        if (actor.badge.depth !== depth + 24) actor.badge.setDepth(depth + 24);
      }
    }

    this.markerAccMs += delta;
    if (this.markerAccMs >= 450) {
      this.markerAccMs = 0;
      this.pushHelperMarkers();
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const actor of this.actors.values()) {
      actor.sprite.destroy();
      actor.label.destroy();
      actor.badge?.destroy();
    }
    this.actors.clear();
    this.aiScarecrowSprite?.destroy();
    this.aiScarecrowSprite = null;
    this.scarecrowGlow?.destroy();
    this.scarecrowGlow = null;
  }
}
