import { onPage } from './view';
import type Phaser from 'phaser';
import {
  CAVE_THINGS,
  GOALS,
  KEG_FUSE_MS,
  POISE,
  ROOM_KINDS,
  TWISTS,
  CAVE_GATE,
  caveAttackGeometry,
  caveFloorLayout,
  christmasIn,
  getBienHoaDateKey,
  getCaveWeapon,
  type CaveChest,
  type CaveEffect,
  type CaveEliteAffix,
  type CaveEnemy,
  type CaveHazard,
  type CaveProjectile,
  type CaveSnapshot,
  type CaveWeapon,
  SOULS,
} from '@cozy/game-data';
import {
  caveEnemyStateAnimKey,
  enemyBiomeTint,
  enemyHpOffsetY,
  enemyScaleFor,
  enemyShadowSize,
  ensureCaveEnemyKind,
  ensureCaveEnemyTextures,
  resolveCaveEnemySpriteVariant,
  type CaveEnemyAnimState,
  type CaveEnemySpriteVariant,
} from '../art/cave-enemies';
import { paintCaveThing, paintSpikesOut, THING_FOOT, THING_WORDS, thingLook } from '../art/cave-things';
import { CaveHall, type Pose } from './cave-hall';
import {
  paintCaveChest,
  paintCaveOre,
  paintCaveShrine,
  paintCaveCore,
  paintCaveDoor,
} from '../art/cave-world';
import { useUi } from '../lib/store';
import { play } from '../lib/sound';
import { flyShot } from './shots';
import {
  playCatchBurstVfx,
  playConfettiVfx,
  playFireworkVfx,
  playHealingBloomVfx,
  playHitSparkVfx,
  playPoofVfx,
  spawnPixelFx,
  type PixelFxName,
} from './vfx';

type PlayerRef = {
  x: number;
  y: number;
  sprite?: Phaser.GameObjects.Sprite;
  container?: Phaser.GameObjects.Container;
  /** How high above the feet an arrow lies on the string. */
  bowHeight?: number;
};

type Actor = {
  /** How it is shown while it makes its entrance. */
  pose?: Pose | null;
  poseUntil?: number;
  sprite: Phaser.GameObjects.Sprite;
  variant: CaveEnemySpriteVariant;
  animState: CaveEnemyAnimState;
  shadow: Phaser.GameObjects.Ellipse;
  hp: Phaser.GameObjects.Graphics;
  badge: Phaser.GameObjects.Image | null;
  nameplate: Phaser.GameObjects.Text | null;
  x: number;
  y: number;
  prevServerX: number;
  prevServerY: number;
  facingLeft: boolean;
  hit: number;
  hitStopUntil: number;
  dead: boolean;
  phase: number;
  lastHp: number;
  hpDrawKey: string;
  isBoss: boolean;
  isElite: boolean;
};

type LiveProjectile = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  kind: CaveProjectile['kind'];
  expiresAt: number;
  sprite: Phaser.GameObjects.Sprite | null;
};

const WEAPON_SLASH_COLOR: Record<string, number> = {
  training: 0xfde6c4,
  crystal: 0x5eead4,
  ancient: 0xf43f5e,
  flame: 0xf97316,
};
const slashColorOf = (weapon: CaveWeapon) => WEAPON_SLASH_COLOR[weapon] ?? getCaveWeapon(weapon).color;

const AFFIX_VISUAL: Record<CaveEliteAffix, { color: number; accent: number; tag: string }> = {
  swift: { color: 0x22d3ee, accent: 0xa5f3fc, tag: '⚡ Thần Tốc' },
  volatile: { color: 0xf97316, accent: 0xfca5a5, tag: '🔥 Bộc Phá' },
  shielded: { color: 0xfbbf24, accent: 0x38bdf8, tag: '🛡 Hộ Giáp' },
  blink: { color: 0xc084fc, accent: 0xf0abfc, tag: '🌀 Hư Không' },
};

function setDepthSafe(obj: { depth: number; setDepth: (d: number) => unknown }, depth: number) {
  if (obj.depth !== depth) obj.setDepth(depth);
}

/** From the top of the thief's picture down to where a hat rests. */
const HAT_DOWN = 48;
/** What the smaller blow of each guardian bursts into, by the colour it goes by. */
const FALLS: Readonly<Record<number, PixelFxName | undefined>> = {
  0x2dd4bf: 'splash',
  0xf59e0b: 'heavy-landing',
  0xa3e635: 'acid-splash',
  0x7dd3fc: 'frost-nova',
  0xf97316: 'fire-ring',
  0xc084fc: 'shadow-rift',
};

export class CavePresentation {
  private actors = new Map<string, Actor>();
  private ores = new Map<string, Phaser.GameObjects.Image>();
  private liveProjectiles = new Map<string, LiveProjectile>();
  private hazardFirstSeen = new Map<string, number>();
  private seenOreIds = new Set<string>();
  private seenEnemyIds = new Set<string>();
  private seenProjectileIds = new Set<string>();
  private seenHazardIds = new Set<string>();
  private transientObjects = new Set<Phaser.GameObjects.GameObject>();
  private transientTimers = new Set<Phaser.Time.TimerEvent>();
  private boundPlayerContainer: Phaser.GameObjects.Container | null = null;
  private chestSprite: Phaser.GameObjects.Image | null = null;
  private chestTag: Phaser.GameObjects.Text | null = null;
  private chestTexKey = '';
  private shrineSprite: Phaser.GameObjects.Image | null = null;
  private shrineTag: Phaser.GameObjects.Text | null = null;
  private shrineTexKey = '';
  /** Which room of the expedition this is; another one has other things in it. */
  private roomKey = '';
  /** The days of red hats and ribbons. */
  private readonly christmas = christmasIn(getBienHoaDateKey());
  private readonly doors = new Map<
    string,
    { arch: Phaser.GameObjects.Image; sign: Phaser.GameObjects.Text }
  >();
  private core: Phaser.GameObjects.Image | null = null;
  private readonly things = new Map<
    string,
    { image: Phaser.GameObjects.Image; words: Phaser.GameObjects.Text }
  >();
  private hazardsGfx: Phaser.GameObjects.Graphics;
  private warnings: Phaser.GameObjects.Graphics;
  private telegraphs: Phaser.GameObjects.Graphics;
  private telegraphOverlay: Phaser.GameObjects.Graphics;
  private projectileGfx: Phaser.GameObjects.Graphics;
  private telegraphTop: Phaser.GameObjects.Graphics;
  private offscreenWarnings: Phaser.GameObjects.Graphics;
  private motes: Phaser.GameObjects.Graphics;
  private hadHazards = false;
  private hadWarnings = false;
  private hadTelegraphs = false;
  private hadProjectiles = false;
  private hadOffscreen = false;
  private frameDrewHazards = false;
  private frameDrewWarnings = false;
  private frameDrewTelegraphs = false;
  private frameDrewProjectiles = false;
  private frameDrewOffscreen = false;
  private lastMotesDrawAt = -Infinity;
  private drewStaticMotesKey = '';
  private lastCombatNow = 0;
  private clockOffsetMs = 0;
  private mockFixedClock: number | null = null;
  private lastProjectileSource: readonly CaveProjectile[] | undefined = undefined;
  private windupSfxPlayed = new Map<string, number>();
  private lastTelegraphSfxAt = 0;
  private floor = -1;
  private currentWeapon: CaveWeapon = 'training';
  private swing = 0;

  private readonly hall: CaveHall;

  constructor(
    private scene: Phaser.Scene,
    private player: () => PlayerRef | null,
    /** A guardian comes in, or falls: the camera and the page have their part in it. */
    private onShow: (show: {
      kind: 'enter' | 'fall';
      name: string;
      at: { x: number; y: number };
    }) => void = () => undefined,
  ) {
    this.hall = new CaveHall(scene);
    // Register all 12 16-frame monster & bespoke Mini-Boss spritesheets, 48 state animations, and badges.
    ensureCaveEnemyTextures(scene);
    this.hazardsGfx = scene.add.graphics().setDepth(-12);
    this.warnings = scene.add.graphics().setDepth(-2);
    // Dedicated ground telegraph layer cleanly above floor/hazards/ambient halos, below upright actors.
    this.telegraphs = scene.add.graphics().setDepth(4);
    // High-visibility telegraph overlay ABOVE pillars, mushrooms, shadows & giant bosses (below projectiles at 910).
    this.telegraphOverlay = scene.add.graphics().setDepth(850);
    // Crisp traveling projectiles layer cleanly above floor & telegraph overlays, below top warning badges.
    this.projectileGfx = scene.add.graphics().setDepth(910);
    // Overhead warning markers ("!" triangle + lock-on indicators) always legible above actors & obstacles.
    this.telegraphTop = scene.add.graphics().setDepth(960);
    // Screen-space off-screen edge warning chevrons whenever a winding-up hazard is outside the camera view.
    this.offscreenWarnings = scene.add.graphics().setDepth(970).setScrollFactor(0);
    this.motes = scene.add.graphics().setDepth(950);
  }

  /** Where somebody is seen to stand at the moment. */
  placeOf(id: string): { x: number; y: number } | undefined {
    const a = this.actors.get(id);
    return a && !a.dead ? { x: a.x, y: a.y } : undefined;
  }

  public bindPlayerContainer(container: Phaser.GameObjects.Container | null) {
    this.boundPlayerContainer = container;
  }

  private isReducedMotion(): boolean {
    return useUi.getState().reducedMotion;
  }

  private prepareHazards() {
    if (!this.frameDrewHazards) {
      this.hazardsGfx.clear();
      this.frameDrewHazards = true;
      this.hadHazards = true;
    }
  }

  private prepareWarnings() {
    if (!this.frameDrewWarnings) {
      this.warnings.clear();
      this.frameDrewWarnings = true;
      this.hadWarnings = true;
    }
  }

  private prepareTelegraphs() {
    if (!this.frameDrewTelegraphs) {
      this.telegraphs.clear();
      this.telegraphOverlay.clear();
      this.telegraphTop.clear();
      this.frameDrewTelegraphs = true;
      this.hadTelegraphs = true;
    }
  }

  private prepareProjectiles() {
    if (!this.frameDrewProjectiles) {
      this.projectileGfx.clear();
      this.frameDrewProjectiles = true;
      this.hadProjectiles = true;
    }
  }

  private prepareOffscreen() {
    if (!this.frameDrewOffscreen) {
      this.offscreenWarnings.clear();
      this.frameDrewOffscreen = true;
      this.hadOffscreen = true;
    }
  }

  private isSceneActive(): boolean {
    return typeof this.scene.scene?.isActive === 'function' ? this.scene.scene.isActive() : true;
  }

  private getPlayerSprite(): Phaser.GameObjects.Sprite | null {
    const ref = this.player();
    if (ref?.sprite?.active) return ref.sprite;
    const container = this.boundPlayerContainer ?? ref?.container;
    if (!container?.active || !Array.isArray(container.list)) return null;
    for (const child of container.list) {
      if (child.type === 'Sprite' && child.active) {
        return child as Phaser.GameObjects.Sprite;
      }
    }
    return null;
  }

  private resolveClockNow(snapshot: CaveSnapshot): number {
    const combatNow = snapshot.combat?.now;
    const localNow = Date.now();
    if (typeof combatNow === 'number' && combatNow > 0) {
      // Only headless visual preview fixtures use small synthetic timestamps (< 1e12).
      // Real epoch timestamps ALWAYS use localNow + clockOffsetMs so client clock skew >60s never freezes telegraph fills!
      if (combatNow < 1_000_000_000_000) {
        this.mockFixedClock = combatNow;
        return combatNow;
      }
      this.mockFixedClock = null;
      if (combatNow !== this.lastCombatNow) {
        this.lastCombatNow = combatNow;
        this.clockOffsetMs = combatNow - localNow;
      }
      return localNow + this.clockOffsetMs;
    }
    return this.mockFixedClock ?? localNow + this.clockOffsetMs;
  }

  private trackTransient<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.transientObjects.add(obj);
    obj.once('destroy', () => {
      this.transientObjects.delete(obj);
    });
    return obj;
  }

  private trackTimer(delayMs: number, cb: () => void): Phaser.Time.TimerEvent {
    const ev = this.scene.time.delayedCall(delayMs, () => {
      this.transientTimers.delete(ev);
      if (!this.isSceneActive()) return;
      cb();
    });
    this.transientTimers.add(ev);
    return ev;
  }

  private clearTransients() {
    for (const ev of Array.from(this.transientTimers)) {
      ev.remove(false);
    }
    this.transientTimers.clear();
    for (const obj of Array.from(this.transientObjects)) {
      this.scene.tweens?.killTweensOf?.(obj);
      if (obj.active) obj.destroy();
    }
    this.transientObjects.clear();
    const pSprite = this.getPlayerSprite();
    if (pSprite?.active) {
      this.scene.tweens?.killTweensOf?.(pSprite);
      pSprite.x = 0;
    }
  }

  private clearProjectiles() {
    for (const lp of this.liveProjectiles.values()) {
      if (lp.sprite?.active) lp.sprite.destroy();
    }
    this.liveProjectiles.clear();
    this.lastProjectileSource = undefined;
    if (this.hadProjectiles) {
      this.projectileGfx.clear();
      this.hadProjectiles = false;
    }
  }

  reset() {
    this.clearTransients();
    this.hall.reset();
    this.clearProjectiles();
    this.hazardFirstSeen.clear();
    for (const a of this.actors.values()) {
      this.scene.tweens?.killTweensOf?.(a.sprite);
      a.sprite.destroy();
      a.shadow.destroy();
      a.hp.destroy();
      a.badge?.destroy();
      a.nameplate?.destroy();
    }
    this.actors.clear();
    for (const o of this.ores.values()) o.destroy();
    this.ores.clear();
    this.clearThings();
    for (const door of this.doors.values()) {
      door.arch.destroy();
      door.sign.destroy();
    }
    this.doors.clear();
    this.core?.destroy();
    this.core = null;
    this.chestSprite?.destroy();
    this.chestSprite = null;
    this.chestTag?.destroy();
    this.chestTag = null;
    this.chestTexKey = '';
    this.shrineSprite?.destroy();
    this.shrineSprite = null;
    this.shrineTag?.destroy();
    this.shrineTag = null;
    this.shrineTexKey = '';
    this.hazardsGfx.clear();
    this.warnings.clear();
    this.telegraphs.clear();
    this.telegraphOverlay.clear();
    this.telegraphTop.clear();
    this.offscreenWarnings.clear();
    this.motes.clear();
    this.hadHazards = false;
    this.hadWarnings = false;
    this.hadTelegraphs = false;
    this.hadProjectiles = false;
    this.hadOffscreen = false;
    this.lastMotesDrawAt = -Infinity;
    this.drewStaticMotesKey = '';
    this.windupSfxPlayed.clear();
  }

  update(state: CaveSnapshot, time: number, delta: number) {
    const roomKey = `${state.floor}:${state.trip ? `${state.trip.region}:${state.trip.room}` : ''}`;
    if (this.roomKey !== roomKey) {
      this.reset();
      this.roomKey = roomKey;
      this.floor = state.floor;
    }
    if (state.account?.weapon) {
      this.currentWeapon = state.account.weapon;
    }

    const ui = useUi.getState();
    const reduced = ui.reducedMotion;
    const isPerf = ui.graphicsQuality === 'performance';
    const layout = state.layout ?? caveFloorLayout(state.floor);
    const biome = state.biome ?? layout.biome;
    const now = this.resolveClockNow(state);

    this.frameDrewHazards = false;
    this.frameDrewWarnings = false;
    this.frameDrewTelegraphs = false;
    this.frameDrewProjectiles = false;
    this.frameDrewOffscreen = false;

    const hazards = state.hazards ?? layout.hazards;

    // Throttle ambient motes Graphics redraw to 20Hz (90ms in performance mode; 1 static frame in reducedMotion)
    let redrawMotes = false;
    if (reduced) {
      const staticKey = `${state.floor}:${state.cleared ? 1 : 0}:${hazards.length}:${state.ores.length}:${state.enemies.length}`;
      if (this.drewStaticMotesKey !== staticKey) {
        this.drewStaticMotesKey = staticKey;
        redrawMotes = true;
      }
    } else {
      this.drewStaticMotesKey = '';
      const motesCadence = isPerf ? 90 : 50;
      if (time - this.lastMotesDrawAt >= motesCadence) {
        this.lastMotesDrawAt = time;
        redrawMotes = true;
      }
    }
    if (redrawMotes) {
      this.motes.clear();
    }

    // 1. Animated Hazards (Permanent biome hazards + dynamic temporary venom/lava pools with expiresAt)
    this.drawHazards(hazards, now, time, reduced, redrawMotes);

    // 2. Campfire flames, Ancient Gate seal, Wall Torches & Biome-specific ambient particles
    this.drawTorchesAndAtmosphere(
      state,
      layout,
      biome.palette.accentHex,
      biome.particleKind,
      time,
      reduced,
      redrawMotes,
      isPerf,
    );

    // 3. Floor Treasure Chest (Y-sorted)
    this.syncChest(state.chest ?? null, time, reduced);

    // 4. What a quiet room is there for: the spring, the trader, something strange
    const kind = state.trip?.kind;
    const quiet = kind === 'rest' || kind === 'trader' || kind === 'mystery' ? kind : null;
    this.syncShrine(
      quiet ? layout.shrinePos : null,
      biome.palette.accent,
      biome.palette.accentHex,
      quiet ? ROOM_KINDS[quiet].name : '',
      time,
      reduced,
    );
    this.syncCore(state, time, reduced);
    this.syncThings(state, now, time, reduced, redrawMotes);
    this.hall.update(state, layout, now, time, reduced);

    // 5. 5-Tier Ore Nodes (Y-sorted)
    this.syncOres(state, time, reduced, redrawMotes);

    // 6. All 12 Enemy/Mini-Boss 16-Frame State Machines, Elite Affixes, Status FX & 5-Shape Telegraphs
    this.syncEnemies(state, biome.id, now, time, delta, reduced, redrawMotes);

    // 7. Real Traveling Projectiles with 60 FPS velocity extrapolation between server snapshots
    this.syncProjectiles(state.projectiles, now, time, delta, reduced);

    // 8. The doors of a finished room
    this.syncDoors(state, time, reduced, redrawMotes);

    // Dirty-guarded cleanup: only clear layers that previously had geometry and drew 0 items this frame.
    if (!this.frameDrewHazards && this.hadHazards) {
      this.hazardsGfx.clear();
      this.hadHazards = false;
    }
    if (!this.frameDrewWarnings && this.hadWarnings) {
      this.warnings.clear();
      this.hadWarnings = false;
    }
    if (!this.frameDrewTelegraphs && this.hadTelegraphs) {
      this.telegraphs.clear();
      this.telegraphOverlay.clear();
      this.telegraphTop.clear();
      this.hadTelegraphs = false;
    }
    if (!this.frameDrewProjectiles && this.hadProjectiles) {
      this.projectileGfx.clear();
      this.hadProjectiles = false;
    }
    if (!this.frameDrewOffscreen && this.hadOffscreen) {
      this.offscreenWarnings.clear();
      this.hadOffscreen = false;
    }
  }

  private drawHazards(
    hazards: readonly CaveHazard[],
    now: number,
    time: number,
    reduced: boolean,
    redrawMotes: boolean,
  ) {
    if (hazards.length === 0) {
      if (this.hazardFirstSeen.size > 0) this.hazardFirstSeen.clear();
      return;
    }
    const t = reduced ? 0 : time * 0.0025;
    this.seenHazardIds.clear();

    for (let idx = 0; idx < hazards.length; idx++) {
      const h = hazards[idx]!;
      this.seenHazardIds.add(h.id);

      let alphaScale = 1;
      const isTemporary = h.expiresAt !== undefined;
      if (isTemporary) {
        if (now >= h.expiresAt!) continue;
        let firstSeen = this.hazardFirstSeen.get(h.id);
        if (firstSeen === undefined) {
          firstSeen = time;
          this.hazardFirstSeen.set(h.id, firstSeen);
        }
        const fadeIn = reduced ? 1 : Math.min(1, Math.max(0.25, (time - firstSeen) / 240));
        const remMs = h.expiresAt! - now;
        const fadeOut = remMs < 650 ? Math.max(0.15, remMs / 650) : 1;
        alphaScale = fadeIn * fadeOut;
      }

      this.prepareHazards();
      const r = h.radius;
      const ry = r * 0.6;
      const pulse = reduced ? 0.5 : 0.5 + Math.sin(t * 2 + idx * 1.7) * 0.5;

      if (h.kind === 'ember') {
        this.hazardsGfx
          .fillStyle(0xf97316, (0.14 + pulse * 0.08) * alphaScale)
          .fillEllipse(h.x, h.y, r * 1.8, ry * 1.8);
        const flames = Math.min(12, Math.round(r / 9));
        for (let i = 0; i < flames; i++) {
          const a = i * 2.4 + idx;
          const far = 0.25 + ((i * 0.37) % 0.6);
          const [fx, fy] = [h.x + Math.cos(a) * r * far, h.y + Math.sin(a) * ry * far];
          const tall = reduced ? 9 : 7 + Math.abs(Math.sin(time * 0.011 + i * 1.9)) * 8;
          this.hazardsGfx
            .fillStyle(0xf97316, 0.85 * alphaScale)
            .fillTriangle(fx - 5, fy, fx + 5, fy, fx, fy - tall);
          this.hazardsGfx
            .fillStyle(0xfde68a, 0.9 * alphaScale)
            .fillTriangle(fx - 2, fy, fx + 2, fy, fx, fy - tall * 0.55);
        }
        continue;
      }
      if (h.kind === 'healing_spring') {
        const ringProg = reduced ? 0.65 : (time * 0.0005 + idx * 0.37) % 1;
        this.hazardsGfx
          .lineStyle(2, 0x5eead4, (0.35 + pulse * 0.3) * alphaScale)
          .strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        this.hazardsGfx
          .lineStyle(1.5, 0xa7f3d0, (1 - ringProg) * 0.75 * alphaScale)
          .strokeEllipse(h.x, h.y, r * (0.4 + ringProg * 1.4), ry * (0.4 + ringProg * 1.4));
        if (redrawMotes) {
          for (let i = 0; i < 4; i++) {
            const ang = i * (Math.PI / 2) + t * 0.6;
            const sx = h.x + Math.cos(ang) * (r * 0.55);
            const sy = h.y + Math.sin(ang) * (ry * 0.5) - (reduced ? 4 : (time * 0.02 + i * 11) % 18);
            this.motes.fillStyle(0x6ee7b7, 0.75 * alphaScale).fillRect(sx - 2, sy, 5, 1);
            this.motes.fillStyle(0x6ee7b7, 0.75 * alphaScale).fillRect(sx, sy - 2, 1, 5);
          }
        }
      } else if (h.kind === 'lava_pool') {
        this.hazardsGfx
          .lineStyle(isTemporary ? 2.6 : 2, 0xf97316, (0.42 + pulse * 0.36) * alphaScale)
          .strokeEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx
          .fillStyle(0xef4444, (isTemporary ? 0.18 : 0.1) + pulse * 0.12 * alphaScale)
          .fillEllipse(h.x, h.y, r * 1.72, ry * 1.72);
        if (isTemporary) {
          this.hazardsGfx
            .lineStyle(1.4, 0xfef08a, (0.45 + pulse * 0.35) * alphaScale)
            .strokeEllipse(h.x, h.y, r * 1.45, ry * 1.45);
        }
        const bubbleCount = isTemporary ? 5 : 3;
        for (let i = 0; i < bubbleCount; i++) {
          const bx = h.x + Math.cos(idx * 3 + i * 2.1) * (r * 0.45);
          const by = h.y + Math.sin(idx * 2 + i * 2.4) * (ry * 0.4);
          const br = 2 + (reduced ? 2 : Math.abs(Math.sin(t * 2.4 + i * 1.8)) * 4.5);
          this.hazardsGfx.lineStyle(1.5, 0xfef08a, 0.78 * alphaScale).strokeCircle(bx, by, br);
        }
      } else if (h.kind === 'poison_spore') {
        this.hazardsGfx
          .fillStyle(0x84cc16, (isTemporary ? 0.17 : 0.09) + pulse * 0.09 * alphaScale)
          .fillEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx
          .lineStyle(isTemporary ? 2.4 : 1.5, 0xa3e635, (0.42 + pulse * 0.34) * alphaScale)
          .strokeEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        if (isTemporary) {
          this.hazardsGfx
            .lineStyle(1.4, 0xd9f99d, (0.5 + pulse * 0.35) * alphaScale)
            .strokeEllipse(h.x, h.y, r * 1.38, ry * 1.38);
        }
        if (redrawMotes) {
          const sporeCount = isTemporary ? 6 : 5;
          for (let i = 0; i < sporeCount; i++) {
            const ang = (i * Math.PI * 2) / sporeCount + t * 0.65;
            const sx = h.x + Math.cos(ang) * (r * 0.56);
            const sy = h.y + Math.sin(ang) * (ry * 0.52) - (reduced ? 3 : (time * 0.018 + i * 8) % 15);
            this.motes.fillStyle(0xbef264, 0.65 * alphaScale).fillCircle(sx, sy, isTemporary ? 2.6 : 2.2);
          }
        }
      } else if (h.kind === 'frost_patch') {
        this.hazardsGfx
          .fillStyle(0x38bdf8, (0.12 + pulse * 0.06) * alphaScale)
          .fillEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx
          .lineStyle(1.5, 0xbae6fd, (0.55 + pulse * 0.25) * alphaScale)
          .strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        this.hazardsGfx.lineStyle(1, 0xe0f2fe, 0.5 * alphaScale);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + (reduced ? 0 : t * 0.12);
          this.hazardsGfx.lineBetween(h.x, h.y, h.x + Math.cos(a) * r * 0.65, h.y + Math.sin(a) * ry * 0.65);
        }
      } else if (h.kind === 'void_rift') {
        this.hazardsGfx
          .fillStyle(0x581c87, (0.18 + pulse * 0.12) * alphaScale)
          .fillEllipse(h.x, h.y, r * 1.85, ry * 1.85);
        this.hazardsGfx
          .lineStyle(2, 0xe879f9, (0.55 + pulse * 0.35) * alphaScale)
          .strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        const rot = reduced ? 0 : t * 1.2;
        this.hazardsGfx.lineStyle(2, 0x38bdf8, 0.7 * alphaScale);
        this.hazardsGfx.beginPath();
        this.hazardsGfx.arc(h.x, h.y, r * 0.45, rot, rot + Math.PI * 1.15);
        this.hazardsGfx.strokePath();
      }
    }

    if (this.hazardFirstSeen.size > 0) {
      for (const id of this.hazardFirstSeen.keys()) {
        if (!this.seenHazardIds.has(id)) {
          this.hazardFirstSeen.delete(id);
        }
      }
    }
  }

  private drawTorchesAndAtmosphere(
    state: CaveSnapshot,
    layout: ReturnType<typeof caveFloorLayout>,
    accentHex: number,
    particleKind: string,
    time: number,
    reduced: boolean,
    redrawMotes: boolean,
    isPerf: boolean,
  ) {
    const flicker = reduced ? 0.5 : 0.5 + Math.sin(time / 170) * 0.22 + Math.sin(time / 79) * 0.14;

    // Warm/biome lantern halos & animated flame tips
    if (layout.torches.length > 0) {
      this.prepareWarnings();
      for (const torch of layout.torches) {
        const r = torch.radius * 0.65;
        this.warnings
          .fillStyle(torch.color, 0.04 + flicker * 0.03)
          .fillEllipse(torch.x, torch.y, r * 1.4, r * 0.9);
        if (redrawMotes) {
          this.motes.fillStyle(0xfff4cc, 0.38 + flicker * 0.34).fillRect(torch.x - 1, torch.y - 4, 2, 5);
        }
      }
    }

    // Floor 0 Special Landmarks: Cozy Flickering Campfire Flames, Forge Chimney Sparks & Smoke, Furnace Spill, and Ancient Gate Portal!
    if (layout.isCamp) {
      const fx = 612;
      const fy = 569;
      const sway = reduced ? 0 : Math.sin(time / 95) * 2.5;
      const hBoost = reduced ? 0 : Math.sin(time / 68) * 3;
      this.prepareWarnings();
      this.warnings.fillStyle(0xff8c2b, 0.08 + flicker * 0.05).fillEllipse(fx, fy + 4, 150, 88);
      this.warnings.fillStyle(0xff8f2b, 0.09 + flicker * 0.06).fillEllipse(603, 304, 134, 62);
      this.warnings.fillStyle(0xffd466, 0.06 + flicker * 0.05).fillEllipse(603, 292, 72, 30);

      if (redrawMotes) {
        const chX = 604;
        const chY = 78;
        for (let i = 0; i < 5; i++) {
          const p = reduced ? 0.16 + i * 0.18 : (time * 0.00032 + i * 0.2) % 1;
          const sx = chX + p * 26 + Math.sin(p * 4.2 + i * 1.9) * 5;
          const sy = chY - p * 48;
          const sr = 6 + p * 11;
          const smokeAlpha = (1 - p) * (reduced ? 0.24 : 0.32);
          this.motes.fillStyle(i % 2 === 0 ? 0xf1e5d3 : 0xd8e0e8, smokeAlpha).fillCircle(sx, sy, sr);
        }
        for (let i = 0; i < 7; i++) {
          const p = reduced ? 0.12 + i * 0.13 : (time * 0.00062 + i * 0.14) % 1;
          const ex = chX - 5 + (i % 3) * 5 + p * 18 + Math.sin(p * 6 + i * 2.1) * 7;
          const ey = chY - 2 - p * 56;
          const emberCol = i % 2 === 0 ? 0xfef08a : 0xff8a2b;
          this.motes.fillStyle(emberCol, (1 - p) * 0.95).fillRect(ex, ey, 2.5, 2.5);
        }

        this.motes
          .fillStyle(0xea580c, 0.9)
          .fillTriangle(fx - 10, fy + 2, fx + 10, fy + 2, fx + sway, fy - 18 - hBoost);
        this.motes
          .fillStyle(0xfacc15, 0.95)
          .fillTriangle(fx - 6, fy + 1, fx + 6, fy + 1, fx + sway * 0.7, fy - 13 - hBoost * 0.7);
        this.motes.fillStyle(0xffffff, 0.9).fillCircle(fx, fy - 3, 3);
        for (let i = 0; i < 6; i++) {
          const p = reduced ? i / 6 : (time * 0.00055 + i * 0.17) % 1;
          const sx = fx + Math.sin(i * 2.3 + p * 5) * 14;
          const sy = fy - 10 - p * 44;
          this.motes.fillStyle(i % 2 === 0 ? 0xfef08a : 0xfb923c, (1 - p) * 0.85).fillRect(sx, sy, 2, 2);
        }
      }

      this.drawActivePortalVortex(CAVE_GATE.x, 275, 0x5eead4, time, reduced, redrawMotes);
    }

    const drawCrystalGlint = (gx: number, gy: number, color: number, phaseSeed: number) => {
      const wave = reduced
        ? 0.65
        : 0.35 + Math.pow(Math.max(0, Math.sin(time * 0.0038 + phaseSeed)), 2) * 0.65;
      const arm = 2 + Math.round(wave * 3.2);
      this.prepareWarnings();
      this.warnings.fillStyle(color, 0.05 + wave * 0.07).fillEllipse(gx, gy + 12, 42, 20);
      if (redrawMotes) {
        this.motes.fillStyle(color, 0.4 + wave * 0.55).fillRect(gx - arm, gy, arm * 2 + 1, 1);
        this.motes.fillStyle(color, 0.4 + wave * 0.55).fillRect(gx, gy - arm, 1, arm * 2 + 1);
        this.motes.fillStyle(0xffffff, 0.55 + wave * 0.45).fillRect(gx - 1, gy - 1, 3, 3);
      }
    };

    for (let i = 0; i < layout.decorProps.length; i++) {
      const prop = layout.decorProps[i]!;
      if (prop.kind === 'crystal_cluster' || prop.kind === 'ice_shard') {
        const s = prop.scale ?? 1;
        const col = prop.color ?? (prop.kind === 'ice_shard' ? 0xbae6fd : accentHex);
        drawCrystalGlint(prop.x, prop.y - Math.round(18 * s), col, i * 1.9 + prop.x * 0.05);
      }
    }
    if (layout.isCamp) {
      drawCrystalGlint(1192, 314, 0x5eead4, 1.1);
      drawCrystalGlint(1168, 376, 0x2dd4bf, 2.4);
      drawCrystalGlint(932, 330, 0x38bdf8, 3.7);
      drawCrystalGlint(992, 456, 0x5eead4, 4.9);
      drawCrystalGlint(952, 510, 0xfbbf24, 5.8);
      drawCrystalGlint(802, 510, 0x5eead4, 6.6);
    } else if (!isPerf) {
      this.prepareWarnings();
      const drift = reduced ? 0 : Math.sin(time * 0.0009) * 26;
      const poolAlpha = reduced ? 0.055 : 0.05 + Math.sin(time * 0.0018) * 0.025;
      this.warnings.fillStyle(accentHex, poolAlpha).fillEllipse(340 + drift, 260, 220, 110);
      this.warnings.fillStyle(accentHex, poolAlpha * 0.9).fillEllipse(860 - drift, 530, 240, 120);
      if (particleKind === 'ember' || particleKind === 'void_mote') {
        this.warnings
          .fillStyle(particleKind === 'ember' ? 0xf97316 : 0xc084fc, poolAlpha * 1.15)
          .fillEllipse(604, 408, 310, 150);
      }
    }

    if (!redrawMotes) return;

    const moteColor =
      state.floor === 0
        ? 0xfef08a
        : particleKind === 'amber_spark'
          ? 0xfbbf24
          : particleKind === 'spore'
            ? 0x4ade80
            : particleKind === 'snow'
              ? 0xe0f2fe
              : particleKind === 'ember'
                ? 0xf97316
                : particleKind === 'void_mote'
                  ? 0xc084fc
                  : accentHex;

    const moteCount = isPerf ? 18 : 36;
    for (let i = 0; i < moteCount; i++) {
      const driftX = reduced
        ? 0
        : particleKind === 'snow'
          ? Math.sin(time * 0.001 + i) * 28
          : time * (particleKind === 'ember' ? 0.006 : 0.01);
      const driftY = reduced
        ? 0
        : particleKind === 'ember' || particleKind === 'amber_spark'
          ? -time * 0.018
          : particleKind === 'snow'
            ? time * 0.02
            : Math.sin(time / 2200 + i) * 18;

      const x = 80 + ((((i * 173.41 + driftX) % 1120) + 1120) % 1120);
      const y = 112 + ((((i * 119.83 + driftY) % 596) + 596) % 596);
      const sz = particleKind === 'void_mote' || i % 4 === 0 ? 2.5 : 1.5;
      const alpha = 0.22 + (i % 3) * 0.11;
      if (i % 4 === 0) {
        this.motes.fillStyle(moteColor, alpha * 0.32).fillCircle(x + sz * 0.5, y + sz * 0.5, 4.5);
      }
      this.motes.fillStyle(moteColor, alpha).fillRect(x, y, sz, sz);
    }
  }

  private drawActivePortalVortex(
    x: number,
    y: number,
    color: number,
    time: number,
    reduced: boolean,
    redrawMotes: boolean,
  ) {
    this.prepareWarnings();
    const pulse = reduced ? 0.6 : 0.55 + Math.sin(time * 0.005) * 0.35;
    this.warnings.lineStyle(2.5, color, 0.65 + pulse * 0.3).strokeEllipse(x, y, 108, 46);
    this.warnings.fillStyle(color, 0.08 + pulse * 0.09).fillEllipse(x, y, 92, 38);
    if (!reduced && redrawMotes) {
      const rot = time * 0.003;
      this.motes.lineStyle(2, 0xffffff, 0.55);
      this.motes.beginPath();
      this.motes.arc(x, y, 22, rot, rot + Math.PI * 1.2);
      this.motes.strokePath();
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        this.motes.fillStyle(color, 0.8).fillCircle(x + Math.cos(a) * 34, y + Math.sin(a) * 15, 2.2);
      }
    }
  }

  private syncDoors(state: CaveSnapshot | null, time: number, reduced: boolean, redrawMotes: boolean) {
    const doors = state?.trip?.doors ?? [];
    for (const [id, door] of this.doors) {
      if (doors.some((d) => `${d.id}:${d.kind}` === id)) continue;
      door.arch.destroy();
      door.sign.destroy();
      this.doors.delete(id);
    }
    const votes = Object.values(state?.trip?.votes ?? {});
    const left = Math.max(0, Math.ceil(((state?.trip?.voteUntil ?? 0) - (state?.combat?.now ?? 0)) / 1000));
    for (const d of doors) {
      const id = `${d.id}:${d.kind}`;
      const { color, reward } = ROOM_KINDS[d.kind];
      const lift = d.id === 'lift';
      const wanted = votes.filter((v) => v === d.id).length;
      const words =
        (lift
          ? 'Thang Máy [E]'
          : `${ROOM_KINDS[d.kind].name}${d.goal ? ` · ${GOALS[d.goal].name}` : ''}\n${reward}${d.twist ? `\n${TWISTS[d.twist].name}: ${TWISTS[d.twist].text}` : ''}`) +
        (wanted ? `\n${wanted} người chọn · ${left} giây` : '');
      if (!this.doors.has(id)) {
        const key = `cave:door:${d.kind}`;
        if (!this.scene.textures.exists(key))
          this.scene.textures.addCanvas(key, paintCaveDoor(d.kind, color));
        this.doors.set(id, {
          arch: this.scene.add
            .image(d.x, d.y + 6, key)
            .setOrigin(0.5, 0.94)
            .setDepth(d.y - 8),
          sign: this.scene.add
            .text(d.x + 44, d.y - 104, words, {
              fontFamily: 'Inter, sans-serif',
              fontSize: '11px',
              fontStyle: 'bold',
              color: '#fff8e7',
              backgroundColor: 'rgba(15, 23, 42, 0.86)',
              padding: { x: 6, y: 3 },
              align: 'right',
              resolution: 2,
            })
            .setOrigin(1, 1)
            .setDepth(d.y + 60),
        });
      }
      const { sign } = this.doors.get(id)!;
      if (sign.text !== words) sign.setText(words);
      this.drawActivePortalVortex(d.x, d.y + 6, color, time, reduced, redrawMotes);
    }
  }

  private clearThings() {
    for (const t of this.things.values()) {
      t.image.destroy();
      t.words.destroy();
    }
    this.things.clear();
  }

  /** What stands about, and the flood that spares only the islets. */
  private syncThings(state: CaveSnapshot, now: number, time: number, reduced: boolean, redrawMotes: boolean) {
    const things = state.trip?.things ?? [];
    const at = this.player();
    if (
      this.things.size &&
      [...this.things.keys()].some((id) => !things.some((t) => id === `${t.id}:${t.kind}`))
    )
      this.clearThings();
    this.drawTide(state, now, time, reduced, redrawMotes);
    for (const t of things) {
      const id = `${t.id}:${t.kind}`;
      const key = `cave:thing:${t.kind}:${thingLook(t)}`;
      if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, paintCaveThing(t));
      let own = this.things.get(id);
      if (!own) {
        own = {
          image: this.scene.add.image(t.x, t.y, key).setOrigin(0.5, THING_FOOT[t.kind]),
          words: this.scene.add
            .text(t.x, t.y, THING_WORDS[t.kind], {
              fontFamily: 'Inter, sans-serif',
              fontSize: '11px',
              fontStyle: 'bold',
              color: '#fff8e7',
              backgroundColor: 'rgba(15, 23, 42, 0.86)',
              padding: { x: 6, y: 3 },
              resolution: 2,
            })
            .setOrigin(0.5, 1),
        };
        this.things.set(id, own);
      }
      const { image, words } = own;
      const gone = t.hp <= 0;
      image.setVisible(!gone);
      // A cart that rolls is followed smoothly between two words from the room.
      image.x = t.roll && Math.abs(t.x - image.x) < 120 ? image.x + (t.x - image.x) * 0.35 : t.x;
      const trap = t.kind === 'spikes';
      const riddle = t.kind === 'rune' || t.kind === 'lamp' || t.kind === 'prism' || t.kind === 'bowl';
      const shiver = !reduced && !trap && (t.stirs || t.fuse) ? Math.sin(time / 28) * (t.stirs ? 3 : 1.6) : 0;
      image.setPosition(image.x + shiver, t.y);
      if (image.texture.key !== key) image.setTexture(key);
      setDepthSafe(image, t.kind === 'islet' || t.kind === 'plate' || trap ? -6 : t.y);
      const resting = t.back !== undefined && t.back > now;
      image.setAlpha(resting && !gone ? 0.5 : 1);
      if (t.fuse && Math.floor(time / 90) % 2) image.setTint(0xff9a9a);
      else image.clearTint();
      const close =
        !gone &&
        !t.fuse &&
        !t.roll &&
        !resting &&
        !t.stirs &&
        !(riddle && state.trip?.puzzle?.solved) &&
        at &&
        Math.hypot(at.x - t.x, at.y - t.y) < (riddle ? 66 : 105);
      words.setVisible(Boolean(close && THING_WORDS[t.kind]));
      if (close) {
        words.setPosition(t.x, t.y - image.height * THING_FOOT[t.kind] - 4);
        setDepthSafe(words, 940);
      }
      if (gone && t.back) {
        // Where it will come up again.
        this.prepareWarnings();
        this.warnings
          .lineStyle(1.5, t.kind === 'mirror' ? 0x7dd3fc : 0xe879f9, 0.4)
          .strokeEllipse(t.x, t.y, 42, 18);
      }
      if (t.fuse) {
        const share = Math.max(0, Math.min(1, 1 - (t.fuse - now) / KEG_FUSE_MS));
        const { reach } = CAVE_THINGS.keg;
        this.prepareWarnings();
        this.warnings
          .fillStyle(0xef4444, 0.12)
          .fillCircle(t.x, t.y, reach)
          .fillStyle(0xf97316, 0.2)
          .fillCircle(t.x, t.y, reach * share)
          .lineStyle(3, 0xfde047, 0.9)
          .strokeCircle(t.x, t.y, reach);
        if (redrawMotes)
          for (let i = 0; i < 4; i++)
            this.motes
              .fillStyle(i % 2 ? 0xfde047 : 0xffffff, 1)
              .fillRect(
                t.x + 12 + Math.sin(time / 30 + i * 2) * 5,
                t.y - 56 - ((time / 12 + i * 5) % 12),
                3,
                3,
              );
      }
      if (t.stirs && trap) {
        this.prepareWarnings();
        this.warnings
          .fillStyle(0xef4444, 0.3)
          .fillEllipse(t.x, t.y, 96, 58)
          .lineStyle(3, 0xfca5a5, 0.95)
          .strokeEllipse(t.x, t.y, 96, 58);
        continue;
      }
      if (t.stirs) {
        this.prepareWarnings();
        this.warnings
          .lineStyle(3, 0xbef264, reduced ? 0.8 : 0.55 + Math.sin(time / 90) * 0.4)
          .strokeEllipse(t.x, t.y, 84, 38);
      }
      if (t.stirs && redrawMotes)
        for (let i = 0; i < 6; i++) {
          const rise = reduced ? i * 4 : (time * 0.04 + i * 9) % 46;
          this.motes
            .fillStyle(i % 2 ? 0xbef264 : 0xf0abfc, 0.9 - rise / 60)
            .fillRect(t.x - 34 + i * 13, t.y - 8 - rise, 4, 4);
        }
    }
  }

  private drawTide(state: CaveSnapshot, now: number, time: number, reduced: boolean, redrawMotes: boolean) {
    const tide = state.trip?.tide;
    if (!tide || now >= tide.until) return;
    const deep = state.trip!.region === 6;
    const [hot, bright] = deep ? [0x7e22ce, 0xe879f9] : [0xdc2626, 0xfbbf24];
    const rising = now < tide.from;
    const beat = reduced ? 0.6 : 0.5 + Math.sin(time / 110) * 0.5;
    this.prepareHazards();
    this.hazardsGfx.fillStyle(hot, rising ? 0.1 + beat * 0.14 : 0.52).fillRect(64, 92, 1152, 640);
    if (!rising) {
      for (let i = 0; i < 26; i++) {
        const drift = reduced ? 0 : Math.sin(time / 700 + i * 1.3) * 24;
        const x = 100 + ((i * 211) % 1080) + drift;
        const y = 120 + ((i * 137) % 580);
        this.hazardsGfx
          .fillStyle(bright, 0.32 + (i % 3) * 0.1)
          .fillEllipse(x, y, 74 + (i % 4) * 26, 16 + (i % 3) * 7);
      }
      if (redrawMotes)
        for (let i = 0; i < 20; i++) {
          const rise = reduced ? i * 3 : (time * 0.05 + i * 17) % 70;
          this.motes
            .fillStyle(i % 2 ? bright : 0xffffff, 0.8 - rise / 100)
            .fillRect(90 + ((i * 173) % 1100), 700 - ((i * 97) % 560) - rise, 3, 3);
        }
    }
    this.prepareWarnings();
    const { size } = CAVE_THINGS.islet;
    for (const t of state.trip!.things)
      if (t.kind === 'islet')
        this.warnings
          .lineStyle(4, 0x5eead4, 0.6 + beat * 0.4)
          .strokeEllipse(t.x, t.y, size * 2 + 14, size * 1.2 + 12);
  }

  private syncCore(state: CaveSnapshot, time: number, reduced: boolean) {
    const core = state.trip?.core;
    if (!core) {
      this.core?.destroy();
      this.core = null;
      return;
    }
    const share = Math.ceil((core.hp / core.maxHp) * 4) / 4;
    const accent = state.biome.palette.accent;
    const key = `cave:core:${accent}:${share}`;
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, paintCaveCore(accent, share));
    this.core ??= this.scene.add.image(core.x, core.y, key).setOrigin(0.5, 0.9);
    if (this.core.texture.key !== key) this.core.setTexture(key);
    setDepthSafe(this.core, core.y);
    this.prepareWarnings();
    const pulse = reduced ? 0.6 : 0.55 + Math.sin(time * 0.005) * 0.3;
    this.warnings.lineStyle(2, state.biome.palette.accentHex, pulse).strokeEllipse(core.x, core.y, 124, 54);
    const left = Math.round((core.hp / core.maxHp) * 72);
    this.warnings.fillStyle(0x090d16, 0.92).fillRect(core.x - 38, core.y + 18, 76, 8);
    this.warnings
      .fillStyle(share > 0.5 ? 0x4ade80 : share > 0.25 ? 0xfbbf24 : 0xf87171, 1)
      .fillRect(core.x - 36, core.y + 20, left, 4);
  }

  private syncChest(chest: CaveChest | null, time: number, reduced: boolean) {
    if (!chest) {
      this.chestSprite?.destroy();
      this.chestSprite = null;
      this.chestTag?.destroy();
      this.chestTag = null;
      this.chestTexKey = '';
      return;
    }

    const key = `cave:chest:${chest.tier}:${chest.unlocked ? 1 : 0}:${chest.opened ? 1 : 0}${this.christmas ? ':noel' : ''}`;
    if (!this.scene.textures.exists(key)) {
      this.scene.textures.addCanvas(
        key,
        paintCaveChest(chest.tier, chest.unlocked, chest.opened, this.christmas),
      );
    }

    if (!this.chestSprite) {
      this.chestSprite = this.scene.add.image(chest.x, chest.y, key).setOrigin(0.5, 0.85).setDepth(chest.y);
      this.chestTexKey = key;
    } else if (this.chestTexKey !== key) {
      this.chestSprite.setTexture(key);
      this.chestTexKey = key;
    }

    const bob = !reduced && chest.unlocked && !chest.opened ? Math.sin(time * 0.006) * 2 : 0;
    this.chestSprite.setPosition(chest.x, Math.round(chest.y + bob));
    setDepthSafe(this.chestSprite, chest.y);

    if (chest.unlocked && !chest.opened) {
      this.prepareWarnings();
      const pulse = reduced ? 0.65 : 0.55 + Math.sin(time * 0.007) * 0.35;
      const auraColor = chest.tier === 'void' ? 0xe879f9 : chest.tier === 'silver' ? 0x38bdf8 : 0xfacc15;
      this.warnings.lineStyle(2, auraColor, 0.6 + pulse * 0.35).strokeEllipse(chest.x, chest.y + 4, 72, 32);
      this.warnings.fillStyle(auraColor, 0.08 + pulse * 0.08).fillEllipse(chest.x, chest.y + 4, 62, 26);

      if (!this.chestTag) {
        this.chestTag = this.scene.add
          .text(chest.x, chest.y - 54, '✨ Rương Kho Báu [E]', {
            fontFamily: 'Inter, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#fef08a',
            backgroundColor: 'rgba(15, 23, 42, 0.86)',
            padding: { x: 6, y: 2 },
            resolution: 2,
          })
          .setOrigin(0.5)
          .setDepth(chest.y + 40);
      }
      this.chestTag.setVisible(true).setPosition(chest.x, Math.round(chest.y - 54 + bob));
    } else {
      this.chestTag?.setVisible(false);
    }
  }

  private syncShrine(
    shrinePos: { x: number; y: number } | null,
    accentCss: string,
    accentHex: number,
    name: string,
    time: number,
    reduced: boolean,
  ) {
    const active = true;
    if (!shrinePos) {
      this.shrineSprite?.destroy();
      this.shrineSprite = null;
      this.shrineTag?.destroy();
      this.shrineTag = null;
      this.shrineTexKey = '';
      return;
    }

    const key = `cave:shrine:${accentCss}:${active ? 1 : 0}`;
    if (!this.scene.textures.exists(key)) {
      this.scene.textures.addCanvas(key, paintCaveShrine(accentCss, active));
    }

    if (!this.shrineSprite) {
      this.shrineSprite = this.scene.add
        .image(shrinePos.x, shrinePos.y, key)
        .setOrigin(0.5, 0.86)
        .setDepth(shrinePos.y);
      this.shrineTexKey = key;
    } else if (this.shrineTexKey !== key) {
      this.shrineSprite.setTexture(key);
      this.shrineTexKey = key;
    }

    const hover = !reduced && active ? Math.sin(time * 0.005) * 2.5 : 0;
    this.shrineSprite.setPosition(shrinePos.x, Math.round(shrinePos.y + hover));
    setDepthSafe(this.shrineSprite, shrinePos.y);

    if (active) {
      this.prepareWarnings();
      const pulse = reduced ? 0.65 : 0.55 + Math.sin(time * 0.006) * 0.35;
      this.warnings
        .lineStyle(2, accentHex, 0.6 + pulse * 0.35)
        .strokeEllipse(shrinePos.x, shrinePos.y + 4, 80, 34);
      this.warnings
        .fillStyle(accentHex, 0.1 + pulse * 0.08)
        .fillEllipse(shrinePos.x, shrinePos.y + 4, 68, 28);
      if (!this.shrineTag) {
        this.shrineTag = this.scene.add
          .text(shrinePos.x, shrinePos.y - 78, `${name} [E]`, {
            fontFamily: 'Inter, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#f5d0fe',
            backgroundColor: 'rgba(24, 16, 48, 0.88)',
            padding: { x: 6, y: 2 },
            resolution: 2,
          })
          .setOrigin(0.5)
          .setDepth(shrinePos.y + 40);
      }
      this.shrineTag.setVisible(true).setPosition(shrinePos.x, Math.round(shrinePos.y - 78 + hover));
    } else {
      this.shrineTag?.setVisible(false);
    }
  }

  private syncOres(state: CaveSnapshot, time: number, reduced: boolean, redrawMotes: boolean) {
    this.seenOreIds.clear();
    for (const ore of state.ores) {
      let img = this.ores.get(ore.id);
      if (!ore.hp) {
        img?.destroy();
        this.ores.delete(ore.id);
        continue;
      }
      this.seenOreIds.add(ore.id);
      const key = `cave:ore:v2:${ore.resource}:${ore.hp}`;
      if (!this.scene.textures.exists(key)) {
        this.scene.textures.addCanvas(key, paintCaveOre(ore.resource, ore.hp));
      }
      if (!img) {
        img = this.scene.add.image(ore.x, ore.y, key).setOrigin(0.5, 0.82).setDepth(ore.y);
        this.ores.set(ore.id, img);
      } else {
        if (img.texture.key !== key) img.setTexture(key);
        img.setPosition(ore.x, ore.y);
        setDepthSafe(img, ore.y);
      }

      if (
        redrawMotes &&
        (ore.resource === 'crystal' || ore.resource === 'obsidian' || ore.resource === 'void_shard')
      ) {
        const sparkCol =
          ore.resource === 'void_shard' ? 0xe879f9 : ore.resource === 'obsidian' ? 0xf97316 : 0x5eead4;
        const gl = reduced ? 0.55 : 0.3 + Math.abs(Math.sin(time * 0.004 + ore.x)) * 0.6;
        this.motes.fillStyle(sparkCol, gl).fillRect(ore.x - 1, ore.y - 24, 3, 3);
      }
    }
    for (const [id, img] of this.ores) {
      if (!this.seenOreIds.has(id)) {
        img.destroy();
        this.ores.delete(id);
      }
    }
  }

  private drawHexRing(
    gfx: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    color: number,
    alpha: number,
    width = 2,
  ) {
    gfx.lineStyle(width, color, alpha);
    gfx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = rot + (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * ry;
      if (i === 0) gfx.moveTo(px, py);
      else gfx.lineTo(px, py);
    }
    gfx.closePath();
    gfx.strokePath();
  }

  private syncEnemies(
    state: CaveSnapshot,
    biomeId: CaveSnapshot['biome']['id'],
    now: number,
    time: number,
    delta: number,
    reduced: boolean,
    redrawMotes: boolean,
  ) {
    this.seenEnemyIds.clear();
    const playerRef = this.player();

    for (const enemy of state.enemies) {
      this.seenEnemyIds.add(enemy.id);
      let a = this.actors.get(enemy.id);

      if (enemy.hp <= 0) {
        if (a && !a.dead) {
          a.dead = true;
          a.sprite.anims?.stop?.();
          a.shadow.setVisible(false);
          a.hp.clear();
          a.badge?.setVisible(false);
          a.nameplate?.setVisible(false);
          if (reduced) {
            a.sprite.setVisible(false);
          } else if (!a.isBoss) {
            // A guardian has an end of its own; see `boss_fall`.
            this.scene.tweens.add({
              targets: a.sprite,
              alpha: 0,
              scaleX: a.sprite.scaleX * 1.15,
              scaleY: 0.14,
              y: a.y + 12,
              angle: enemy.kind === 'bat' || enemy.kind === 'wraith' ? 55 : 0,
              duration: 320,
              ease: 'Cubic.In',
              onComplete: () => a?.sprite.active && a.sprite.setVisible(false),
            });
          }
        }
        continue;
      }

      // Under a mushroom: nothing of it is to be seen but the mushroom.
      if (a && enemy.hidden) {
        a.sprite.setVisible(false);
        a.shadow.setVisible(false);
        a.hp.setVisible(false);
        a.badge?.setVisible(false);
        a.nameplate?.setVisible(false);
        a.x = enemy.x;
        a.y = enemy.y;
        continue;
      }
      if (a && !a.sprite.visible) {
        a.sprite.setVisible(true);
        a.hp.setVisible(true);
      }

      const variant = resolveCaveEnemySpriteVariant(enemy.kind, enemy.bossVariant);
      const texKey = ensureCaveEnemyKind(this.scene, variant);

      if (!a) {
        const shadowSz = enemyShadowSize(enemy);
        const badgeKey = enemy.isBoss
          ? 'cave:badge:boss_crown'
          : enemy.isElite
            ? 'cave:badge:elite_star'
            : enemy.thief && this.christmas
              ? 'cave:badge:santa_hat'
              : null;
        const badge = badgeKey ? this.scene.add.image(enemy.x, enemy.y, badgeKey).setOrigin(0.5, 1) : null;
        const nameplate =
          enemy.isBoss || enemy.isElite || enemy.affix || enemy.thief || enemy.kind === 'nest'
            ? this.scene.add
                .text(enemy.x, enemy.y, '', {
                  fontFamily: 'Inter, sans-serif',
                  fontSize: enemy.isBoss ? '12px' : '10px',
                  fontStyle: 'bold',
                  color: enemy.isBoss ? '#fde047' : '#fed7aa',
                  backgroundColor: enemy.isBoss ? 'rgba(42, 10, 56, 0.85)' : 'rgba(28, 22, 16, 0.78)',
                  padding: { x: 5, y: 1 },
                  resolution: 2,
                })
                .setOrigin(0.5, 1)
            : null;

        const sprite = this.scene.add.sprite(enemy.x, enemy.y, texKey, 0).setOrigin(0.5, 0.89);
        const initFacingLeft = playerRef ? playerRef.x < enemy.x : enemy.x > 640;

        a = {
          sprite,
          variant,
          animState: 'idle',
          shadow: this.scene.add.ellipse(enemy.x, enemy.y, shadowSz.w, shadowSz.h, 0x070e18, 0.44),
          hp: this.scene.add.graphics(),
          badge,
          nameplate,
          x: enemy.x,
          y: enemy.y,
          prevServerX: enemy.x,
          prevServerY: enemy.y,
          facingLeft: initFacingLeft,
          hit: 0,
          hitStopUntil: 0,
          dead: false,
          phase: this.actors.size * 97,
          lastHp: enemy.hp,
          hpDrawKey: '',
          isBoss: Boolean(enemy.isBoss),
          isElite: Boolean(enemy.isElite),
        };
        this.actors.set(enemy.id, a);
        // Seen for the first time and not yet touched: it makes its entrance.
        if (enemy.keeper && enemy.isBoss && enemy.bossVariant && enemy.hp === enemy.maxHp) {
          a.pose = this.hall.enter(enemy, enemy.bossVariant, reduced);
          a.poseUntil = time + 1600;
          play('cave_boss_roar');
          this.onShow({ kind: 'enter', name: enemy.name ?? '', at: { x: enemy.x, y: enemy.y } });
        }
      } else if (a.variant !== variant) {
        a.variant = variant;
        a.sprite.anims?.stop?.();
        a.sprite.setTexture(texKey, 0);
        a.animState = 'idle';
        const shadowSz = enemyShadowSize(enemy);
        a.shadow.setSize(shadowSz.w, shadowSz.h);
      }

      // Detect HP drop directly from snapshot so white hit flash works reliably
      // A great one that many strike at once would be nothing but white: now and then is enough.
      if (enemy.hp < a.lastHp && this.scene.time.now > a.hit + (enemy.isBoss ? 320 : 0))
        a.hit = this.scene.time.now + (enemy.isBoss ? 80 : 130);
      a.lastHp = enemy.hp;

      const dx = enemy.x - a.x;
      const dy = enemy.y - a.y;
      const distDelta = Math.hypot(dx, dy);
      if (enemy.aiState === 'blink' || distDelta > 190) {
        a.x = enemy.x;
        a.y = enemy.y;
      } else {
        const blend =
          distDelta > 95 ? Math.min(1, Math.max(1, delta) / 48) : 1 - Math.exp(-Math.max(1, delta) / 65);
        a.x += dx * blend;
        a.y += dy * blend;
      }

      const movedSinceSnap =
        distDelta > 0.6 || Math.hypot(enemy.x - a.prevServerX, enemy.y - a.prevServerY) > 0.6;
      a.prevServerX = enemy.x;
      a.prevServerY = enemy.y;

      const isHit = this.scene.time.now < a.hit;
      const inHitStop = !reduced && this.scene.time.now < a.hitStopUntil;
      const isWindup = enemy.aiState === 'windup' || (enemy.windup > 0 && enemy.windup >= now - 120);
      const isRecover =
        !isWindup && (enemy.aiState === 'recover' || Boolean(enemy.recoverUntil && enemy.recoverUntil > now));
      const isAttack =
        !isWindup &&
        !isRecover &&
        (enemy.aiState === 'attack' || Boolean(enemy.attackAnimUntil && enemy.attackAnimUntil > now));
      const isMoving = !isWindup && !isRecover && !isAttack && (enemy.aiState === 'move' || movedSinceSnap);

      const desiredState: CaveEnemyAnimState = isWindup
        ? 'windup'
        : isAttack
          ? 'attack'
          : isRecover
            ? 'idle'
            : isMoving
              ? 'move'
              : 'idle';

      // Smooth facing (all 12 16-frame sheets default to facing RIGHT!)
      if ((isWindup || isAttack) && enemy.aimAngle !== undefined) {
        const c = Math.cos(enemy.aimAngle);
        if (Math.abs(c) > 0.08) a.facingLeft = c < 0;
      } else if (Math.abs(dx) > 0.5) {
        a.facingLeft = dx < 0;
      } else if (playerRef && Math.abs(playerRef.x - a.x) > 16) {
        a.facingLeft = playerRef.x < a.x;
      }
      a.sprite.setFlipX(a.facingLeft);

      // Drive 16-frame state machine (or deterministic static pose under reducedMotion / hit-stop!)
      if (reduced || inHitStop) {
        a.sprite.anims?.stop?.();
        const staticFrame =
          desiredState === 'windup' ? 10 : desiredState === 'attack' ? 13 : desiredState === 'move' ? 5 : 0;
        a.sprite.setFrame(staticFrame);
        a.animState = desiredState;
      } else {
        const animKey = caveEnemyStateAnimKey(variant, desiredState);
        const currentKey = a.sprite.anims?.currentAnim?.key;
        const isPlaying = Boolean(a.sprite.anims?.isPlaying);
        if (
          this.scene.anims?.exists(animKey) &&
          (a.animState !== desiredState ||
            currentKey !== animKey ||
            ((desiredState === 'idle' || desiredState === 'move') && !isPlaying))
        ) {
          a.sprite.play(animKey, true);
        }
        a.animState = desiredState;
      }

      // Dynamic recoil / attack lunge / dizzy stumble offsets
      const recoil = isHit && !reduced ? Math.sin(((a.hit - this.scene.time.now) / 130) * Math.PI) * 5 : 0;
      let lungeX = 0;
      let lungeY = 0;
      if (isAttack && !reduced) {
        const attackAngle = enemy.aimAngle ?? (a.facingLeft ? Math.PI : 0);
        const rem = Math.max(0, (enemy.attackAnimUntil ?? now + 160) - now);
        const frac = Math.sin(Math.min(1, rem / 320) * Math.PI);
        lungeX = Math.cos(attackAngle) * frac * (enemy.isBoss ? 14 : 9);
        lungeY = Math.sin(attackAngle) * frac * (enemy.isBoss ? 8 : 5);
      }
      const stumbleX =
        isRecover && !reduced && !(enemy.statusFreezeUntil && enemy.statusFreezeUntil > now)
          ? Math.sin(time * 0.026 + a.phase) * 2.5
          : 0;

      // Status effects
      const isFrozen = Boolean(enemy.statusFreezeUntil && enemy.statusFreezeUntil > now);
      const isSlowed = Boolean(enemy.statusSlowUntil && enemy.statusSlowUntil > now);
      const isBurning = Boolean(enemy.statusBurnUntil && enemy.statusBurnUntil > now);
      const isBleeding = Boolean(enemy.statusBleedUntil && enemy.statusBleedUntil > now);

      a.sprite
        .setVisible(true)
        .setPosition(Math.round(a.x + recoil + lungeX + stumbleX), Math.round(a.y + lungeY));
      setDepthSafe(a.sprite, Math.round(a.y));

      // Tint priority: Hit-Flash -> Recover Punish Window -> Enraged Boss -> Windup -> Status -> Biome Variant
      const biomeTint = enemyBiomeTint(enemy, biomeId);
      if (isHit || inHitStop) {
        a.sprite.setTintFill(0xffffff);
      } else if (isFrozen) {
        a.sprite.setTint(0x7dd3fc);
        a.sprite.anims?.stop?.();
        this.prepareWarnings();
        this.warnings.fillStyle(0xe0f2fe, 0.5).fillEllipse(a.x, a.y, 46, 18);
        for (const [ix, tall] of [
          [-18, 14],
          [-6, 9],
          [8, 11],
          [19, 16],
        ] as const)
          this.warnings
            .fillStyle(0xbae6fd, 0.92)
            .fillTriangle(a.x + ix - 5, a.y + 6, a.x + ix + 5, a.y + 6, a.x + ix, a.y + 6 - tall);
      } else if (isRecover) {
        a.sprite.setTint(0xfde68a);
      } else if (enemy.enraged) {
        a.sprite.setTint(reduced || Math.sin(time / 85) > 0 ? 0xf87171 : 0xe879f9);
      } else if (isWindup) {
        a.sprite.setTint(0xffbfa8);
      } else if (isSlowed) {
        a.sprite.setTint(0x7dd3fc);
      } else if (isBurning) {
        a.sprite.setTint(0xfdba74);
      } else if (biomeTint !== null) {
        a.sprite.setTint(biomeTint);
      } else {
        a.sprite.clearTint();
      }

      const scale = enemyScaleFor(enemy);
      const squashX = isWindup && !reduced ? 1.07 : isRecover && !reduced ? 0.96 : 1;
      const squashY = isWindup && !reduced ? 0.92 : isRecover && !reduced ? 1.04 : 1;
      a.sprite.setScale(scale * squashX, scale * squashY);
      if (a.pose) {
        const { rise, wide, tall, alpha } = a.pose;
        a.sprite.setScale(a.sprite.scaleX * wide, a.sprite.scaleY * tall).setAlpha(alpha);
        a.sprite.y -= rise;
        if (!rise && wide === 1 && tall === 1 && alpha === 1 && time > a.poseUntil!) a.pose = null;
      }
      a.shadow.setVisible(true).setPosition(a.x, a.y + 2);
      setDepthSafe(a.shadow, Math.round(a.y) - 1);

      // Elite, Boss & Affix Ground Aura Rings!
      if (enemy.isBoss) {
        this.prepareWarnings();
        const auraR = enemy.kind === 'colossus' ? 68 : 56;
        const pulse = reduced ? 0.65 : 0.55 + Math.sin(time * 0.007) * 0.35;
        const bossCol =
          enemy.enraged || (enemy.phase ?? 1) >= 2
            ? 0xef4444
            : enemy.bossVariant === 'amber'
              ? 0xf59e0b
              : enemy.bossVariant === 'frost'
                ? 0x38bdf8
                : enemy.bossVariant === 'magma'
                  ? 0xf97316
                  : 0xc084fc;
        this.warnings
          .lineStyle(2.5, bossCol, 0.58 + pulse * 0.34)
          .strokeEllipse(a.x, a.y + 2, auraR * 2, auraR * 0.9);
        this.warnings
          .lineStyle(1.2, 0xfde047, 0.42 + pulse * 0.3)
          .strokeEllipse(a.x, a.y + 2, auraR * 1.5, auraR * 0.68);
      } else if (enemy.affix) {
        this.prepareWarnings();
        const aff = AFFIX_VISUAL[enemy.affix];
        const pulse = reduced ? 0.65 : 0.52 + Math.sin(time * 0.008 + a.phase) * 0.35;
        if (enemy.affix === 'shielded') {
          this.drawHexRing(
            this.warnings,
            a.x,
            a.y + 2,
            38,
            18,
            reduced ? 0 : time * 0.001,
            aff.color,
            0.85,
            2.2,
          );
          this.drawHexRing(
            this.warnings,
            a.x,
            a.y + 2,
            31,
            14,
            reduced ? 0.5 : -time * 0.0012,
            aff.accent,
            0.65,
            1.4,
          );
        } else if (enemy.affix === 'swift') {
          this.warnings.lineStyle(2.2, aff.color, 0.62 + pulse * 0.32).strokeEllipse(a.x, a.y + 2, 76, 34);
          this.warnings.lineStyle(1.4, aff.accent, 0.55).strokeEllipse(a.x, a.y + 2, 62, 26);
          if (!reduced && redrawMotes) {
            const ang = (time * 0.009 + a.phase) % (Math.PI * 2);
            this.motes
              .fillStyle(aff.accent, 0.85)
              .fillCircle(a.x + Math.cos(ang) * 34, a.y + Math.sin(ang) * 14, 2.4);
          }
        } else if (enemy.affix === 'volatile') {
          this.warnings.lineStyle(2.4, aff.color, 0.65 + pulse * 0.32).strokeEllipse(a.x, a.y + 2, 78, 36);
          this.warnings.fillStyle(0xef4444, 0.1 + pulse * 0.09).fillEllipse(a.x, a.y + 2, 66, 28);
          if (redrawMotes) {
            const ey = a.y - 12 - (reduced ? 4 : (time * 0.032 + a.phase) % 24);
            this.motes.fillStyle(0xfef08a, 0.88).fillRect(a.x - 14, ey, 2.5, 2.5);
            this.motes.fillStyle(0xf97316, 0.88).fillRect(a.x + 12, ey + 6, 2.5, 2.5);
          }
        } else {
          // blink
          this.warnings.lineStyle(2.2, aff.color, 0.62 + pulse * 0.34).strokeEllipse(a.x, a.y + 2, 76, 35);
          const rot = reduced ? 0 : time * 0.0045;
          this.warnings.lineStyle(2, aff.accent, 0.8);
          this.warnings.beginPath();
          this.warnings.arc(a.x, a.y + 2, 26, rot, rot + Math.PI * 0.9);
          this.warnings.strokePath();
        }
      } else if (enemy.isElite) {
        this.prepareWarnings();
        const pulse = reduced ? 0.6 : 0.5 + Math.sin(time * 0.006) * 0.3;
        this.warnings.lineStyle(1.8, 0xf59e0b, 0.5 + pulse * 0.3).strokeEllipse(a.x, a.y + 2, 74, 34);
      }

      // Windup glowing ground charge ring directly underfoot
      if (isWindup) {
        this.prepareWarnings();
        const chargePulse = reduced ? 0.75 : 0.6 + Math.sin(time * 0.022) * 0.35;
        const ringW = enemy.isBoss ? 92 : 60;
        const ringH = enemy.isBoss ? 40 : 26;
        this.warnings
          .lineStyle(2.4, 0xfbbf24, 0.55 + chargePulse * 0.4)
          .strokeEllipse(a.x, a.y + 2, ringW, ringH);
        this.warnings
          .fillStyle(0xff3b3b, 0.14 + chargePulse * 0.12)
          .fillEllipse(a.x, a.y + 2, ringW * 0.82, ringH * 0.82);
      }

      // Status effect visual indicators around enemy
      if (isSlowed) {
        this.prepareWarnings();
        this.warnings.lineStyle(1.5, 0x38bdf8, 0.75).strokeEllipse(a.x, a.y + 2, 54, 24);
      }
      if (isBurning && redrawMotes) {
        const by = a.y - 26 - (reduced ? 0 : (time * 0.04) % 18);
        this.motes.fillStyle(0xf97316, 0.85).fillCircle(a.x - 10, by, 3);
        this.motes.fillStyle(0xfef08a, 0.9).fillCircle(a.x + 8, by + 5, 2);
      }
      if (isBleeding && redrawMotes) {
        this.motes.fillStyle(0xe11d48, 0.9).fillRect(a.x + 12, a.y - 18, 3, 5);
      }

      // HP Bar, Crown/Elite Badge & Nameplate (including Elite Affix Vietnamese tag!)
      const hpOffsetY = enemyHpOffsetY(enemy) + (enemy.thief && this.christmas ? 18 : 0);
      this.drawEnemyOverhead(a, enemy, hpOffsetY, time, reduced);
      // While it makes its entrance the page says its name.
      for (const mark of [a.hp, a.nameplate, a.badge]) mark?.setAlpha(a.pose ? 0 : 1);

      // The core lies open: every blow counts for more.
      if (enemy.openUntil && enemy.openUntil > now) {
        const beat = reduced ? 0.7 : 0.6 + Math.sin(time / 90) * 0.4;
        const cy = a.y - hpOffsetY * 0.42;
        this.prepareTelegraphs();
        this.telegraphTop
          .fillStyle(0xfb923c, 0.25 + beat * 0.2)
          .fillCircle(a.x, cy, 30 + beat * 8)
          .fillStyle(0xfef08a, 0.8)
          .fillCircle(a.x, cy, 11 + beat * 3)
          .fillStyle(0xffffff, 0.95)
          .fillCircle(a.x, cy, 5);
      }
      if (enemy.statusBlindUntil && enemy.statusBlindUntil > now && redrawMotes)
        for (let i = 0; i < 4; i++)
          this.motes
            .fillStyle(0xe2e8f0, 0.55)
            .fillCircle(a.x - 15 + i * 10, a.y - hpOffsetY * 0.72 + Math.sin(time / 160 + i) * 3, 7);

      // Dizzy orbiting stun-stars during recover punish window!
      if (isRecover && redrawMotes) {
        const starCy = a.y - hpOffsetY + 14;
        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI * 2) / 3 + (reduced ? 0 : time * 0.0085);
          const sx = a.x + Math.cos(ang) * 18;
          const sy = starCy + Math.sin(ang) * 6;
          this.motes.fillStyle(0xfde047, 0.95).fillRect(sx - 2, sy, 5, 1.5);
          this.motes.fillStyle(0xfde047, 0.95).fillRect(sx, sy - 2, 1.5, 5);
          this.motes.fillStyle(0xffffff, 1).fillRect(sx - 0.5, sy - 0.5, 2, 2);
        }
      }

      // Authoritative Ground Attack Telegraph Warning!
      if (isWindup && enemy.windup > 0) {
        this.drawEnemyTelegraph(a, enemy, now, hpOffsetY, time, reduced);
      }
    }

    // Prune any enemies removed from snapshot
    for (const [id, a] of this.actors) {
      if (!this.seenEnemyIds.has(id)) {
        this.scene.tweens?.killTweensOf?.(a.sprite);
        a.sprite.destroy();
        a.shadow.destroy();
        a.hp.destroy();
        a.badge?.destroy();
        a.nameplate?.destroy();
        this.actors.delete(id);
      }
    }
  }

  private syncProjectiles(
    projectiles: readonly CaveProjectile[] | undefined,
    now: number,
    time: number,
    delta: number,
    reduced: boolean,
  ) {
    if (!projectiles || projectiles.length === 0) {
      if (this.liveProjectiles.size > 0) {
        this.clearProjectiles();
      }
      return;
    }

    const snapshotChanged = this.lastProjectileSource !== projectiles;
    this.lastProjectileSource = projectiles;
    const dtSec = Math.min(0.05, Math.max(0, delta / 1000));
    const allowExtrapolation = !reduced && this.mockFixedClock === null;

    this.seenProjectileIds.clear();

    for (const pr of projectiles) {
      if (pr.expiresAt > 0 && now >= pr.expiresAt) continue;
      this.seenProjectileIds.add(pr.id);

      let lp = this.liveProjectiles.get(pr.id);
      if (!lp) {
        let orbSprite: Phaser.GameObjects.Sprite | null = null;
        if (
          pr.kind === 'void' &&
          !reduced &&
          this.scene.textures.exists('vfx:void-orb') &&
          this.scene.anims.exists('vfx:anim:void-orb')
        ) {
          orbSprite = this.scene.add
            .sprite(pr.x, pr.y, 'vfx:void-orb', 0)
            .setOrigin(0.5, 0.94)
            .setScale(0.32)
            .setAlpha(0.84)
            .setDepth(912);
          orbSprite.play('vfx:anim:void-orb');
        }
        lp = {
          id: pr.id,
          x: pr.x,
          y: pr.y,
          vx: pr.vx,
          vy: pr.vy,
          radius: pr.radius,
          color: pr.color,
          kind: pr.kind,
          expiresAt: pr.expiresAt,
          sprite: orbSprite,
        };
        this.liveProjectiles.set(pr.id, lp);
      } else {
        lp.vx = pr.vx;
        lp.vy = pr.vy;
        lp.radius = pr.radius;
        lp.color = pr.color;
        lp.expiresAt = pr.expiresAt;
        if (snapshotChanged) {
          const err = Math.hypot(pr.x - lp.x, pr.y - lp.y);
          if (err > 38 || !allowExtrapolation) {
            lp.x = pr.x;
            lp.y = pr.y;
          } else {
            lp.x += (pr.x - lp.x) * 0.55;
            lp.y += (pr.y - lp.y) * 0.55;
          }
        } else if (allowExtrapolation) {
          lp.x += lp.vx * dtSec;
          lp.y += lp.vy * dtSec;
        }
      }

      if (lp.sprite?.active) {
        lp.sprite.setPosition(Math.round(lp.x), Math.round(lp.y + 8));
      }

      this.drawProjectile(lp, time, reduced);
    }

    for (const [id, lp] of this.liveProjectiles) {
      if (!this.seenProjectileIds.has(id)) {
        if (lp.sprite?.active) lp.sprite.destroy();
        this.liveProjectiles.delete(id);
      }
    }
  }

  private drawProjectile(lp: LiveProjectile, time: number, reduced: boolean) {
    this.prepareProjectiles();
    const g = this.projectileGfx;
    const x = lp.x;
    const y = lp.y;
    const r = Math.max(7, lp.radius);
    const ang = Math.atan2(lp.vy, lp.vx);
    const tx = -Math.cos(ang);
    const ty = -Math.sin(ang);
    const pulse = reduced ? 0.65 : 0.65 + Math.sin(time * 0.018 + x * 0.05) * 0.35;

    if (lp.kind === 'venom') {
      // Dripping chartreuse tail bubbles
      for (let i = 1; i <= 3; i++) {
        const bx = x + tx * (i * 8.5) + Math.sin(time * 0.015 + i * 2) * (reduced ? 0 : 2);
        const by = y + ty * (i * 8.5) + (i === 2 ? 2.5 : -1);
        g.fillStyle(0x84cc16, 0.72 - i * 0.18).fillCircle(bx, by, Math.max(2, 5.2 - i * 1.1));
      }
      g.fillStyle(0x84cc16, 0.35).fillCircle(x, y, r + 4);
      g.fillStyle(0xa3e635, 0.96).fillCircle(x, y, r);
      g.lineStyle(1.6, 0x14532d, 0.95).strokeCircle(x, y, r);
      g.fillStyle(0x14532d, 0.95).fillCircle(x + 1, y + 1, r * 0.45);
      g.fillStyle(0xecfccb, 1).fillRect(x - 3, y - 3, 3, 2);
      return;
    }

    if (lp.kind === 'shadow') {
      // Wispy violet-indigo wraith smoke tail
      for (let i = 1; i <= 4; i++) {
        const sway = reduced ? 0 : Math.sin(time * 0.016 + i * 1.7) * 3.5;
        const bx = x + tx * (i * 7.5) - ty * sway;
        const by = y + ty * (i * 7.5) + tx * sway;
        g.fillStyle(i % 2 === 0 ? 0x581c87 : 0xa855f7, 0.68 - i * 0.14).fillCircle(
          bx,
          by,
          Math.max(2, 6 - i),
        );
      }
      g.fillStyle(0x581c87, 0.45).fillCircle(x, y, r + 4.5);
      g.fillStyle(0xa855f7, 0.92).fillCircle(x, y, r);
      g.lineStyle(1.5, 0xf0abfc, 0.9).strokeCircle(x, y, r * 0.85);
      g.fillStyle(0xfaf5ff, 0.98).fillCircle(x - 1, y - 1, r * 0.42);
      return;
    }

    if (lp.kind === 'frost') {
      // Crystalline glint wake
      for (let i = 1; i <= 3; i++) {
        const gx = x + tx * (i * 9.5);
        const gy = y + ty * (i * 9.5);
        g.fillStyle(0xbae6fd, 0.78 - i * 0.2).fillRect(gx - 2, gy - 2, 4, 4);
      }
      // Faceted spinning diamond ice shard aligned with velocity
      const tipX = x + Math.cos(ang) * (r + 5);
      const tipY = y + Math.sin(ang) * (r + 5);
      const backX = x - Math.cos(ang) * (r + 3);
      const backY = y - Math.sin(ang) * (r + 3);
      const sideX = -Math.sin(ang) * (r * 0.72);
      const sideY = Math.cos(ang) * (r * 0.72);
      g.fillStyle(0x38bdf8, 0.34).fillCircle(x, y, r + 4);
      g.fillStyle(0x0284c7, 0.96).fillPoints(
        [
          { x: tipX, y: tipY },
          { x: x + sideX, y: y + sideY },
          { x: backX, y: backY },
          { x: x - sideX, y: y - sideY },
        ],
        true,
      );
      g.fillStyle(0x7dd3fc, 0.98).fillPoints(
        [
          { x: tipX, y: tipY },
          { x: x + sideX * 0.65, y: y + sideY * 0.65 },
          { x: x, y: y },
          { x: x - sideX * 0.65, y: y - sideY * 0.65 },
        ],
        true,
      );
      g.lineStyle(1.4, 0xffffff, 0.95).lineBetween(x, y, tipX, tipY);
      return;
    }

    if (lp.kind === 'magma') {
      // Flickering trailing embers
      for (let i = 1; i <= 4; i++) {
        const jitter = reduced ? 0 : Math.sin(time * 0.025 + i * 2.3) * 3;
        const ex = x + tx * (i * 8) - ty * jitter;
        const ey = y + ty * (i * 8) + tx * jitter;
        const col = i % 2 === 0 ? 0xfef08a : 0xf97316;
        g.fillStyle(col, 0.85 - i * 0.16).fillRect(ex - 2.5, ey - 2.5, 5 - i * 0.6, 5 - i * 0.6);
      }
      g.fillStyle(0xdc2626, 0.44).fillCircle(x, y, r + 5);
      g.fillStyle(0xf97316, 0.96).fillCircle(x, y, r);
      g.fillStyle(0xfef08a, 0.98).fillCircle(x, y, r * 0.62);
      g.fillStyle(0xffffff, 1).fillCircle(x - 1, y - 1, r * 0.3);
      return;
    }

    // 'void': cosmic black-violet star-orb with bright magenta corona & spinning orbital ring
    for (let i = 1; i <= 3; i++) {
      const vxTail = x + tx * (i * 9);
      const vyTail = y + ty * (i * 9);
      g.fillStyle(i % 2 === 0 ? 0x67e8f9 : 0xe879f9, 0.65 - i * 0.16).fillCircle(
        vxTail,
        vyTail,
        4.2 - i * 0.8,
      );
    }
    g.fillStyle(0xc026d3, 0.36 + pulse * 0.15).fillCircle(x, y, r + 6);
    g.fillStyle(0x1e0738, 0.98).fillCircle(x, y, r * 0.88);
    g.lineStyle(2.2, 0xe879f9, 0.96).strokeCircle(x, y, r * 0.92);
    const orbitRot = reduced ? 0.5 : time * 0.008;
    const ox1 = Math.cos(orbitRot) * (r + 4);
    const oy1 = Math.sin(orbitRot) * (r * 0.62);
    g.lineStyle(1.4, 0x67e8f9, 0.88).strokeEllipse(x, y, (r + 4) * 2, r * 0.62 * 2);
    g.fillStyle(0xffffff, 1).fillCircle(x + ox1, y + oy1, 2.2);
    g.fillStyle(0x67e8f9, 0.95).fillCircle(x - ox1, y - oy1, 2);
  }

  private drawEnemyOverhead(a: Actor, enemy: CaveEnemy, hpOffsetY: number, time: number, reduced: boolean) {
    const barY = Math.round(a.y - hpOffsetY);
    const depthBase = Math.round(a.y);
    a.hp.setPosition(a.x, barY);
    setDepthSafe(a.hp, depthBase + 15);

    const showBar = enemy.hp < enemy.maxHp || enemy.windup > 0 || enemy.isBoss || enemy.isElite;
    const drawKey = showBar
      ? `${enemy.hp}|${enemy.maxHp}|${enemy.enraged ? 1 : 0}|${enemy.maxPhases ?? 1}|${Math.round((enemy.poise ?? 0) / 4)}|${enemy.downUntil ? 1 : 0}`
      : 'hidden';

    if (a.hpDrawKey !== drawKey) {
      a.hpDrawKey = drawKey;
      a.hp.clear();
      if (showBar) {
        const ratio = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
        const width = enemy.isBoss ? 104 : enemy.isElite ? 68 : enemy.kind === 'golem' ? 58 : 42;
        const height = enemy.isBoss ? 8 : enemy.isElite ? 6 : 4;
        a.hp.fillStyle(0x090d16, 0.92).fillRoundedRect(-width / 2 - 2, -2, width + 4, height + 4, 2);
        if (enemy.isBoss || enemy.isElite) {
          a.hp
            .lineStyle(1, enemy.isBoss ? 0xf59e0b : 0xfbbf24, 0.9)
            .strokeRoundedRect(-width / 2 - 2, -2, width + 4, height + 4, 2);
        }
        const fillCol = enemy.isBoss
          ? enemy.enraged
            ? 0xef4444
            : 0xa855f7
          : enemy.isElite
            ? 0xf59e0b
            : ratio > 0.5
              ? 0x4ade80
              : ratio > 0.25
                ? 0xfbbf24
                : 0xf87171;
        const barW = Math.round(width * ratio);
        a.hp.fillStyle(fillCol, 1).fillRect(-width / 2, 0, barW, height);
        a.hp.fillStyle(0xffffff, 0.45).fillRect(-width / 2, 0, barW, 1);

        // How firmly it still stands, under what it has left to live.
        if (enemy.poise !== undefined) {
          const stand = enemy.downUntil ? 1 : enemy.poise / POISE.full;
          a.hp
            .fillStyle(0x090d16, 0.92)
            .fillRect(-width / 2 - 1, height + 3, width + 2, 5)
            .fillStyle(enemy.downUntil ? 0xffffff : 0xfde047, 1)
            .fillRect(-width / 2, height + 4, Math.round(width * Math.max(0, stand)), 3);
        }
        if (enemy.isBoss && enemy.maxPhases && enemy.maxPhases > 1) {
          const marks = enemy.maxPhases >= 3 ? [0.35, 0.65] : [0.5];
          for (const frac of marks) {
            const nx = -width / 2 + Math.round(width * frac);
            a.hp.fillStyle(0x090d16, 0.95).fillRect(nx, 0, 2, height);
          }
        }
      }
    }

    const badgeHover = reduced ? 0 : Math.sin(time * 0.006 + a.phase) * 2;
    if (a.nameplate) {
      const phaseTag = enemy.isBoss && enemy.phase && enemy.phase > 1 ? ` · P${enemy.phase}` : '';
      const affixTag = !enemy.isBoss && enemy.affix ? ` · ${AFFIX_VISUAL[enemy.affix].tag}` : '';
      const prefix = enemy.isBoss || enemy.keeper ? '👑 ' : enemy.isElite ? '★ ' : '';
      const text = `${prefix}${enemy.name ?? 'Tinh Anh'}${phaseTag}${affixTag}`;
      if (a.nameplate.text !== text) a.nameplate.setText(text);
      a.nameplate.setVisible(true).setPosition(Math.round(a.x), barY - 6);
      setDepthSafe(a.nameplate, depthBase + 18);
    }
    if (a.badge && enemy.thief) {
      // Sits on the lid, and goes along with it.
      const { sprite } = a;
      a.badge
        .setVisible(true)
        .setFlipX(sprite.flipX)
        .setPosition(
          Math.round(sprite.x),
          Math.round(sprite.y - sprite.displayHeight * sprite.originY + HAT_DOWN),
        )
        .setScale(0.8);
      setDepthSafe(a.badge, sprite.depth + 0.1);
    } else if (a.badge) {
      const topY = a.nameplate ? barY - 24 : barY - 8;
      a.badge
        .setVisible(true)
        .setPosition(Math.round(a.x), Math.round(topY + badgeHover))
        .setScale(enemy.isBoss ? 0.72 : 0.62);
      setDepthSafe(a.badge, depthBase + 19);
    }
  }

  private drawArrowhead(
    gfx: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    size: number,
    color: number,
    alpha: number,
  ) {
    const back = angle + Math.PI;
    const wing = 0.56;
    const tipX = x + Math.cos(angle) * size;
    const tipY = y + Math.sin(angle) * size;
    const leftX = x + Math.cos(back + wing) * size * 0.85;
    const leftY = y + Math.sin(back + wing) * size * 0.85;
    const rightX = x + Math.cos(back - wing) * size * 0.85;
    const rightY = y + Math.sin(back - wing) * size * 0.85;
    gfx.fillStyle(color, alpha).fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
    gfx.lineStyle(1.4, 0x090d16, alpha * 0.9).strokeTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
  }

  private drawOffscreenWarningChevron(
    worldX: number,
    worldY: number,
    urgent: boolean,
    isBoss: boolean,
    time: number,
    reduced: boolean,
  ) {
    const cam = this.scene.cameras?.main;
    if (!cam || !cam.worldView || cam.worldView.width <= 0 || cam.worldView.height <= 0) return;
    const wv = cam.worldView;
    const padWorld = 18;
    if (
      worldX >= wv.left + padWorld &&
      worldX <= wv.right - padWorld &&
      worldY >= wv.top + padWorld &&
      worldY <= wv.bottom - padWorld
    ) {
      return;
    }

    const density = 1 / (this.scene.scale?.zoom || 1);
    const sw = Math.max(1, cam.width / density);
    const sh = Math.max(1, cam.height / density);
    const cx = sw * 0.5;
    const cy = sh * 0.5;
    const angle = Math.atan2(worldY - wv.centerY, worldX - wv.centerX);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const marginX = 34;
    const marginTop = 76;
    const marginBottom = 96;
    const halfW = Math.max(20, cx - marginX);
    const maxUp = Math.max(20, cy - marginTop);
    const maxDown = Math.max(20, sh - marginBottom - cy);

    const tx = Math.abs(cos) > 1e-4 ? halfW / Math.abs(cos) : Infinity;
    const ty = sin < -1e-4 ? maxUp / -sin : sin > 1e-4 ? maxDown / sin : Infinity;
    const dist = Math.min(tx, ty);
    const sx = cx + cos * dist;
    const sy = cy + sin * dist;

    const pulse = reduced ? 0.85 : 0.68 + Math.sin(time * 0.018) * 0.32;
    const sz = isBoss ? 15 : 12;
    this.prepareOffscreen();
    const og = this.offscreenWarnings;
    const page = onPage(this.scene, 0, 0);
    og.setPosition(page.x, page.y).setScale(page.scale);
    og.fillStyle(0x090d16, 0.85).fillCircle(sx, sy, sz + 3);
    og.fillStyle(urgent ? 0xfbbf24 : 0xff3b3b, pulse).fillCircle(sx, sy, sz);
    og.lineStyle(2, 0xfef08a, 0.95).strokeCircle(sx, sy, sz);
    this.drawArrowhead(
      og,
      sx + cos * (sz + 6),
      sy + sin * (sz + 6),
      angle,
      isBoss ? 10 : 8,
      urgent ? 0xfef08a : 0xff3b3b,
      0.98,
    );
    og.fillStyle(0x090d16, 1).fillRect(sx - 1.5, sy - 6, 3, 7);
    og.fillStyle(0x090d16, 1).fillRect(sx - 1.5, sy + 3, 3, 2.5);
  }

  private orbFanLaneCount(enemy: CaveEnemy): number {
    const phase = enemy.phase ?? 1;
    if (enemy.isBoss && enemy.bossVariant === 'void') return phase >= 3 ? 5 : phase >= 2 ? 4 : 3;
    if (enemy.isBoss && (enemy.bossVariant === 'frost' || enemy.bossVariant === 'magma')) {
      return phase >= 2 ? 4 : 3;
    }
    if (enemy.kind === 'scorpion') return this.floor >= 7 ? 3 : 2;
    return 3;
  }

  private drawEnemyTelegraph(
    a: Actor,
    enemy: CaveEnemy,
    now: number,
    hpOffsetY: number,
    time: number,
    reduced: boolean,
  ) {
    const totalWindup =
      enemy.windupDuration ??
      (enemy.isBoss ? 1150 : enemy.kind === 'colossus' || enemy.kind === 'golem' ? 1100 : 850);
    const remaining = Math.max(0, enemy.windup - now);
    const progress = Math.max(
      0.08,
      Math.min(1, 1 - Math.min(totalWindup, remaining) / Math.max(1, totalWindup)),
    );
    const geom = caveAttackGeometry(enemy);
    const p = this.player();

    // Subtle throttled warning SFX when major telegraphs start!
    if (
      (enemy.isBoss ||
        enemy.isElite ||
        geom.kind === 'laser' ||
        geom.kind === 'cross_laser' ||
        geom.kind === 'ring_nova' ||
        geom.kind === 'dash_strike' ||
        geom.kind === 'meteor') &&
      this.windupSfxPlayed.get(enemy.id) !== enemy.windup
    ) {
      this.windupSfxPlayed.set(enemy.id, enemy.windup);
      if (time - this.lastTelegraphSfxAt >= 480) {
        this.lastTelegraphSfxAt = time;
        play('cave_telegraph');
      }
    }

    // Anchor telegraphs at authoritative server (enemy.x, enemy.y) so danger zones match exact damage checks!
    this.prepareTelegraphs();
    const ox = enemy.x;
    const oy = enemy.y;
    const fallbackX = p?.x ?? ox + 80;
    const fallbackY = p?.y ?? oy;
    const aimAngle = enemy.aimAngle ?? Math.atan2(fallbackY - oy, fallbackX - ox);
    const g = this.telegraphs;
    const ov = this.telegraphOverlay;
    const top = this.telegraphTop;
    const pulse = reduced ? 0.85 : 0.72 + Math.sin(time * 0.022) * 0.28;
    const urgentFlash = progress > 0.76 && !reduced && Math.sin(time * 0.045) > 0;
    const crimson = urgentFlash ? 0xfbbf24 : 0xff3b3b;
    const amber = urgentFlash ? 0xffffff : 0xfbbf24;

    if (geom.kind === 'radial_burst') {
      const maxR = geom.radius;
      g.fillStyle(0x090d16, 0.36).fillCircle(ox, oy, maxR);
      g.fillStyle(0xff3b3b, 0.16 + progress * 0.28).fillCircle(ox, oy, maxR * progress);
      ov.lineStyle(3.2, crimson, 0.86 + progress * 0.14).strokeCircle(ox, oy, maxR);
      ov.lineStyle(1.6, amber, 0.7 * pulse).strokeCircle(ox, oy, maxR - 3);
      ov.lineStyle(2.4, amber, 0.78 + progress * 0.22).strokeCircle(ox, oy, maxR * progress);
      ov.lineStyle(2, amber, 0.85);
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        ov.lineBetween(
          ox + Math.cos(ang) * (maxR - 10),
          oy + Math.sin(ang) * (maxR - 10),
          ox + Math.cos(ang) * (maxR + 4),
          oy + Math.sin(ang) * (maxR + 4),
        );
      }
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'poison_spray' || geom.kind === 'cone_slam' || geom.kind === 'orb_fan') {
      const coneLen = geom.radius;
      const startA = aimAngle - geom.halfAngle;
      const endA = aimAngle + geom.halfAngle;
      const isOrbFan = geom.kind === 'orb_fan';

      g.fillStyle(0x090d16, isOrbFan ? 0.32 : 0.38);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, coneLen, startA, endA);
      g.closePath();
      g.fillPath();

      const fillTint =
        geom.kind === 'poison_spray'
          ? 0xf97316
          : isOrbFan
            ? enemy.bossVariant === 'frost'
              ? 0x38bdf8
              : enemy.bossVariant === 'void'
                ? 0xe879f9
                : 0xf97316
            : enemy.enraged
              ? 0xf97316
              : 0xff3b3b;
      g.fillStyle(fillTint, (isOrbFan ? 0.11 : 0.16) + progress * (isOrbFan ? 0.18 : 0.28));
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, coneLen * progress, startA, endA);
      g.closePath();
      g.fillPath();

      ov.lineStyle(isOrbFan ? 2.6 : 3.3, crimson, isOrbFan ? 0.86 : 0.95);
      ov.beginPath();
      ov.moveTo(ox, oy);
      ov.arc(ox, oy, coneLen, startA, endA);
      ov.closePath();
      ov.strokePath();

      ov.lineStyle(2.2, amber, 0.9);
      ov.beginPath();
      ov.arc(ox, oy, coneLen * progress, startA, endA);
      ov.strokePath();

      if (isOrbFan) {
        // Individual dotted projectile trajectory lanes + traveling bead preview + lane arrowheads!
        const lanes = this.orbFanLaneCount(enemy);
        const dotColor = urgentFlash ? 0xffffff : 0xfef08a;
        const laneShift = reduced ? 0 : (time * 0.09) % 18;
        for (let i = 0; i < lanes; i++) {
          const laneAngle =
            lanes === 1 ? aimAngle : aimAngle - geom.halfAngle + (2 * geom.halfAngle * i) / (lanes - 1);
          const lx = Math.cos(laneAngle);
          const ly = Math.sin(laneAngle);
          ov.lineStyle(1.8, dotColor, 0.82);
          for (let d = 22 + laneShift; d < coneLen - 16; d += 18) {
            const dEnd = Math.min(coneLen - 14, d + 8);
            ov.lineBetween(ox + lx * d, oy + ly * d, ox + lx * dEnd, oy + ly * dEnd);
          }
          // Glowing orb bead sliding along lane with charge progress
          const beadR = 24 + (coneLen - 40) * progress;
          ov.fillStyle(crimson, 0.95).fillCircle(ox + lx * beadR, oy + ly * beadR, 4.5);
          ov.fillStyle(0xffffff, 0.95).fillCircle(ox + lx * beadR, oy + ly * beadR, 2.2);
          // Crisp lane arrowhead at rim
          this.drawArrowhead(
            ov,
            ox + lx * (coneLen - 8),
            oy + ly * (coneLen - 8),
            laneAngle,
            6.5,
            amber,
            0.95,
          );
        }
      } else {
        const spreadFrac = geom.kind === 'cone_slam' ? 0.55 : 0.45;
        for (const offset of [-geom.halfAngle * spreadFrac, 0, geom.halfAngle * spreadFrac]) {
          const ca = aimAngle + offset;
          const dist = coneLen * Math.max(0.45, Math.min(0.84, progress));
          this.drawArrowhead(
            ov,
            ox + Math.cos(ca) * dist,
            oy + Math.sin(ca) * dist,
            ca,
            geom.kind === 'cone_slam' ? 8 : 7,
            amber,
            0.94,
          );
        }
      }
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'meteor') {
      const tx = enemy.targetX ?? fallbackX;
      const ty = enemy.targetY ?? fallbackY;
      const r = geom.radius;
      g.fillStyle(0x090d16, 0.44).fillCircle(tx, ty, r);
      g.fillStyle(0xff3b3b, 0.16 + progress * 0.32).fillCircle(tx, ty, r * progress);
      ov.lineStyle(3.4, crimson, 0.96).strokeCircle(tx, ty, r);
      ov.lineStyle(1.6, amber, 0.72 * pulse).strokeCircle(tx, ty, r - 4);
      ov.lineStyle(2.6, amber, 0.94).strokeCircle(tx, ty, Math.max(8, r * (1 - progress * 0.78)));
      ov.lineStyle(2.2, amber, 0.9);
      ov.lineBetween(tx - 26, ty, tx + 26, ty);
      ov.lineBetween(tx, ty - 26, tx, ty + 26);
      top.lineStyle(2, 0xfbbf24, 0.5 + progress * 0.42);
      const steps = 8;
      for (let i = 0; i < steps; i += 2) {
        const f0 = i / steps;
        const f1 = Math.min(1, (i + 1) / steps);
        top.lineBetween(ox + (tx - ox) * f0, oy + (ty - oy) * f0, ox + (tx - ox) * f1, oy + (ty - oy) * f1);
      }
      if (remaining <= 140) {
        const fallT = Math.max(0, Math.min(1, 1 - remaining / 140));
        const mx = tx - 24 * (1 - fallT);
        const my = ty - 190 * (1 - fallT);
        top.lineStyle(6, 0xff3b3b, 0.55).lineBetween(mx - 10, my - 38, mx, my);
        top.fillStyle(0xf97316, 0.85).fillCircle(mx, my, 15);
        top.fillStyle(0xfbbf24, 0.95).fillCircle(mx - 1, my - 1, 10);
        top.fillStyle(0xffffff, 1).fillCircle(mx - 2, my - 2, 5);
      }
      this.drawOffscreenWarningChevron(tx, ty, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'laser' || geom.kind === 'dash_strike') {
      const endX = enemy.targetX ?? ox + Math.cos(aimAngle) * geom.length;
      const endY = enemy.targetY ?? oy + Math.sin(aimAngle) * geom.length;
      const dx = endX - ox;
      const dy = endY - oy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const hw = geom.halfWidth;
      const isDash = geom.kind === 'dash_strike';

      // Ground dark contrast corridor
      g.fillStyle(0x090d16, 0.42).fillPoints(
        [
          { x: ox + nx * hw, y: oy + ny * hw },
          { x: endX + nx * hw, y: endY + ny * hw },
          { x: endX - nx * hw, y: endY - ny * hw },
          { x: ox - nx * hw, y: oy - ny * hw },
        ],
        true,
      );

      if (isDash) {
        // Bull-charge runway fill advancing forward along the charge distance!
        const fillEndX = ox + dx * progress;
        const fillEndY = oy + dy * progress;
        g.fillStyle(urgentFlash ? 0xfbbf24 : 0xf97316, 0.22 + progress * 0.34).fillPoints(
          [
            { x: ox + nx * hw, y: oy + ny * hw },
            { x: fillEndX + nx * hw, y: fillEndY + ny * hw },
            { x: fillEndX - nx * hw, y: fillEndY - ny * hw },
            { x: ox - nx * hw, y: oy - ny * hw },
          ],
          true,
        );
        // Outer amber-crimson runway borders
        ov.lineStyle(3.4, crimson, 0.96);
        ov.lineBetween(ox + nx * hw, oy + ny * hw, endX + nx * hw, endY + ny * hw);
        ov.lineBetween(ox - nx * hw, oy - ny * hw, endX - nx * hw, endY - ny * hw);
        ov.lineBetween(ox + nx * hw, oy + ny * hw, ox - nx * hw, oy - ny * hw);

        // Animated marching chevron arrows pointing forward along the runway!
        const chevCount = Math.max(3, Math.floor(len / 52));
        const slide = reduced ? 0 : ((time * 0.0024) % 1) / chevCount;
        ov.lineStyle(2.6, amber, 0.92);
        for (let i = 0; i < chevCount; i++) {
          const f = Math.min(0.92, (i + 0.35) / chevCount + slide);
          const cx = ox + dx * f;
          const cy = oy + dy * f;
          const wingBack = 10;
          const wingSpan = hw * 0.6;
          ov.lineBetween(
            cx - ux * wingBack + nx * wingSpan,
            cy - uy * wingBack + ny * wingSpan,
            cx + ux * 6,
            cy + uy * 6,
          );
          ov.lineBetween(
            cx - ux * wingBack - nx * wingSpan,
            cy - uy * wingBack - ny * wingSpan,
            cx + ux * 6,
            cy + uy * 6,
          );
        }

        // Crisp impact bracket at destination (endX, endY)!
        ov.lineStyle(3.4, amber, 0.98);
        ov.lineBetween(
          endX + nx * (hw + 4),
          endY + ny * (hw + 4),
          endX - nx * (hw + 4),
          endY - ny * (hw + 4),
        );
        ov.lineBetween(
          endX + nx * (hw + 4),
          endY + ny * (hw + 4),
          endX + nx * (hw + 4) - ux * 14,
          endY + ny * (hw + 4) - uy * 14,
        );
        ov.lineBetween(
          endX - nx * (hw + 4),
          endY - ny * (hw + 4),
          endX - nx * (hw + 4) - ux * 14,
          endY - ny * (hw + 4) - uy * 14,
        );
        ov.lineStyle(2, crimson, 0.92).strokeCircle(endX, endY, hw * 0.72);
      } else {
        const curHw = Math.max(4, hw * progress);
        g.fillStyle(urgentFlash ? 0xf97316 : 0xff3b3b, 0.18 + progress * 0.3).fillPoints(
          [
            { x: ox + nx * curHw, y: oy + ny * curHw },
            { x: endX + nx * curHw, y: endY + ny * curHw },
            { x: endX - nx * curHw, y: endY - ny * curHw },
            { x: ox - nx * curHw, y: oy - ny * curHw },
          ],
          true,
        );
        ov.lineStyle(3.2, crimson, 0.96);
        ov.lineBetween(ox + nx * hw, oy + ny * hw, endX + nx * hw, endY + ny * hw);
        ov.lineBetween(ox - nx * hw, oy - ny * hw, endX - nx * hw, endY - ny * hw);
        ov.lineBetween(endX + nx * hw, endY + ny * hw, endX - nx * hw, endY - ny * hw);
        ov.lineBetween(ox + nx * hw, oy + ny * hw, ox - nx * hw, oy - ny * hw);
        ov.lineStyle(1.6, amber, 0.72 * pulse);
        ov.lineBetween(ox + nx * curHw, oy + ny * curHw, endX + nx * curHw, endY + ny * curHw);
        ov.lineBetween(ox - nx * curHw, oy - ny * curHw, endX - nx * curHw, endY - ny * curHw);
        ov.lineStyle(2 + progress * 2.5, urgentFlash ? 0xffffff : 0xfbbf24, 0.8 + progress * 0.2);
        ov.lineBetween(ox, oy, endX, endY);
        const arrowCount = Math.max(2, Math.floor(len / 95));
        const slide = reduced ? 0 : ((time * 0.0018) % 1) / arrowCount;
        for (let i = 0; i < arrowCount; i++) {
          const f = Math.min(0.92, (i + 0.5) / arrowCount + slide);
          this.drawArrowhead(ov, ox + dx * f, oy + dy * f, aimAngle, 8, amber, 0.95);
        }
        top.fillStyle(0xff3b3b, 0.55).fillCircle(ox, oy, 8 + progress * 6);
        top.fillStyle(0xfef08a, 0.92).fillCircle(ox, oy, 4 + progress * 4);
      }
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'ring_nova') {
      // NEW ring_nova — Glowing Crimson-Orange DANGER DONUT + Emerald-Cyan SAFE INNER EYE!
      const innerR = geom.innerRadius;
      const outerR = geom.outerRadius;
      const bandW = Math.max(8, outerR - innerR);
      const midR = innerR + bandW * 0.5;
      const sweepOuter = innerR + bandW * progress;
      const sweepW = Math.max(4, sweepOuter - innerR);

      // Ground layer (depth 4): dark contrast donut + charge sweep donut + cool emerald-cyan SAFE inner eye!
      g.lineStyle(bandW, 0x090d16, 0.42).strokeCircle(ox, oy, midR);
      g.lineStyle(sweepW, urgentFlash ? 0xf97316 : 0xff3b3b, 0.22 + progress * 0.3).strokeCircle(
        ox,
        oy,
        innerR + sweepW * 0.5,
      );
      g.fillStyle(0x10b981, 0.16 + pulse * 0.08).fillCircle(ox, oy, Math.max(8, innerR - 2));

      // Upper overlay (depth 850): outer danger border, inner danger border, charge sweep ring, dashed safe inner ring!
      ov.lineStyle(3.4, crimson, 0.96).strokeCircle(ox, oy, outerR);
      ov.lineStyle(1.6, amber, 0.75 * pulse).strokeCircle(ox, oy, outerR - 3);
      ov.lineStyle(3.2, crimson, 0.96).strokeCircle(ox, oy, innerR);
      ov.lineStyle(2.4, amber, 0.9).strokeCircle(ox, oy, sweepOuter);

      // Subtle dashed emerald-cyan SAFE ring inside inner eye (0 .. innerRadius)
      const safeR = Math.max(12, innerR - 6);
      const safeSegs = 12;
      const safeSpin = reduced ? 0 : time * 0.0012;
      ov.lineStyle(2, 0x34d399, 0.78 + pulse * 0.2);
      for (let i = 0; i < safeSegs; i++) {
        const a0 = safeSpin + (i * Math.PI * 2) / safeSegs;
        const a1 = a0 + (Math.PI * 2) / (safeSegs * 1.85);
        ov.beginPath();
        ov.arc(ox, oy, safeR, a0, a1);
        ov.strokePath();
      }
      // Subtle emerald center diamond signifying safe eye
      ov.lineStyle(1.6, 0x5eead4, 0.72).strokeCircle(ox, oy, 12);
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'cross_laser') {
      // NEW cross_laser — Twin Perpendicular Bidirectional Corridors with outward arrowheads on all 4 arms!
      const halfLen = geom.length * 0.5;
      const hw = geom.halfWidth;
      const curHw = Math.max(4, hw * progress);
      const axes = [aimAngle, aimAngle + Math.PI / 2];

      for (const axisAngle of axes) {
        const ux = Math.cos(axisAngle);
        const uy = Math.sin(axisAngle);
        const nx = -uy;
        const ny = ux;
        const sx = ox - ux * halfLen;
        const sy = oy - uy * halfLen;
        const ex = ox + ux * halfLen;
        const ey = oy + uy * halfLen;

        // Ground dark corridor + expanding crimson fill
        g.fillStyle(0x090d16, 0.42).fillPoints(
          [
            { x: sx + nx * hw, y: sy + ny * hw },
            { x: ex + nx * hw, y: ey + ny * hw },
            { x: ex - nx * hw, y: ey - ny * hw },
            { x: sx - nx * hw, y: sy - ny * hw },
          ],
          true,
        );
        g.fillStyle(urgentFlash ? 0xf97316 : 0xff3b3b, 0.18 + progress * 0.3).fillPoints(
          [
            { x: sx + nx * curHw, y: sy + ny * curHw },
            { x: ex + nx * curHw, y: ey + ny * curHw },
            { x: ex - nx * curHw, y: ey - ny * curHw },
            { x: sx - nx * curHw, y: sy - ny * curHw },
          ],
          true,
        );

        // Upper overlay glowing crimson borders + end caps + amber centerline
        ov.lineStyle(3.2, crimson, 0.96);
        ov.lineBetween(sx + nx * hw, sy + ny * hw, ex + nx * hw, ey + ny * hw);
        ov.lineBetween(sx - nx * hw, sy - ny * hw, ex - nx * hw, ey - ny * hw);
        ov.lineBetween(sx + nx * hw, sy + ny * hw, sx - nx * hw, sy - ny * hw);
        ov.lineBetween(ex + nx * hw, ey + ny * hw, ex - nx * hw, ey - ny * hw);
        ov.lineStyle(2 + progress * 2.2, urgentFlash ? 0xffffff : 0xfbbf24, 0.85 + progress * 0.15);
        ov.lineBetween(sx, sy, ex, ey);

        // Outward arrowheads on BOTH arms of this axis (4 arms total!)
        const slide = reduced ? 0 : ((time * 0.002) % 1) * 0.28;
        for (const dirSign of [1, -1]) {
          const armAngle = dirSign > 0 ? axisAngle : axisAngle + Math.PI;
          for (const baseFrac of [0.35, 0.7]) {
            const f = Math.min(0.92, baseFrac + slide);
            const ax = ox + ux * dirSign * halfLen * f;
            const ay = oy + uy * dirSign * halfLen * f;
            this.drawArrowhead(ov, ax, ay, armAngle, 7.5, amber, 0.95);
          }
        }
      }
      // Bright converging nexus flare at center
      top.fillStyle(0xff3b3b, 0.58).fillCircle(ox, oy, 9 + progress * 6);
      top.fillStyle(0xfef08a, 0.94).fillCircle(ox, oy, 4 + progress * 4);
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else {
      // Exact circular melee danger zone matching server hit radius + lunge direction arrow!
      const r = geom.radius;
      g.fillStyle(0x090d16, 0.34).fillCircle(ox, oy, r);
      g.fillStyle(0xff3b3b, 0.14 + progress * 0.28).fillCircle(ox, oy, r * progress);
      ov.lineStyle(3, crimson, 0.88 + progress * 0.12).strokeCircle(ox, oy, r);
      ov.lineStyle(2, amber, 0.82).strokeCircle(ox, oy, r * progress);
      const arrowLen = Math.min(r * 0.78, Math.max(26, r * progress));
      ov.lineStyle(2.5, amber, 0.9);
      ov.lineBetween(ox, oy, ox + Math.cos(aimAngle) * arrowLen, oy + Math.sin(aimAngle) * arrowLen);
      this.drawArrowhead(
        ov,
        ox + Math.cos(aimAngle) * arrowLen,
        oy + Math.sin(aimAngle) * arrowLen,
        aimAngle,
        7.5,
        amber,
        0.95,
      );
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    }

    // Overhead high-contrast "!" warning badge above every winding-up enemy (always legible above crowds!)
    const warnY = Math.round(
      a.y - hpOffsetY - (a.nameplate ? 36 : 20) - (reduced ? 0 : Math.sin(time * 0.02) * 3),
    );
    const triH = enemy.isBoss ? 18 : 14;
    const triW = enemy.isBoss ? 13 : 10;
    top
      .fillStyle(0x090d16, 0.92)
      .fillTriangle(a.x, warnY - triH - 2, a.x - triW - 2, warnY + 2, a.x + triW + 2, warnY + 2);
    top
      .fillStyle(urgentFlash ? 0xfef08a : 0xff3b3b, 1)
      .fillTriangle(a.x, warnY - triH, a.x - triW, warnY, a.x + triW, warnY);
    top
      .lineStyle(1.5, 0xfef08a, 0.95)
      .strokeTriangle(a.x, warnY - triH, a.x - triW, warnY, a.x + triW, warnY);
    top.fillStyle(0x090d16, 1).fillRect(a.x - 1.5, warnY - triH + 5, 3, Math.max(4, triH - 10));
    top.fillStyle(0x090d16, 1).fillRect(a.x - 1.5, warnY - 3.5, 3, 2.5);
  }

  /** Spawns a crisp floating combat/loot/status text respecting `reducedMotion` (0 tweens when reduced!). */
  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    colorHex: string,
    opts?: { fontSize?: string; rise?: number; duration?: number; popScale?: number; depth?: number },
  ) {
    const s = this.scene;
    const reduced = this.isReducedMotion();
    const t = this.trackTransient(
      s.add
        .text(Math.round(x), Math.round(y), text, {
          fontFamily: 'Inter, sans-serif',
          fontSize: opts?.fontSize ?? '18px',
          fontStyle: 'bold',
          color: colorHex,
          stroke: '#111827',
          strokeThickness: 4,
          resolution: 2,
        })
        .setOrigin(0.5)
        .setDepth(opts?.depth ?? 1550),
    );

    if (reduced) {
      this.trackTimer(680, () => t.active && t.destroy());
      return;
    }

    if (opts?.popScale && opts.popScale > 1) {
      t.setScale(opts.popScale);
      s.tweens.add({
        targets: t,
        scaleX: 1,
        scaleY: 1,
        duration: 140,
        ease: 'Back.Out',
      });
    }
    s.tweens.add({
      targets: t,
      y: y - (opts?.rise ?? 38),
      alpha: 0,
      delay: 140,
      duration: opts?.duration ?? 760,
      ease: 'Quad.Out',
      onComplete: () => t.active && t.destroy(),
    });
  }

  /**
   * Renders combat, movement, loot, chest, shrine, potion, and boss-phase effects with pixelfx & game juice.
   * With `mate` it is somebody else's doing: the same to see, but it does not shout as loud.
   */
  effect(e: CaveEffect, mate?: Phaser.GameObjects.Sprite) {
    const s = this.scene;
    const reduced = this.isReducedMotion();
    const trackSpawn = (sp: Phaser.GameObjects.Sprite) => {
      this.trackTransient(sp);
    };
    const color =
      e.color ??
      (e.kind === 'crit'
        ? 0xfbbf24
        : e.kind === 'hurt'
          ? 0xf87171
          : e.kind === 'potion'
            ? 0x4ade80
            : e.kind === 'loot' || e.kind === 'chest_open'
              ? 0x5eead4
              : 0xf5dfae);

    if (e.kind === 'dodge') {
      play('cyber_dash');
      playPoofVfx(s, e.x, e.y, { scale: 0.72, tint: 0x7dd3fc, depth: e.y + 85, onSpawn: trackSpawn });
      const tx = e.targetX ?? e.x;
      const ty = e.targetY ?? e.y;
      if (!reduced) {
        // 4 crisp translucent ghost afterimages along the dodge path
        for (let i = 0; i < 4; i++) {
          const frac = i / 4;
          const gx = e.x + (tx - e.x) * frac;
          const gy = e.y + (ty - e.y) * frac;
          const ghost = this.trackTransient(
            s.add
              .graphics()
              .setPosition(gx, gy - 16)
              .setDepth(gy - 1),
          );
          ghost.fillStyle(0x38bdf8, 0.36 - i * 0.06).fillEllipse(0, 0, 20, 34);
          ghost.fillStyle(0xe0f2fe, 0.48 - i * 0.08).fillCircle(0, -14, 7);
          s.tweens.add({
            targets: ghost,
            alpha: 0,
            scaleX: 0.72,
            duration: 240 - i * 35,
            ease: 'Quad.Out',
            onComplete: () => ghost.active && ghost.destroy(),
          });
        }
        const streak = this.trackTransient(s.add.graphics().setDepth(e.y + 40));
        streak.lineStyle(3, 0xbae6fd, 0.78).lineBetween(e.x, e.y - 16, tx, ty - 16);
        s.tweens.add({
          targets: streak,
          alpha: 0,
          duration: 210,
          onComplete: () => streak.active && streak.destroy(),
        });
      }
      this.spawnFloatingText(tx, ty - 48, e.label ?? 'LƯỚT NÉ!', '#7dd3fc', {
        fontSize: '12px',
        rise: 22,
        duration: 500,
      });
      return;
    }

    if (e.kind === 'counter') {
      // Kim Chung Tráo — PHẢN CHẤN!
      play('cave_counter');
      spawnPixelFx(s, 'shield-block', e.x, e.y - 10, {
        scale: 1.05,
        tint: 0xfde047,
        depth: e.y + 115,
        onSpawn: trackSpawn,
      });
      const maxR = e.radius ?? 110;
      const ring = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 110),
      );
      if (reduced) {
        ring.lineStyle(3.5, 0xfde047, 0.9).strokeCircle(0, 0, maxR);
        ring.lineStyle(2, 0xffffff, 0.85).strokeCircle(0, 0, maxR * 0.72);
        this.trackTimer(280, () => ring.active && ring.destroy());
      } else {
        s.tweens.addCounter({
          from: 14,
          to: maxR,
          duration: 320,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            if (!ring.active) return;
            const v = tw.getValue() ?? 14;
            const alpha = Math.max(0, 1 - v / maxR);
            ring.clear();
            ring.lineStyle(4.5, 0xfde047, alpha).strokeCircle(0, 0, v);
            ring.lineStyle(2.2, 0xffffff, alpha * 0.9).strokeCircle(0, 0, v * 0.78);
          },
          onComplete: () => ring.active && ring.destroy(),
        });
      }
      this.spawnFloatingText(e.x, e.y - 58, '⚡ PHẢN CHẤN!', '#fde047', {
        fontSize: '18px',
        rise: 46,
        duration: 820,
        popScale: 1.35,
        depth: 1620,
      });
      return;
    }

    if (e.kind === 'decoy_burst') {
      // Ảnh Bộ — Ảnh Phân Thân!
      play('cave_decoy');
      spawnPixelFx(s, 'dark-explosion', e.x, e.y, {
        scale: 0.62,
        tint: 0xc084fc,
        depth: e.y + 110,
        onSpawn: trackSpawn,
      });
      const maxR = e.radius ?? 84;
      const ring = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 108),
      );
      if (reduced) {
        ring.lineStyle(3, 0xc084fc, 0.9).strokeCircle(0, 0, maxR);
        this.trackTimer(260, () => ring.active && ring.destroy());
      } else {
        s.tweens.addCounter({
          from: 10,
          to: maxR,
          duration: 300,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            if (!ring.active) return;
            const v = tw.getValue() ?? 10;
            const alpha = Math.max(0, 1 - v / maxR);
            ring.clear();
            ring.lineStyle(3.5, 0xc084fc, alpha).strokeCircle(0, 0, v);
            ring.lineStyle(2, 0x67e8f9, alpha * 0.9).strokeCircle(0, 0, v * 0.7);
          },
          onComplete: () => ring.active && ring.destroy(),
        });
      }
      this.spawnFloatingText(e.x, e.y - 54, 'Ảnh Phân Thân!', '#e9d5ff', {
        fontSize: '15px',
        rise: 40,
        duration: 780,
        popScale: 1.25,
        depth: 1610,
      });
      return;
    }

    if (e.kind === 'enemy_blink') {
      play('cave_blink');
      const fx = e.fromX ?? e.x;
      const fy = e.fromY ?? e.y;
      const blinkCol = e.color ?? 0xa855f7;
      spawnPixelFx(s, 'shadow-rift', fx, fy, {
        scale: 0.55,
        tint: blinkCol,
        durationMs: 520,
        depth: fy + 95,
        onSpawn: trackSpawn,
      });
      spawnPixelFx(s, 'shadow-rift', e.x, e.y, {
        scale: 0.55,
        tint: blinkCol,
        durationMs: 520,
        depth: e.y + 95,
        onSpawn: trackSpawn,
      });
      const line = this.trackTransient(s.add.graphics().setDepth(Math.max(fy, e.y) + 92));
      line.lineStyle(4, blinkCol, 0.55).lineBetween(fx, fy - 18, e.x, e.y - 18);
      line.lineStyle(1.6, 0xf5d0fe, 0.9).lineBetween(fx, fy - 18, e.x, e.y - 18);
      if (reduced) {
        this.trackTimer(260, () => line.active && line.destroy());
      } else {
        s.tweens.add({
          targets: line,
          alpha: 0,
          duration: 320,
          ease: 'Quad.Out',
          onComplete: () => line.active && line.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'volatile_burst') {
      const r = e.radius ?? 92;
      if (e.damage === 0) {
        // Initial 900ms countdown telegraph ring after Volatile Elite dies!
        play('cave_telegraph');
        const warn = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y)
            .setDepth(e.y + 94),
        );
        if (reduced) {
          warn.fillStyle(0xf97316, 0.22).fillCircle(0, 0, r);
          warn.lineStyle(3, 0xf43f5e, 0.95).strokeCircle(0, 0, r);
          this.trackTimer(e.delay ?? 820, () => warn.active && warn.destroy());
        } else {
          s.tweens.addCounter({
            from: 0.12,
            to: 1,
            duration: e.delay ?? 860,
            ease: 'Linear',
            onUpdate: (tw) => {
              if (!warn.active) return;
              const p = tw.getValue() ?? 0.12;
              warn.clear();
              warn.fillStyle(0xef4444, 0.12 + p * 0.24).fillCircle(0, 0, r * p);
              warn.lineStyle(3.2, p > 0.72 ? 0xfbbf24 : 0xf43f5e, 0.95).strokeCircle(0, 0, r);
              warn.lineStyle(2, 0xfef08a, 0.85).strokeCircle(0, 0, r * p);
            },
            onComplete: () => warn.active && warn.destroy(),
          });
        }
        // Many of them come down at once; the ring says enough.
        if (e.delay) return;
        this.spawnFloatingText(e.x, e.y - 54, e.label ?? 'BỘC PHÁ!', '#fb923c', {
          fontSize: '15px',
          rise: 32,
          duration: 780,
          popScale: 1.25,
          depth: 1610,
        });
        return;
      }

      // Detonation!
      play('cave_defeat');
      // Ice bursts as ice, spores as spores: each guardian throws what it is made of.
      const own = FALLS[e.color ?? 0];
      const tone = own ? e.color! : 0xf97316;
      spawnPixelFx(s, own ?? 'dark-explosion', e.x, e.y, {
        scale: own ? 0.6 : 0.65,
        tint: tone,
        depth: e.y + 115,
        onSpawn: trackSpawn,
      });
      const blast = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 112),
      );
      if (reduced) {
        blast.lineStyle(4, tone, 0.92).strokeCircle(0, 0, r);
        this.trackTimer(280, () => blast.active && blast.destroy());
      } else {
        s.tweens.addCounter({
          from: 14,
          to: r,
          duration: 320,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            if (!blast.active) return;
            const v = tw.getValue() ?? 14;
            const alpha = Math.max(0, 1 - v / r);
            blast.clear();
            blast.lineStyle(5, tone, alpha).strokeCircle(0, 0, v);
            blast.lineStyle(2.5, 0xfef08a, alpha).strokeCircle(0, 0, v * 0.75);
          },
          onComplete: () => blast.active && blast.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'ring_nova') {
      play('cave_nova');
      const innerR = e.innerRadius ?? 68;
      const outerR = e.outerRadius ?? 180;
      const variantFx: PixelFxName =
        e.variant === 'frost'
          ? 'frost-nova'
          : e.variant === 'magma'
            ? 'fire-ring'
            : e.variant === 'void'
              ? 'dark-explosion'
              : 'hammer-smash';
      const variantScale =
        e.variant === 'frost' ? 0.88 : e.variant === 'magma' ? 1.05 : e.variant === 'void' ? 0.82 : 1.08;
      spawnPixelFx(s, variantFx, e.x, e.y, {
        scale: variantScale,
        tint: e.variant === 'amber' || !e.variant ? (e.color ?? 0xf59e0b) : undefined,
        depth: e.y + 108,
        onSpawn: trackSpawn,
      });

      const novaCol =
        e.color ??
        (e.variant === 'frost'
          ? 0x38bdf8
          : e.variant === 'magma'
            ? 0xf97316
            : e.variant === 'void'
              ? 0xe879f9
              : 0xf59e0b);
      const donut = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 104),
      );
      if (reduced) {
        donut.lineStyle(outerR - innerR, novaCol, 0.32).strokeCircle(0, 0, (innerR + outerR) * 0.5);
        donut.lineStyle(3, 0xffffff, 0.85).strokeCircle(0, 0, outerR);
        donut.lineStyle(2.5, 0x34d399, 0.85).strokeCircle(0, 0, innerR);
        this.trackTimer(300, () => donut.active && donut.destroy());
      } else {
        s.tweens.addCounter({
          from: 0,
          to: 1,
          duration: 380,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            if (!donut.active) return;
            const t = tw.getValue() ?? 0;
            const alpha = Math.max(0, 1 - t);
            const curR = innerR + (outerR - innerR) * t;
            donut.clear();
            donut.lineStyle(12 + (1 - t) * 14, novaCol, alpha * 0.62).strokeCircle(0, 0, curR);
            donut.lineStyle(3, 0xffffff, alpha * 0.9).strokeCircle(0, 0, curR);
          },
          onComplete: () => donut.active && donut.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'cross_laser') {
      play('cyber_slash');
      const baseAng = e.angle ?? 0;
      const halfLen = (e.length ?? 360) * 0.5;
      const hw = e.halfWidth ?? 24;
      const beamCol = e.color ?? 0xe879f9;

      for (const armAng of [baseAng, baseAng + Math.PI, baseAng + Math.PI / 2, baseAng - Math.PI / 2]) {
        spawnPixelFx(s, 'arcane-beam', e.x, e.y, {
          rotation: armAng,
          scaleX: Math.max(0.35, halfLen / 225),
          scaleY: 0.66,
          tint: beamCol,
          durationMs: 420,
          depth: 1595,
          onSpawn: trackSpawn,
        });
      }

      const beams = this.trackTransient(s.add.graphics().setDepth(1600));
      for (const axisAng of [baseAng, baseAng + Math.PI / 2]) {
        const dx = Math.cos(axisAng) * halfLen;
        const dy = Math.sin(axisAng) * halfLen;
        beams.lineStyle(hw * 2, 0xff3b3b, 0.34).lineBetween(e.x - dx, e.y - dy, e.x + dx, e.y + dy);
        beams.lineStyle(hw * 1.05, beamCol, 0.85).lineBetween(e.x - dx, e.y - dy, e.x + dx, e.y + dy);
        beams.lineStyle(8, 0xffffff, 0.98).lineBetween(e.x - dx, e.y - dy, e.x + dx, e.y + dy);
      }
      beams.fillStyle(beamCol, 0.72).fillCircle(e.x, e.y, 20);
      beams.fillStyle(0xffffff, 0.98).fillCircle(e.x, e.y, 11);

      if (reduced) {
        this.trackTimer(280, () => beams.active && beams.destroy());
      } else {
        s.tweens.add({
          targets: beams,
          alpha: 0,
          duration: 360,
          ease: 'Sine.In',
          onComplete: () => beams.active && beams.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'dash_strike') {
      play('cave_charge');
      const fx = e.fromX ?? e.x;
      const fy = e.fromY ?? e.y;
      const tx = e.toX ?? e.targetX ?? e.x;
      const ty = e.toY ?? e.targetY ?? e.y;
      spawnPixelFx(s, 'heavy-landing', tx, ty, {
        scale: 0.88,
        tint: color,
        depth: ty + 98,
        onSpawn: trackSpawn,
      });

      const trail = this.trackTransient(s.add.graphics().setDepth(Math.max(fy, ty) + 92));
      trail.lineStyle(18, color, 0.3).lineBetween(fx, fy - 8, tx, ty - 8);
      trail.lineStyle(6, 0xfef08a, 0.72).lineBetween(fx, fy - 8, tx, ty - 8);

      if (reduced) {
        this.trackTimer(260, () => trail.active && trail.destroy());
        return;
      }
      s.tweens.add({
        targets: trail,
        alpha: 0,
        duration: 300,
        ease: 'Quad.Out',
        onComplete: () => trail.active && trail.destroy(),
      });
      for (let i = 0; i < 6; i++) {
        const frac = i / 5;
        const px = fx + (tx - fx) * frac;
        const py = fy + (ty - fy) * frac;
        const puff = this.trackTransient(
          s.add.circle(px, py - 4, 5 + (i % 2) * 2, i % 2 === 0 ? color : 0xfef08a, 0.75).setDepth(py + 94),
        );
        s.tweens.add({
          targets: puff,
          y: py - 18,
          scale: 1.6,
          alpha: 0,
          duration: 280 + i * 25,
          ease: 'Quad.Out',
          onComplete: () => puff.active && puff.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'orb_fan') {
      play('cave_orb');
      const flash = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 96),
      );
      flash.lineStyle(3, color, 0.88).strokeCircle(0, 0, 22);
      flash.fillStyle(0xffffff, 0.7).fillCircle(0, 0, 8);
      if (reduced) {
        this.trackTimer(180, () => flash.active && flash.destroy());
      } else {
        s.tweens.add({
          targets: flash,
          scaleX: 1.8,
          scaleY: 1.8,
          alpha: 0,
          duration: 210,
          ease: 'Quad.Out',
          onComplete: () => flash.active && flash.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'potion') {
      play('cave_loot');
      playHealingBloomVfx(s, e.x, e.y, { scale: 0.9, depth: e.y + 100, onSpawn: trackSpawn });
      if (!reduced) {
        const ring = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y - 10)
            .setDepth(e.y + 90),
        );
        s.tweens.addCounter({
          from: 10,
          to: 54,
          duration: 380,
          ease: 'Quad.Out',
          onUpdate: (tw) => {
            if (!ring.active) return;
            const v = tw.getValue() ?? 10;
            ring.clear();
            ring.lineStyle(3, 0x4ade80, 1 - v / 54).strokeEllipse(0, 6, v * 1.4, v * 0.7);
          },
          onComplete: () => ring.active && ring.destroy(),
        });
      }
      this.spawnFloatingText(e.x, e.y - 52, `+${e.amount ?? 45} HP`, '#4ade80', {
        fontSize: '20px',
        rise: 46,
        popScale: 1.25,
      });
      return;
    }

    if (e.kind === 'chest_open') {
      play('cave_loot');
      spawnPixelFx(s, 'chest-open', e.x, e.y, { scale: 0.85, depth: e.y + 115, onSpawn: trackSpawn });
      playConfettiVfx(s, e.x, e.y - 12, { scale: 0.75, depth: e.y + 125, onSpawn: trackSpawn });
      if (!reduced) {
        for (let i = 0; i < 12; i++) {
          const ang = (i * Math.PI * 2) / 12;
          const gem = this.trackTransient(
            s.add.rectangle(e.x, e.y - 14, 5, 5, i % 2 === 0 ? 0xfacc15 : color).setDepth(1420),
          );
          s.tweens.add({
            targets: gem,
            x: e.x + Math.cos(ang) * (34 + (i % 3) * 14),
            y: e.y - 26 + Math.sin(ang) * 26,
            alpha: 0,
            angle: 180,
            duration: 460 + i * 24,
            ease: 'Cubic.Out',
            onComplete: () => gem.active && gem.destroy(),
          });
        }
      }
      this.spawnFloatingText(e.x, e.y - 62, e.label ?? '✨ RƯƠNG KHO BÁU!', '#fef08a', {
        fontSize: '16px',
        rise: 48,
        duration: 950,
        popScale: 1.3,
      });
      return;
    }

    if (e.kind === 'gem') {
      play('cave_loot');
      playHealingBloomVfx(s, e.x, e.y, { scale: 0.8, tint: color, depth: e.y + 112, onSpawn: trackSpawn });
      this.spawnFloatingText(e.x, e.y - 60, e.label ?? '', '#f5e9ff', {
        fontSize: '15px',
        rise: 40,
        duration: 1000,
      });
      return;
    }

    if (
      e.kind === 'perfect' ||
      e.kind === 'ward' ||
      e.kind === 'soul_save' ||
      e.kind === 'soul_eat' ||
      e.kind === 'soul_slip'
    ) {
      play(e.kind === 'perfect' || e.kind === 'soul_slip' ? 'cyber_dash' : 'cave_counter');
      if (e.kind === 'ward')
        spawnPixelFx(s, 'shield-block', e.x, e.y - 10, {
          scale: 0.85,
          tint: color,
          depth: e.y + 115,
          onSpawn: trackSpawn,
        });
      this.spawnFloatingText(e.x, e.y - 62, e.label ?? '', '#e9d5ff', {
        fontSize: '15px',
        rise: 30,
        duration: 620,
      });
      return;
    }

    if (e.kind === 'freeze') {
      playHitSparkVfx(s, e.x, e.y - 18, { tint: 0x7dd3fc, scale: 0.8, depth: e.y + 90, onSpawn: trackSpawn });
      return;
    }

    if (e.kind === 'surge') {
      play('cave_counter');
      const ring = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y - 1),
      );
      ring.lineStyle(3, color, 0.9).strokeEllipse(0, 4, 90, 40);
      ring.fillStyle(color, 0.16).fillEllipse(0, 4, 84, 36);
      s.tweens.add({
        targets: ring,
        alpha: 0,
        ...(reduced ? {} : { scale: 1.5 }),
        duration: 520,
        onComplete: () => ring.active && ring.destroy(),
      });
      this.spawnFloatingText(e.x, e.y - 62, e.label ?? '', '#fef3c7', {
        fontSize: '16px',
        rise: 34,
        duration: 800,
      });
      return;
    }

    if (e.kind === 'fire_wave') {
      const angle = e.angle ?? 0;
      const far = e.length ?? 200;
      const wave = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y - 10)
          .setDepth(e.y + 60),
      );
      const draw = (t: number) => {
        if (!wave.active) return;
        wave.clear();
        for (const [back, tone, wide] of [
          [0, 0xfb923c, 9],
          [16, 0xf97316, 7],
          [30, 0xfde68a, 3],
        ] as const) {
          const r = Math.max(8, far * t - back);
          wave.lineStyle(wide, tone, (1 - t) * 0.9 + 0.1).beginPath();
          wave.arc(0, 0, r, angle - 0.55, angle + 0.55).strokePath();
        }
      };
      if (reduced) {
        draw(0.75);
        this.trackTimer(260, () => wave.active && wave.destroy());
      } else
        s.tweens.addCounter({
          from: 0.15,
          to: 1,
          duration: 300,
          ease: 'Quad.Out',
          onUpdate: (tw) => draw(tw.getValue() ?? 1),
          onComplete: () => wave.active && wave.destroy(),
        });
      return;
    }

    if (e.kind === 'boss_fall') {
      play('cave_boss_roar');
      let body: Phaser.GameObjects.Sprite | null = null;
      for (const a of this.actors.values()) if (a.isBoss && a.sprite.active) body = a.sprite;
      this.hall.fall(e, body, reduced);
      this.trackTimer(1250, () => play('cyber_gold'));
      this.onShow({ kind: 'fall', name: e.label ?? '', at: { x: e.x, y: e.y } });
      return;
    }
    if (e.kind === 'wrath') {
      play('cave_wrath');
      this.hall.wrath(e, reduced);
      return;
    }
    if (e.kind === 'urn') {
      play('cave_urn');
      spawnPixelFx(s, 'poof', e.x, e.y - 14, {
        scale: 0.6,
        tint: 0xd9a066,
        depth: e.y + 20,
        onSpawn: trackSpawn,
      });
      return;
    }
    if (e.kind === 'bloom') {
      play('cave_bloom');
      spawnPixelFx(s, 'healing-bloom', e.x, e.y - 10, { scale: 1.3, depth: e.y + 20, onSpawn: trackSpawn });
      return;
    }
    if (e.kind === 'spikes') {
      play('cave_spikes');
      if (!s.textures.exists('cave:spikes:out')) s.textures.addCanvas('cave:spikes:out', paintSpikesOut());
      const out = this.trackTransient(
        s.add
          .image(e.x, e.y, 'cave:spikes:out')
          .setOrigin(0.5, THING_FOOT.spikes)
          .setDepth(e.y + 4),
      );
      this.trackTimer(480, () => out.active && out.destroy());
      return;
    }
    if (e.kind === 'chime') {
      // Every stone has a note of its own, so the song can be learnt by ear as well.
      if ((e.count ?? 0) < 0) play('cave_wrong');
      else if (e.color === 0xf97316) play('cave_flame');
      else play('cave_stone', 2 ** ([0, 2, 4, 7, 9, 12][(e.count ?? 0) % 6]! / 12));
      spawnPixelFx(s, 'hit-spark', e.x, e.y - 40, {
        scale: 0.7,
        tint: color,
        depth: e.y + 30,
        onSpawn: trackSpawn,
      });
      return;
    }
    if (e.kind === 'solved') {
      play('cave_solved');
      spawnPixelFx(s, 'sunburst', e.x, e.y - 24, {
        durationMs: 900,
        scale: 1.1,
        tint: color,
        depth: e.y + 40,
        onSpawn: trackSpawn,
      });
      this.spawnFloatingText(e.x, e.y - 60, e.label ?? '', '#c7d2fe', {
        fontSize: '18px',
        rise: 40,
        duration: 1300,
        popScale: 1.3,
        depth: 1620,
      });
      return;
    }
    if (e.kind === 'boss_phase') {
      play('cave_boss_roar');
      playFireworkVfx(s, e.x, e.y - 20, { scale: 0.95, tint: color, depth: 1520, onSpawn: trackSpawn });
      if (!reduced) {
        const wave = this.trackTransient(s.add.graphics().setPosition(e.x, e.y).setDepth(1500));
        s.tweens.addCounter({
          from: 18,
          to: 185,
          duration: 520,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            if (!wave.active) return;
            const v = tw.getValue() ?? 18;
            wave.clear();
            wave.lineStyle(5, 0xef4444, 1 - v / 185).strokeCircle(0, 0, v);
            wave.lineStyle(2, 0xe879f9, 1 - v / 185).strokeCircle(0, 0, v * 0.72);
          },
          onComplete: () => wave.active && wave.destroy(),
        });
      }
      this.spawnFloatingText(e.x, e.y - 94, e.label ?? '🔥 CUỒNG NỘ!', '#fca5a5', {
        fontSize: '21px',
        rise: 46,
        duration: 1150,
        popScale: 1.4,
        depth: 1650,
      });
      return;
    }

    if (e.kind === 'hazard_tick') {
      const isHeal =
        (e.amount ?? 0) > 0 &&
        (e.color === 0x4ade80 ||
          e.color === 0x5eead4 ||
          e.color === 0x34d399 ||
          e.color === 0x6ee7b7 ||
          Boolean(e.label?.includes('Suối')) ||
          Boolean(e.label?.includes('Linh Tuyền')) ||
          Boolean(e.label?.includes('Hồi')));
      const txt = isHeal ? `+${e.amount ?? 0}` : `−${Math.abs(e.amount ?? 0)}`;
      this.spawnFloatingText(e.x, e.y - 44, txt, isHeal ? '#5eead4' : '#fb923c', {
        fontSize: '14px',
        rise: 26,
        duration: 540,
      });
      return;
    }

    if (e.kind === 'portal') {
      play('pop');
      playPoofVfx(s, e.x, e.y, { scale: 0.95, tint: color, depth: e.y + 110, onSpawn: trackSpawn });
      return;
    }

    if (e.kind === 'radial_burst') {
      play('cave_swing');
      spawnPixelFx(s, 'heavy-landing', e.x, e.y, {
        scale: 0.84,
        tint: 0xff3b3b,
        depth: e.y + 96,
        onSpawn: trackSpawn,
      });
      const burstRingCol = 0xff3b3b;
      const burstNeedleCol = 0xf97316;
      if (reduced) {
        const ring = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y)
            .setDepth(e.y + 98),
        );
        ring.lineStyle(3.5, burstRingCol, 0.85).strokeCircle(0, 0, 96);
        this.trackTimer(260, () => ring.active && ring.destroy());
        return;
      }
      const ring = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 98),
      );
      s.tweens.addCounter({
        from: 10,
        to: 102,
        duration: 340,
        ease: 'Quad.Out',
        onUpdate: (tw) => {
          if (!ring.active) return;
          const val = tw.getValue() ?? 0;
          ring.clear();
          ring.lineStyle(3.5, burstRingCol, 1 - val / 102).strokeCircle(0, 0, val);
          ring.lineStyle(2, 0xfbbf24, (1 - val / 102) * 0.85).strokeCircle(0, 0, val * 0.78);
        },
        onComplete: () => ring.active && ring.destroy(),
      });
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const needle = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y)
            .setDepth(e.y + 99),
        );
        needle.rotation = ang;
        needle.fillStyle(burstNeedleCol).fillPoints(
          [
            { x: -3.5, y: 0 },
            { x: 0, y: -9 },
            { x: 3.5, y: 0 },
            { x: 0, y: 9 },
          ],
          true,
        );
        needle.lineStyle(1.2, 0xfef08a).lineBetween(0, -7, 0, 7);
        s.tweens.add({
          targets: needle,
          x: e.x + Math.cos(ang) * 96,
          y: e.y + Math.sin(ang) * 96,
          alpha: 0,
          scale: 0.4,
          duration: 320,
          ease: 'Cubic.Out',
          onComplete: () => needle.active && needle.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'cone_slam') {
      play('cave_hit');
      const ang = e.angle ?? 0;
      const slamColor = e.color ?? 0x38bdf8;
      spawnPixelFx(s, 'hammer-smash', e.x + Math.cos(ang) * 28, e.y + Math.sin(ang) * 20, {
        scale: 0.92,
        tint: slamColor,
        depth: e.y + 96,
        onSpawn: trackSpawn,
      });
      const fissure = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y - 1),
      );
      fissure.lineStyle(3, 0x090d16, 0.9);
      for (let i = -2; i <= 2; i++) {
        const fa = ang + (i * Math.PI) / 10;
        const fDist = 114 + (Math.abs(i) === 2 ? -24 : 0);
        fissure.lineBetween(0, 0, Math.cos(fa) * fDist, Math.sin(fa) * fDist);
      }
      fissure.lineStyle(2, slamColor, 0.88);
      for (let i = -2; i <= 2; i++) {
        const fa = ang + (i * Math.PI) / 10;
        fissure.lineBetween(0, 0, Math.cos(fa) * 98, Math.sin(fa) * 98);
      }
      if (reduced) {
        this.trackTimer(340, () => fissure.active && fissure.destroy());
        return;
      }
      s.tweens.add({
        targets: fissure,
        alpha: 0,
        delay: 200,
        duration: 400,
        onComplete: () => fissure.active && fissure.destroy(),
      });
      for (let i = 0; i < 12; i++) {
        const ra = ang - Math.PI / 3 + (Math.random() * Math.PI * 2) / 3;
        const dist = 32 + Math.random() * 88;
        const chunk = this.trackTransient(
          s.add
            .rectangle(e.x, e.y, 4 + Math.random() * 4, 4 + Math.random() * 4, slamColor)
            .setDepth(e.y + 100),
        );
        s.tweens.add({
          targets: chunk,
          x: e.x + Math.cos(ra) * dist,
          y: e.y + Math.sin(ra) * dist - 16,
          angle: 180,
          scale: 0.2,
          alpha: 0,
          duration: 350 + Math.random() * 150,
          ease: 'Quad.Out',
          onComplete: () => chunk.active && chunk.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'poison_spray') {
      play('cave_swing');
      const ang = e.angle ?? 0;
      spawnPixelFx(s, 'acid-splash', e.x + Math.cos(ang) * 44, e.y + Math.sin(ang) * 44, {
        scale: 0.88,
        tint: 0xa3e635,
        depth: e.y + 98,
        onSpawn: trackSpawn,
      });
      if (reduced) {
        const arcG = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y)
            .setDepth(e.y + 90),
        );
        arcG.fillStyle(0x84cc16, 0.35);
        arcG.beginPath();
        arcG.moveTo(0, 0);
        arcG.arc(0, 0, 120, ang - Math.PI / 4, ang + Math.PI / 4);
        arcG.closePath();
        arcG.fillPath();
        this.trackTimer(260, () => arcG.active && arcG.destroy());
        return;
      }
      for (let i = 0; i < 14; i++) {
        const spread = ang - Math.PI / 4 + (Math.random() * Math.PI) / 2;
        const dist = 42 + Math.random() * 98;
        const drop = this.trackTransient(s.add.ellipse(e.x, e.y, 6, 4, 0x84cc16).setDepth(e.y + 100));
        drop.rotation = spread;
        s.tweens.add({
          targets: drop,
          x: e.x + Math.cos(spread) * dist,
          y: e.y + Math.sin(spread) * dist,
          duration: 220 + Math.random() * 120,
          ease: 'Quad.Out',
          onComplete: () => {
            if (!this.isSceneActive() || !drop.active) return;
            drop.setFillStyle(0x22c55e, 0.7).setScale(1.5, 0.8);
            s.tweens.add({
              targets: drop,
              alpha: 0,
              scaleX: 2.2,
              scaleY: 1.2,
              duration: 360,
              onComplete: () => drop.active && drop.destroy(),
            });
          },
        });
      }
      return;
    }

    if (e.kind === 'meteor') {
      play('cave_defeat');
      const isVoid = this.floor >= 16 || e.color === 0xa855f7 || e.color === 0xc084fc || e.color === 0xe879f9;
      const craterFill = isVoid ? 0x3b0764 : 0x451a03;
      const craterRim = isVoid ? 0xa855f7 : 0xf97316;
      const ringCol = isVoid ? 0xd8b4fe : 0xfbbf24;

      if (reduced) {
        const crater = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x, e.y)
            .setDepth(e.y - 1),
        );
        crater.fillStyle(craterFill, 0.7).fillEllipse(0, 0, 74, 38);
        crater.lineStyle(2, craterRim, 0.9).strokeEllipse(0, 0, 74, 38);
        this.trackTimer(380, () => crater.active && crater.destroy());
        return;
      }

      const meteor = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x - 18, e.y - 180)
          .setDepth(1600),
      );
      meteor.fillStyle(isVoid ? 0x7c3aed : 0xdc2626, 0.88).fillCircle(0, 0, 14);
      meteor.fillStyle(isVoid ? 0xc084fc : 0xf97316, 0.96).fillCircle(-2, -2, 9);
      meteor.fillStyle(0xffffff, 1).fillCircle(-3, -3, 4);

      s.tweens.add({
        targets: meteor,
        x: e.x,
        y: e.y,
        duration: 110,
        ease: 'Quad.In',
        onComplete: () => {
          if (!this.isSceneActive()) return;
          if (meteor.active) meteor.destroy();
          spawnPixelFx(s, isVoid ? 'dark-explosion' : 'fire-ring', e.x, e.y, {
            scale: isVoid ? 0.68 : 0.78,
            depth: e.y + 106,
            onSpawn: trackSpawn,
          });
          const crater = this.trackTransient(
            s.add
              .graphics()
              .setPosition(e.x, e.y)
              .setDepth(e.y - 1),
          );
          crater.fillStyle(craterFill, 0.72).fillEllipse(0, 0, 76, 40);
          crater.lineStyle(2, craterRim, 0.9).strokeEllipse(0, 0, 76, 40);
          s.tweens.add({
            targets: crater,
            alpha: 0,
            delay: 280,
            duration: 460,
            onComplete: () => crater.active && crater.destroy(),
          });
          const ring = this.trackTransient(s.add.graphics().setPosition(e.x, e.y).setDepth(1500));
          s.tweens.addCounter({
            from: 10,
            to: 88,
            duration: 280,
            onUpdate: (tw) => {
              if (!ring.active) return;
              const val = tw.getValue() ?? 0;
              ring.clear();
              ring.lineStyle(4, ringCol, 1 - val / 88).strokeCircle(0, 0, val);
            },
            onComplete: () => ring.active && ring.destroy(),
          });
        },
      });
      return;
    }

    if (e.kind === 'laser') {
      play('cave_swing');
      const targetX = e.targetX ?? e.x + 300;
      const targetY = e.targetY ?? e.y;
      const beamLen = Math.max(40, Math.hypot(targetX - e.x, targetY - e.y));
      const beamAng = e.angle ?? Math.atan2(targetY - e.y, targetX - e.x);
      spawnPixelFx(s, 'arcane-beam', e.x, e.y, {
        rotation: beamAng,
        scaleX: beamLen / 225,
        scaleY: 0.72,
        tint: e.color ?? 0x38bdf8,
        durationMs: 360,
        depth: 1595,
        onSpawn: trackSpawn,
      });

      const beam = this.trackTransient(s.add.graphics().setDepth(1600));
      // Match fired laser width 1:1 with authoritative hitbox (halfWidth = 26 -> 52px outer glow + 28px bright core)
      beam.lineStyle(52, 0xff3b3b, 0.34).lineBetween(e.x, e.y, targetX, targetY);
      beam.lineStyle(28, e.color ?? 0x38bdf8, 0.85).lineBetween(e.x, e.y, targetX, targetY);
      beam.lineStyle(10, 0xffffff, 0.98).lineBetween(e.x, e.y, targetX, targetY);
      if (reduced) {
        this.trackTimer(260, () => beam.active && beam.destroy());
        return;
      }
      s.tweens.add({
        targets: beam,
        alpha: 0,
        duration: 300,
        ease: 'Sine.In',
        onComplete: () => beam.active && beam.destroy(),
      });
      return;
    }

    if (e.kind === 'shock' || e.kind === 'starburst' || e.kind === 'spark') {
      // From the one that was hit over to those beside it.
      const near = (e.struck ?? []).flatMap((id) => this.actors.get(id) ?? []);
      const g = this.trackTransient(s.add.graphics().setDepth(e.y + 108));
      if (e.kind === 'shock')
        for (const a of near) {
          const steps = 6;
          const jag = Array.from({ length: steps + 1 }, (_, i) => ({
            x: e.x + ((a.x - e.x) * i) / steps + (i % steps ? (Math.random() - 0.5) * 18 : 0),
            y: e.y - 20 + ((a.y - e.y) * i) / steps + (i % steps ? (Math.random() - 0.5) * 18 : 0),
          }));
          for (const [w, tone] of [
            [4, 0x6366f1],
            [1.8, 0xfffde8],
          ] as const) {
            g.lineStyle(w, tone, 0.9);
            jag.slice(1).forEach((p, i) => g.lineBetween(jag[i]!.x, jag[i]!.y, p.x, p.y));
          }
        }
      else {
        g.lineStyle(3, e.color ?? 0x93c5fd, 0.9).strokeEllipse(e.x, e.y - 8, 150, 84);
        g.lineStyle(1.4, 0xffffff, 0.9).strokeEllipse(e.x, e.y - 8, 124, 68);
      }
      if (reduced) this.trackTimer(160, () => g.active && g.destroy());
      else
        s.tweens.add({
          targets: g,
          alpha: 0,
          duration: 240,
          onComplete: () => g.active && g.destroy(),
        });
      return;
    }

    if (e.kind === 'slash') {
      const angle = e.angle ?? 0;

      // Monster Melee — ZERO human swords for beasts!
      if (e.isMonster) {
        play('cave_swing');
        const ek = e.enemyKind;
        if (ek === 'bat' || ek === 'hound' || ek === 'mimic') {
          spawnPixelFx(s, 'claw-swipe', e.x, e.y - 10, {
            rotation: angle,
            scale: 0.85,
            tint: color,
            depth: e.y + 102,
            onSpawn: trackSpawn,
          });
          // Crisp 3-claw scratch visual (visible even under reducedMotion!)
          const claws = this.trackTransient(
            s.add
              .graphics()
              .setPosition(e.x + Math.cos(angle) * 26, e.y - 12 + Math.sin(angle) * 20)
              .setDepth(e.y + 103),
          );
          claws.rotation = angle;
          claws.lineStyle(2.4, color, 0.92);
          for (const dy of [-9, 0, 9]) {
            claws.lineBetween(-12, dy - 3, 14, dy + 3);
          }
          if (reduced) {
            this.trackTimer(160, () => claws.active && claws.destroy());
          } else {
            s.tweens.add({
              targets: claws,
              alpha: 0,
              scaleX: 1.3,
              duration: 180,
              ease: 'Quad.Out',
              onComplete: () => claws.active && claws.destroy(),
            });
          }
        } else if (ek === 'scorpion' || ek === 'serpent') {
          spawnPixelFx(s, 'acid-splash', e.x + Math.cos(angle) * 26, e.y + Math.sin(angle) * 26, {
            scale: 0.62,
            tint: color,
            depth: e.y + 102,
            onSpawn: trackSpawn,
          });
        } else {
          spawnPixelFx(s, 'heavy-landing', e.x + Math.cos(angle) * 22, e.y + Math.sin(angle) * 22, {
            scale: 0.58,
            tint: color,
            depth: e.y + 102,
            onSpawn: trackSpawn,
          });
        }
        return;
      }

      // Player Basic Sword 3-Hit Combo!
      const comboStep = e.comboStep ?? (((this.swing++ % 3) + 1) as 1 | 2 | 3);
      const weaponId: CaveWeapon = e.weaponId ?? this.currentWeapon;
      const soul = e.soul && SOULS[e.soul];
      const slashColor =
        soul?.color ?? (e.weaponId ? slashColorOf(weaponId) : (e.color ?? slashColorOf(weaponId)));

      // The swing is drawn by the avatar, sword trail and all; here is only what it does to the air and the enemy.
      // Hit 2 cross-flash sparks / Hit 3 Finisher 45ms hit-stop flash + gold spark burst!
      const struck = (e.struck ?? []).flatMap((id) => this.actors.get(id) ?? []);
      if (e.shot)
        for (const way of e.shot.fan ?? [{ angle, far: e.shot.far }])
          this.trackTransient(
            flyShot(s, {
              weapon: soul?.weapon ?? getCaveWeapon(weaponId).swordItemId,
              x: e.x,
              y: e.y,
              height: this.player()?.bowHeight,
              ...e.shot,
              ...way,
            }),
          );
      if (!struck.length) return;
      if (comboStep === 3) play('cave_combo3');
      if (reduced) return;
      if (comboStep === 2) {
        const xSpark = this.trackTransient(
          s.add
            .graphics()
            .setPosition(e.x + Math.cos(angle) * 42, e.y - 14 + Math.sin(angle) * 32)
            .setDepth(e.y + 106),
        );
        xSpark.lineStyle(2.5, slashColor, 0.95).lineBetween(-12, -12, 12, 12).lineBetween(-12, 12, 12, -12);
        xSpark.lineStyle(1.4, 0xffffff, 0.95).lineBetween(-8, -8, 8, 8).lineBetween(-8, 8, 8, -8);
        s.tweens.add({
          targets: xSpark,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0,
          duration: 160,
          ease: 'Quad.Out',
          onComplete: () => xSpark.active && xSpark.destroy(),
        });
      } else if (comboStep === 3) {
        // Brief 45ms visual hit-stop flash on nearby struck enemies!
        const impactX = e.x + Math.cos(angle) * 52;
        const impactY = e.y + Math.sin(angle) * 42;
        for (const a of struck) a.hitStopUntil = s.time.now + 45;
        const burstFlash = this.trackTransient(
          s.add
            .graphics()
            .setPosition(impactX, impactY - 12)
            .setDepth(e.y + 108),
        );
        burstFlash.fillStyle(0xffffff, 0.72).fillCircle(0, 0, 14);
        burstFlash.lineStyle(3, 0xfbbf24, 0.95).strokeCircle(0, 0, 22);
        s.tweens.add({
          targets: burstFlash,
          scaleX: 1.85,
          scaleY: 1.85,
          alpha: 0,
          duration: 165,
          ease: 'Cubic.Out',
          onComplete: () => burstFlash.active && burstFlash.destroy(),
        });
        for (let i = 0; i < 8; i++) {
          const sa = angle - 0.9 + (i / 7) * 1.8;
          const sp = this.trackTransient(
            s.add
              .rectangle(impactX, impactY - 12, 4, 4, i % 2 === 0 ? 0xfde047 : slashColor)
              .setDepth(e.y + 109),
          );
          s.tweens.add({
            targets: sp,
            x: impactX + Math.cos(sa) * (32 + (i % 3) * 14),
            y: impactY - 12 + Math.sin(sa) * (28 + (i % 2) * 12),
            alpha: 0,
            scale: 0.2,
            duration: 210 + i * 16,
            ease: 'Quad.Out',
            onComplete: () => sp.active && sp.destroy(),
          });
        }
      }
      return;
    }

    if (e.kind === 'hit' || e.kind === 'crit' || e.kind === 'hurt') {
      const isCrit = e.kind === 'crit';
      play(e.kind === 'hurt' ? 'cave_hurt' : isCrit ? 'cyber_headshot' : 'cave_hit');
      playHitSparkVfx(s, e.x, e.y - 14, {
        tint: isCrit ? 0xfde047 : color,
        scale: isCrit ? 1.15 : 0.85,
        depth: 1440,
        onSpawn: trackSpawn,
      });

      for (const a of this.actors.values()) {
        if (Math.hypot(a.x - e.x, a.y - e.y) < 44) {
          a.hit = s.time.now + 145;
          if (isCrit && !reduced) a.hitStopUntil = s.time.now + 38;
        }
      }

      const spark = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y - 26)
          .setDepth(1430),
      );
      const spLen = isCrit ? 17 : 12;
      spark.lineStyle(isCrit ? 4 : 3, isCrit ? 0xfef08a : 0xfff4d4);
      spark.lineBetween(-spLen, -spLen, spLen, spLen).lineBetween(-spLen + 2, spLen, spLen - 2, -spLen);
      if (isCrit) {
        spark.lineStyle(2, 0xf97316).strokeCircle(0, 0, 14);
      }

      if (reduced) {
        this.trackTimer(140, () => spark.active && spark.destroy());
      } else {
        s.tweens.add({
          targets: spark,
          scaleX: isCrit ? 1.9 : 1.5,
          scaleY: isCrit ? 1.9 : 1.5,
          alpha: 0,
          duration: isCrit ? 180 : 130,
          onComplete: () => spark.active && spark.destroy(),
        });

        // Elemental weapon procs: Flame ember sparks & Frost crystalline shard glimmers!
        const isFlameProc =
          !mate && e.kind !== 'hurt' && (e.color === 0xf97316 || this.currentWeapon === 'flame');
        const isFrostProc =
          !mate && e.kind !== 'hurt' && (e.color === 0x38bdf8 || this.currentWeapon === 'frost');
        if (isFlameProc) {
          for (let i = 0; i < 6; i++) {
            const ang = (i * Math.PI * 2) / 6 + 0.3;
            const ember = this.trackTransient(
              s.add.rectangle(e.x, e.y - 18, 3.5, 3.5, i % 2 === 0 ? 0xf97316 : 0xfef08a).setDepth(1445),
            );
            s.tweens.add({
              targets: ember,
              x: e.x + Math.cos(ang) * 26,
              y: e.y - 34 + Math.sin(ang) * 16,
              alpha: 0,
              scale: 0.3,
              duration: 280 + i * 24,
              ease: 'Quad.Out',
              onComplete: () => ember.active && ember.destroy(),
            });
          }
        } else if (isFrostProc) {
          for (let i = 0; i < 5; i++) {
            const ang = (i * Math.PI * 2) / 5;
            const shard = this.trackTransient(
              s.add
                .graphics()
                .setPosition(e.x, e.y - 20)
                .setDepth(1445),
            );
            shard.fillStyle(i % 2 === 0 ? 0x7dd3fc : 0xe0f2fe, 0.95).fillPoints(
              [
                { x: 0, y: -5 },
                { x: 3.5, y: 0 },
                { x: 0, y: 5 },
                { x: -3.5, y: 0 },
              ],
              true,
            );
            s.tweens.add({
              targets: shard,
              x: e.x + Math.cos(ang) * 24,
              y: e.y - 20 + Math.sin(ang) * 20,
              alpha: 0,
              angle: 90,
              duration: 260 + i * 24,
              ease: 'Quad.Out',
              onComplete: () => shard.active && shard.destroy(),
            });
          }
        }
      }

      if (e.kind === 'hurt') {
        const pSprite = mate ?? this.getPlayerSprite();
        pSprite?.setTint(0xff9a94);
        this.trackTimer(130, () => pSprite?.active && pSprite.clearTint());
      }
    } else if (e.kind === 'loot') {
      play('cave_loot');
      playCatchBurstVfx(s, e.x, e.y - 8, { tint: color, scale: 0.78, depth: 1320, onSpawn: trackSpawn });
    } else if (e.kind === 'mine') {
      play('cave_mine');
      playHitSparkVfx(s, e.x, e.y - 16, { tint: color, scale: 0.65, depth: 1420, onSpawn: trackSpawn });
    } else if (e.kind === 'defeat') {
      play('cave_defeat');
      playPoofVfx(s, e.x, e.y, { tint: color, scale: 0.98, depth: e.y + 105, onSpawn: trackSpawn });
      if (e.label?.includes('Boss') || e.label?.includes('Chúa Tể')) {
        playFireworkVfx(s, e.x, e.y - 24, { scale: 0.9, depth: 1560, onSpawn: trackSpawn });
      }
    }

    // Impact particle bursts (0 particles & 0 tweens when reduced)
    const count = reduced
      ? 0
      : e.kind === 'defeat'
        ? 14
        : e.kind === 'crit'
          ? 12
          : e.kind === 'loot'
            ? 10
            : 6;
    for (let i = 0; i < count; i++) {
      const ang = (i * Math.PI * 2) / count;
      const particle = this.trackTransient(
        s.add.rectangle(e.x, e.y - 16, (i % 3) + 2, (i % 3) + 2, color, 0.92).setDepth(1300),
      );
      s.tweens.add({
        targets: particle,
        x: e.x + Math.cos(ang) * (20 + i * 2.5),
        y: e.y - 20 + Math.sin(ang) * 26,
        alpha: 0,
        scale: 0.2,
        angle: 90,
        duration: 260 + i * 22,
        ease: 'Quad.Out',
        onComplete: () => particle.active && particle.destroy(),
      });
    }

    // Bouncing loot gem magnetizing into player (skip tween when reduced!)
    if (e.kind === 'loot' && e.amount && !reduced) {
      const gem = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x, e.y - 18)
          .setDepth(1305),
      );
      gem.fillStyle(color).fillPoints(
        [
          { x: 0, y: -10 },
          { x: 7, y: 0 },
          { x: 0, y: 7 },
          { x: -7, y: 0 },
        ],
        true,
      );
      gem.lineStyle(1, 0xe8fff1).lineBetween(0, -8, 0, 5);
      s.tweens.add({
        targets: gem,
        y: e.y - 52,
        duration: 210,
        ease: 'Back.Out',
        onComplete: () => {
          if (!this.isSceneActive() || !gem.active) return;
          const p = this.player();
          s.tweens.add({
            targets: gem,
            x: p?.x ?? e.x,
            y: p ? p.y - 22 : e.y - 54,
            scale: 0.2,
            alpha: 0,
            delay: 180,
            duration: 340,
            ease: 'Cubic.In',
            onComplete: () => gem.active && gem.destroy(),
          });
        },
      });
    }

    // Floating numbers & Crit callouts!
    if (e.amount || e.label) {
      if (e.kind === 'crit') {
        const val = `⚡ −${e.amount ?? 0} CHÍ MẠNG!`;
        this.spawnFloatingText(e.x, e.y - 54, val, '#fbbf24', {
          fontSize: mate ? '14px' : '22px',
          rise: 48,
          duration: 880,
          popScale: 1.45,
          depth: 1620,
        });
      } else {
        const val =
          e.kind === 'loot'
            ? (e.amount ? `+${e.amount} ` : '') + (e.label ?? '')
            : e.amount
              ? `−${e.amount}`
              : (e.label ?? '');
        const hexStr = '#' + color.toString(16).padStart(6, '0');
        this.spawnFloatingText(e.x, e.y - 46, val, hexStr, {
          fontSize: mate ? '13px' : e.kind === 'loot' ? '14px' : '19px',
          rise: e.kind === 'loot' ? 32 : 40,
          duration: 780,
          popScale: e.kind === 'hit' ? 1.15 : 1,
        });
      }
    }
  }

  destroy() {
    this.reset();
    this.hall.destroy();
    this.boundPlayerContainer = null;
    this.hazardsGfx.destroy();
    this.warnings.destroy();
    this.telegraphs.destroy();
    this.telegraphOverlay.destroy();
    this.projectileGfx.destroy();
    this.telegraphTop.destroy();
    this.offscreenWarnings.destroy();
    this.motes.destroy();
  }
}
