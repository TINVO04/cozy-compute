import type Phaser from 'phaser';
import {
  CAVE_GATE,
  CAVE_STAIRS,
  caveAttackGeometry,
  caveFloorLayout,
  type CaveChest,
  type CaveEffect,
  type CaveEnemy,
  type CaveHazard,
  type CaveSnapshot,
} from '@cozy/game-data';
import {
  enemyBiomeTint,
  enemyHpOffsetY,
  enemyScaleFor,
  enemyShadowSize,
  ensureCaveEnemyBadges,
  ensureCaveEnemyKind,
} from '../art/cave-enemies';
import { paintCaveChest, paintCaveOre, paintCaveShrine } from '../art/cave-world';
import { useUi } from '../lib/store';
import { play } from '../lib/sound';
import {
  playCatchBurstVfx,
  playConfettiVfx,
  playFireworkVfx,
  playHealingBloomVfx,
  playHitSparkVfx,
  playPoofVfx,
  playSwordSlashVfx,
  spawnPixelFx,
} from './vfx';

type Actor = {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  hp: Phaser.GameObjects.Graphics;
  badge: Phaser.GameObjects.Image | null;
  nameplate: Phaser.GameObjects.Text | null;
  x: number;
  y: number;
  hit: number;
  dead: boolean;
  phase: number;
  lastHp: number;
  hpDrawKey: string;
  isBoss: boolean;
  isElite: boolean;
};

function setDepthSafe(obj: { depth: number; setDepth: (d: number) => unknown }, depth: number) {
  if (obj.depth !== depth) obj.setDepth(depth);
}

export class CavePresentation {
  private actors = new Map<string, Actor>();
  private ores = new Map<string, Phaser.GameObjects.Image>();
  private seenOreIds = new Set<string>();
  private seenEnemyIds = new Set<string>();
  private transientObjects = new Set<Phaser.GameObjects.GameObject>();
  private chestSprite: Phaser.GameObjects.Image | null = null;
  private chestTag: Phaser.GameObjects.Text | null = null;
  private chestTexKey = '';
  private shrineSprite: Phaser.GameObjects.Image | null = null;
  private shrineTag: Phaser.GameObjects.Text | null = null;
  private shrineTexKey = '';
  private hazardsGfx: Phaser.GameObjects.Graphics;
  private warnings: Phaser.GameObjects.Graphics;
  private telegraphs: Phaser.GameObjects.Graphics;
  private telegraphOverlay: Phaser.GameObjects.Graphics;
  private telegraphTop: Phaser.GameObjects.Graphics;
  private offscreenWarnings: Phaser.GameObjects.Graphics;
  private motes: Phaser.GameObjects.Graphics;
  private lastCombatNow = 0;
  private clockOffsetMs = 0;
  private mockFixedClock: number | null = null;
  private windupSfxPlayed = new Map<string, number>();
  private lastTelegraphSfxAt = 0;
  private floor = -1;
  private swing = 0;

  constructor(
    private scene: Phaser.Scene,
    private player: () => { x: number; y: number; sprite?: Phaser.GameObjects.Sprite } | null,
  ) {
    // Only bake lightweight Boss/Elite badges upfront; enemy spritesheets bake lazily per archetype on first encounter!
    ensureCaveEnemyBadges(scene);
    this.hazardsGfx = scene.add.graphics().setDepth(-12);
    this.warnings = scene.add.graphics().setDepth(-2);
    // Dedicated ground telegraph layer cleanly above floor/hazards/ambient halos, below upright actors.
    this.telegraphs = scene.add.graphics().setDepth(4);
    // High-visibility telegraph overlay ABOVE pillars, mushrooms, shadows & giant bosses (below '!' at 960).
    this.telegraphOverlay = scene.add.graphics().setDepth(850);
    // Overhead warning markers ("!" triangle + lock-on indicators) always legible above actors & obstacles.
    this.telegraphTop = scene.add.graphics().setDepth(960);
    // Screen-space off-screen edge warning chevrons whenever a winding-up hazard is outside the camera view.
    this.offscreenWarnings = scene.add.graphics().setDepth(970).setScrollFactor(0);
    this.motes = scene.add.graphics().setDepth(950);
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

  private clearTransients() {
    for (const obj of Array.from(this.transientObjects)) {
      this.scene.tweens?.killTweensOf?.(obj);
      if (obj.active) obj.destroy();
    }
    this.transientObjects.clear();
  }

  reset() {
    this.clearTransients();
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
    this.telegraphs.clear();
    this.telegraphOverlay.clear();
    this.telegraphTop.clear();
    this.offscreenWarnings.clear();
    this.windupSfxPlayed.clear();
  }

  update(state: CaveSnapshot, time: number, delta: number) {
    if (this.floor !== state.floor) {
      this.reset();
      this.floor = state.floor;
    }

    const reduced = useUi.getState().reducedMotion;
    const layout = state.layout ?? caveFloorLayout(state.floor);
    const biome = state.biome ?? layout.biome;
    const now = this.resolveClockNow(state);

    this.hazardsGfx.clear();
    this.warnings.clear();
    this.telegraphs.clear();
    this.telegraphOverlay.clear();
    this.telegraphTop.clear();
    this.offscreenWarnings.clear();
    this.motes.clear();

    // 1. Animated Hazards (Healing Springs, Lava Pools, Poison Spores, Frost Patches, Void Rifts)
    const hazards = state.hazards ?? layout.hazards;
    this.drawHazards(hazards, time, reduced);

    // 2. Campfire flames, Ancient Gate seal, Wall Torches & Biome-specific ambient particles
    this.drawTorchesAndAtmosphere(state, layout, biome.palette.accentHex, biome.particleKind, time, reduced);

    // 3. Floor Treasure Chest (Y-sorted)
    this.syncChest(state.chest ?? null, time, reduced);

    // 4. Floor Blessing Shrine (Y-sorted)
    const shrineActive = Boolean(state.shrineChoices && state.shrineChoices.length > 0);
    this.syncShrine(
      layout.shrinePos,
      biome.palette.accent,
      biome.palette.accentHex,
      shrineActive,
      time,
      reduced,
    );

    // 5. 5-Tier Ore Nodes (Y-sorted)
    this.syncOres(state, time, reduced);

    // 6. All 9 Enemy Species, Elite/Boss Badges & Auras, Status FX, and Ground Attack Telegraphs
    this.syncEnemies(state, biome.id, now, time, delta, reduced);

    // 7. Cleared Floor Active Descent Portal Vortex at CAVE_STAIRS
    if (state.floor > 0 && state.cleared) {
      this.drawActivePortalVortex(CAVE_STAIRS.x, CAVE_STAIRS.y + 6, biome.palette.accentHex, time, reduced);
    }
  }

  private drawHazards(hazards: readonly CaveHazard[], time: number, reduced: boolean) {
    const t = reduced ? 0 : time * 0.0025;
    for (let idx = 0; idx < hazards.length; idx++) {
      const h = hazards[idx]!;
      const r = h.radius;
      const ry = r * 0.6;
      const pulse = reduced ? 0.5 : 0.5 + Math.sin(t * 2 + idx * 1.7) * 0.5;

      if (h.kind === 'healing_spring') {
        // Shimmering turquoise healing ripples & floating green-aqua '+' sparkles
        const ringProg = reduced ? 0.65 : (time * 0.0005 + idx * 0.37) % 1;
        this.hazardsGfx.lineStyle(2, 0x5eead4, 0.35 + pulse * 0.3).strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        this.hazardsGfx
          .lineStyle(1.5, 0xa7f3d0, (1 - ringProg) * 0.75)
          .strokeEllipse(h.x, h.y, r * (0.4 + ringProg * 1.4), ry * (0.4 + ringProg * 1.4));
        for (let i = 0; i < 4; i++) {
          const ang = i * (Math.PI / 2) + t * 0.6;
          const sx = h.x + Math.cos(ang) * (r * 0.55);
          const sy = h.y + Math.sin(ang) * (ry * 0.5) - (reduced ? 4 : (time * 0.02 + i * 11) % 18);
          this.motes.fillStyle(0x6ee7b7, 0.75).fillRect(sx - 2, sy, 5, 1);
          this.motes.fillStyle(0x6ee7b7, 0.75).fillRect(sx, sy - 2, 1, 5);
        }
      } else if (h.kind === 'lava_pool') {
        this.hazardsGfx
          .lineStyle(2, 0xf97316, 0.4 + pulse * 0.35)
          .strokeEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx.fillStyle(0xef4444, 0.1 + pulse * 0.1).fillEllipse(h.x, h.y, r * 1.7, ry * 1.7);
        for (let i = 0; i < 3; i++) {
          const bx = h.x + Math.cos(idx * 3 + i * 2.1) * (r * 0.45);
          const by = h.y + Math.sin(idx * 2 + i * 2.4) * (ry * 0.4);
          const br = 2 + (reduced ? 2 : Math.abs(Math.sin(t * 2.2 + i * 1.8)) * 4.5);
          this.hazardsGfx.lineStyle(1.5, 0xfef08a, 0.75).strokeCircle(bx, by, br);
        }
      } else if (h.kind === 'poison_spore') {
        this.hazardsGfx.fillStyle(0x84cc16, 0.09 + pulse * 0.07).fillEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx
          .lineStyle(1.5, 0xa3e635, 0.4 + pulse * 0.3)
          .strokeEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        for (let i = 0; i < 5; i++) {
          const ang = (i * Math.PI * 2) / 5 + t * 0.5;
          const sx = h.x + Math.cos(ang) * (r * 0.58);
          const sy = h.y + Math.sin(ang) * (ry * 0.54) - (reduced ? 3 : (time * 0.015 + i * 8) % 14);
          this.motes.fillStyle(0xbef264, 0.55).fillCircle(sx, sy, 2.2);
        }
      } else if (h.kind === 'frost_patch') {
        this.hazardsGfx.fillStyle(0x38bdf8, 0.12 + pulse * 0.06).fillEllipse(h.x, h.y, r * 1.95, ry * 1.95);
        this.hazardsGfx
          .lineStyle(1.5, 0xbae6fd, 0.55 + pulse * 0.25)
          .strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        // Geometric crystal snowflake spokes
        this.hazardsGfx.lineStyle(1, 0xe0f2fe, 0.5);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + (reduced ? 0 : t * 0.12);
          this.hazardsGfx.lineBetween(h.x, h.y, h.x + Math.cos(a) * r * 0.65, h.y + Math.sin(a) * ry * 0.65);
        }
      } else if (h.kind === 'void_rift') {
        this.hazardsGfx.fillStyle(0x581c87, 0.18 + pulse * 0.12).fillEllipse(h.x, h.y, r * 1.85, ry * 1.85);
        this.hazardsGfx
          .lineStyle(2, 0xe879f9, 0.55 + pulse * 0.35)
          .strokeEllipse(h.x, h.y, r * 1.9, ry * 1.9);
        const rot = reduced ? 0 : t * 1.2;
        this.hazardsGfx.lineStyle(2, 0x38bdf8, 0.7);
        this.hazardsGfx.beginPath();
        this.hazardsGfx.arc(h.x, h.y, r * 0.45, rot, rot + Math.PI * 1.15);
        this.hazardsGfx.strokePath();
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
  ) {
    const flicker = reduced ? 0.5 : 0.5 + Math.sin(time / 170) * 0.22 + Math.sin(time / 79) * 0.14;

    // Warm/biome lantern halos & animated flame tips
    for (const torch of layout.torches) {
      const r = torch.radius * 0.65;
      this.warnings
        .fillStyle(torch.color, 0.04 + flicker * 0.03)
        .fillEllipse(torch.x, torch.y, r * 1.4, r * 0.9);
      this.motes.fillStyle(0xfff4cc, 0.38 + flicker * 0.34).fillRect(torch.x - 1, torch.y - 4, 2, 5);
    }

    // Floor 0 Special Landmarks: Cozy Flickering Campfire Flames, Forge Chimney Sparks & Smoke, Furnace Spill, and Ancient Gate Portal!
    if (layout.isCamp) {
      const fx = 612;
      const fy = 569;
      const sway = reduced ? 0 : Math.sin(time / 95) * 2.5;
      const hBoost = reduced ? 0 : Math.sin(time / 68) * 3;
      this.warnings.fillStyle(0xff8c2b, 0.08 + flicker * 0.05).fillEllipse(fx, fy + 4, 150, 88);
      // Warm breathing blacksmith furnace spill halo outside Forge arch (603, 294)
      this.warnings.fillStyle(0xff8f2b, 0.09 + flicker * 0.06).fillEllipse(603, 304, 134, 62);
      this.warnings.fillStyle(0xffd466, 0.06 + flicker * 0.05).fillEllipse(603, 292, 72, 30);

      // Rising warm smoke puffs & chimney ember sparks from Forge stone chimney (604, 82)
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

      // Layered flame tongues
      this.motes
        .fillStyle(0xea580c, 0.9)
        .fillTriangle(fx - 10, fy + 2, fx + 10, fy + 2, fx + sway, fy - 18 - hBoost);
      this.motes
        .fillStyle(0xfacc15, 0.95)
        .fillTriangle(fx - 6, fy + 1, fx + 6, fy + 1, fx + sway * 0.7, fy - 13 - hBoost * 0.7);
      this.motes.fillStyle(0xffffff, 0.9).fillCircle(fx, fy - 3, 3);
      // Rising cozy campfire sparks
      for (let i = 0; i < 6; i++) {
        const p = reduced ? i / 6 : (time * 0.00055 + i * 0.17) % 1;
        const sx = fx + Math.sin(i * 2.3 + p * 5) * 14;
        const sy = fy - 10 - p * 44;
        this.motes.fillStyle(i % 2 === 0 ? 0xfef08a : 0xfb923c, (1 - p) * 0.85).fillRect(sx, sy, 2, 2);
      }

      // Ancient Gate swirling mystical rune portal centered inside the cave archway (y = 275)
      this.drawActivePortalVortex(CAVE_GATE.x, 275, 0x5eead4, time, reduced);
    }

    // Pulsing 4-point crystal diamond glints on all crystal_cluster & ice_shard props (0 tweens!)
    const drawCrystalGlint = (gx: number, gy: number, color: number, phaseSeed: number) => {
      const wave = reduced
        ? 0.65
        : 0.35 + Math.pow(Math.max(0, Math.sin(time * 0.0038 + phaseSeed)), 2) * 0.65;
      const arm = 2 + Math.round(wave * 3.2);
      this.warnings.fillStyle(color, 0.05 + wave * 0.07).fillEllipse(gx, gy + 12, 42, 20);
      this.motes.fillStyle(color, 0.4 + wave * 0.55).fillRect(gx - arm, gy, arm * 2 + 1, 1);
      this.motes.fillStyle(color, 0.4 + wave * 0.55).fillRect(gx, gy - arm, 1, arm * 2 + 1);
      this.motes.fillStyle(0xffffff, 0.55 + wave * 0.45).fillRect(gx - 1, gy - 1, 3, 3);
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
      // Extra glints on the Gate flanking crystals & ore-clearing mineral veins
      drawCrystalGlint(1192, 314, 0x5eead4, 1.1);
      drawCrystalGlint(1168, 376, 0x2dd4bf, 2.4);
      drawCrystalGlint(932, 330, 0x38bdf8, 3.7);
      drawCrystalGlint(992, 456, 0x5eead4, 4.9);
      drawCrystalGlint(952, 510, 0xfbbf24, 5.8);
      drawCrystalGlint(802, 510, 0x5eead4, 6.6);
    } else {
      // Stronger biome floor ambient light pools on dungeon floors (Floors 1..18)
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

    // Biome-tailored floating particles (36 motes across 1280×800 with subtle luminous halos)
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

    for (let i = 0; i < 36; i++) {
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

  private drawActivePortalVortex(x: number, y: number, color: number, time: number, reduced: boolean) {
    const pulse = reduced ? 0.6 : 0.55 + Math.sin(time * 0.005) * 0.35;
    this.warnings.lineStyle(2.5, color, 0.65 + pulse * 0.3).strokeEllipse(x, y, 108, 46);
    this.warnings.fillStyle(color, 0.08 + pulse * 0.09).fillEllipse(x, y, 92, 38);
    if (!reduced) {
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

  private syncChest(chest: CaveChest | null, time: number, reduced: boolean) {
    if (!chest) {
      this.chestSprite?.destroy();
      this.chestSprite = null;
      this.chestTag?.destroy();
      this.chestTag = null;
      this.chestTexKey = '';
      return;
    }

    const key = `cave:chest:${chest.tier}:${chest.unlocked ? 1 : 0}:${chest.opened ? 1 : 0}`;
    if (!this.scene.textures.exists(key)) {
      this.scene.textures.addCanvas(key, paintCaveChest(chest.tier, chest.unlocked, chest.opened));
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
    active: boolean,
    time: number,
    reduced: boolean,
  ) {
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
      const pulse = reduced ? 0.65 : 0.55 + Math.sin(time * 0.006) * 0.35;
      this.warnings
        .lineStyle(2, accentHex, 0.6 + pulse * 0.35)
        .strokeEllipse(shrinePos.x, shrinePos.y + 4, 80, 34);
      this.warnings
        .fillStyle(accentHex, 0.1 + pulse * 0.08)
        .fillEllipse(shrinePos.x, shrinePos.y + 4, 68, 28);
      if (!this.shrineTag) {
        this.shrineTag = this.scene.add
          .text(shrinePos.x, shrinePos.y - 78, '✦ Cổ Ngữ Chúc Phúc [E]', {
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

  private syncOres(state: CaveSnapshot, time: number, reduced: boolean) {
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

      // Subtle crystalline twinkle on high-tier ore nodes
      if (ore.resource === 'crystal' || ore.resource === 'obsidian' || ore.resource === 'void_shard') {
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

  private syncEnemies(
    state: CaveSnapshot,
    biomeId: CaveSnapshot['biome']['id'],
    now: number,
    time: number,
    delta: number,
    reduced: boolean,
  ) {
    this.seenEnemyIds.clear();

    for (const enemy of state.enemies) {
      this.seenEnemyIds.add(enemy.id);
      let a = this.actors.get(enemy.id);

      if (enemy.hp <= 0) {
        if (a && !a.dead) {
          a.dead = true;
          a.shadow.setVisible(false);
          a.hp.clear();
          a.badge?.setVisible(false);
          a.nameplate?.setVisible(false);
          if (reduced) {
            a.sprite.setVisible(false);
          } else {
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

      if (!a) {
        const shadowSz = enemyShadowSize(enemy);
        const texKey = ensureCaveEnemyKind(this.scene, enemy.kind);
        const badgeKey = enemy.isBoss
          ? 'cave:badge:boss_crown'
          : enemy.isElite
            ? 'cave:badge:elite_star'
            : null;
        const badge = badgeKey ? this.scene.add.image(enemy.x, enemy.y, badgeKey).setOrigin(0.5, 1) : null;
        const nameplate =
          enemy.isBoss || enemy.isElite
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

        a = {
          sprite: this.scene.add.image(enemy.x, enemy.y, texKey, 0).setOrigin(0.5, 0.89),
          shadow: this.scene.add.ellipse(enemy.x, enemy.y, shadowSz.w, shadowSz.h, 0x070e18, 0.44),
          hp: this.scene.add.graphics(),
          badge,
          nameplate,
          x: enemy.x,
          y: enemy.y,
          hit: 0,
          dead: false,
          phase: this.actors.size * 97,
          lastHp: enemy.hp,
          hpDrawKey: '',
          isBoss: Boolean(enemy.isBoss),
          isElite: Boolean(enemy.isElite),
        };
        this.actors.set(enemy.id, a);
      }

      // Detect HP drop directly from snapshot so white hit flash works reliably
      if (enemy.hp < a.lastHp) {
        a.hit = this.scene.time.now + 130;
      }
      a.lastHp = enemy.hp;

      const dx = enemy.x - a.x;
      const dy = enemy.y - a.y;
      const blend = 1 - Math.exp(-Math.max(1, delta) / 65);
      a.x += dx * blend;
      a.y += dy * blend;

      const moving = Math.hypot(dx, dy) > 0.8;
      const animPeriod = enemy.kind === 'bat' || enemy.kind === 'hound' ? 68 : moving ? 92 : 155;
      const frame = reduced ? 0 : Math.floor((time + a.phase) / animPeriod) % 8;
      const isHit = this.scene.time.now < a.hit;
      const wind = enemy.windup > 0 && enemy.windup >= now - 150;
      const recoil = isHit && !reduced ? Math.sin(((a.hit - this.scene.time.now) / 130) * Math.PI) * 5 : 0;

      // Status effects
      const isSlowed = Boolean(enemy.statusSlowUntil && enemy.statusSlowUntil > now);
      const isBurning = Boolean(enemy.statusBurnUntil && enemy.statusBurnUntil > now);
      const isBleeding = Boolean(enemy.statusBleedUntil && enemy.statusBleedUntil > now);

      a.sprite
        .setVisible(true)
        .setFrame(wind ? 3 : frame)
        .setPosition(Math.round(a.x + recoil), Math.round(a.y));
      setDepthSafe(a.sprite, Math.round(a.y));

      if (Math.abs(dx) > 0.8) a.sprite.setFlipX(dx < 0);

      // Tint priority: Hit-Flash -> Enraged Boss -> Windup -> Status -> Biome Variant
      const biomeTint = enemyBiomeTint(enemy, biomeId);
      if (isHit) {
        a.sprite.setTintFill(0xffffff);
      } else if (enemy.enraged) {
        a.sprite.setTint(reduced || Math.sin(time / 85) > 0 ? 0xf87171 : 0xe879f9);
      } else if (wind) {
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
      const squashX = wind && !reduced ? 1.08 : 1;
      const squashY = wind && !reduced ? 0.9 : 1;
      a.sprite.setScale(scale * squashX, scale * squashY);
      a.shadow.setVisible(true).setPosition(a.x, a.y + 2);
      setDepthSafe(a.shadow, Math.round(a.y) - 1);

      // Elite & Boss Ground Aura Rings!
      if (enemy.isBoss) {
        const auraR = enemy.kind === 'colossus' ? 68 : 54;
        const pulse = reduced ? 0.65 : 0.55 + Math.sin(time * 0.007) * 0.35;
        const bossCol = enemy.enraged || (enemy.phase ?? 1) >= 2 ? 0xef4444 : 0xc084fc;
        this.warnings
          .lineStyle(2.5, bossCol, 0.55 + pulse * 0.35)
          .strokeEllipse(a.x, a.y + 2, auraR * 2, auraR * 0.9);
        this.warnings
          .lineStyle(1.2, 0xfde047, 0.4 + pulse * 0.3)
          .strokeEllipse(a.x, a.y + 2, auraR * 1.5, auraR * 0.68);
      } else if (enemy.isElite) {
        const pulse = reduced ? 0.6 : 0.5 + Math.sin(time * 0.006) * 0.3;
        this.warnings.lineStyle(1.8, 0xf59e0b, 0.5 + pulse * 0.3).strokeEllipse(a.x, a.y + 2, 74, 34);
      }

      // Status effect visual indicators around enemy
      if (isSlowed) {
        this.warnings.lineStyle(1.5, 0x38bdf8, 0.75).strokeEllipse(a.x, a.y + 2, 54, 24);
      }
      if (isBurning) {
        const by = a.y - 26 - (reduced ? 0 : (time * 0.04) % 18);
        this.motes.fillStyle(0xf97316, 0.85).fillCircle(a.x - 10, by, 3);
        this.motes.fillStyle(0xfef08a, 0.9).fillCircle(a.x + 8, by + 5, 2);
      }
      if (isBleeding) {
        this.motes.fillStyle(0xe11d48, 0.9).fillRect(a.x + 12, a.y - 18, 3, 5);
      }

      // HP Bar, Crown/Elite Badge & Nameplate
      const hpOffsetY = enemyHpOffsetY(enemy);
      this.drawEnemyOverhead(a, enemy, hpOffsetY, time, reduced);

      // Ground Attack Telegraph Warning!
      if (wind) {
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

  private drawEnemyOverhead(a: Actor, enemy: CaveEnemy, hpOffsetY: number, time: number, reduced: boolean) {
    const barY = Math.round(a.y - hpOffsetY);
    const depthBase = Math.round(a.y);
    a.hp.setPosition(a.x, barY);
    setDepthSafe(a.hp, depthBase + 15);

    const showBar = enemy.hp < enemy.maxHp || enemy.windup > 0 || enemy.isBoss || enemy.isElite;
    const drawKey = showBar
      ? `${enemy.hp}|${enemy.maxHp}|${enemy.enraged ? 1 : 0}|${enemy.maxPhases ?? 1}`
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

        // Phase notch ticks aligned 1:1 with server advanceBossPhase thresholds (35% / 65% or 50%)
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
      const prefix = enemy.isBoss ? '👑 ' : '★ ';
      const text = `${prefix}${enemy.name ?? 'Tinh Anh'}${phaseTag}`;
      if (a.nameplate.text !== text) a.nameplate.setText(text);
      a.nameplate.setVisible(true).setPosition(Math.round(a.x), barY - 6);
      setDepthSafe(a.nameplate, depthBase + 18);
    }
    if (a.badge) {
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

    const sw = Math.max(1, cam.width);
    const sh = Math.max(1, cam.height);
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
    const og = this.offscreenWarnings;
    // Outer crimson pill + directional pointer arrow toward off-screen danger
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
    // Bold "!" inside badge
    og.fillStyle(0x090d16, 1).fillRect(sx - 1.5, sy - 6, 3, 7);
    og.fillStyle(0x090d16, 1).fillRect(sx - 1.5, sy + 3, 3, 2.5);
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

    // Subtle throttled warning SFX when elite, boss, laser, or meteor windups start!
    if (
      (enemy.isBoss || enemy.isElite || geom.kind === 'laser' || geom.kind === 'meteor') &&
      this.windupSfxPlayed.get(enemy.id) !== enemy.windup
    ) {
      this.windupSfxPlayed.set(enemy.id, enemy.windup);
      if (time - this.lastTelegraphSfxAt >= 480) {
        this.lastTelegraphSfxAt = time;
        play('cave_telegraph');
      }
    }

    // Anchor telegraphs at authoritative server (enemy.x, enemy.y) so danger zones match exact damage checks!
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
      // Ground fill (depth 4)
      g.fillStyle(0x090d16, 0.36).fillCircle(ox, oy, maxR);
      g.fillStyle(0xff3b3b, 0.16 + progress * 0.28).fillCircle(ox, oy, maxR * progress);
      // Upper high-visibility warning overlay (depth 850) — never obscured by obstacles or huge bosses!
      ov.lineStyle(3.2, crimson, 0.86 + progress * 0.14).strokeCircle(ox, oy, maxR);
      ov.lineStyle(1.6, amber, 0.7 * pulse).strokeCircle(ox, oy, maxR - 3);
      ov.lineStyle(2.4, amber, 0.78 + progress * 0.22).strokeCircle(ox, oy, maxR * progress);
      // 4 perimeter warning crosshairs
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
    } else if (geom.kind === 'poison_spray') {
      const coneLen = geom.radius;
      const startA = aimAngle - geom.halfAngle;
      const endA = aimAngle + geom.halfAngle;
      // Ground fill (depth 4): dark contrast backing + toxic-amber fill
      g.fillStyle(0x090d16, 0.38);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, coneLen, startA, endA);
      g.closePath();
      g.fillPath();
      g.fillStyle(0xf97316, 0.16 + progress * 0.26);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, coneLen * progress, startA, endA);
      g.closePath();
      g.fillPath();
      // Upper overlay (depth 850): high-contrast crimson-amber warning rim pops even on green Fungus floors!
      ov.lineStyle(3.2, crimson, 0.94);
      ov.beginPath();
      ov.moveTo(ox, oy);
      ov.arc(ox, oy, coneLen, startA, endA);
      ov.closePath();
      ov.strokePath();
      ov.lineStyle(2.2, amber, 0.9);
      ov.beginPath();
      ov.arc(ox, oy, coneLen * progress, startA, endA);
      ov.strokePath();
      // Directional chevron arrows fanning forward inside poison cone
      for (const offset of [-geom.halfAngle * 0.45, 0, geom.halfAngle * 0.45]) {
        const ca = aimAngle + offset;
        const dist = coneLen * Math.max(0.45, Math.min(0.84, progress));
        this.drawArrowhead(ov, ox + Math.cos(ca) * dist, oy + Math.sin(ca) * dist, ca, 7, amber, 0.92);
      }
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'cone_slam') {
      const hitRadius = geom.radius;
      const startA = aimAngle - geom.halfAngle;
      const endA = aimAngle + geom.halfAngle;
      // Ground fill (depth 4)
      g.fillStyle(0x090d16, 0.38);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, hitRadius, startA, endA);
      g.closePath();
      g.fillPath();
      g.fillStyle(enemy.enraged ? 0xf97316 : 0xff3b3b, 0.16 + progress * 0.3);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, hitRadius * progress, startA, endA);
      g.closePath();
      g.fillPath();
      // Upper overlay (depth 850): sweeping sector boundary + charge arc + forward chevrons
      ov.lineStyle(3.4, crimson, 0.95);
      ov.beginPath();
      ov.moveTo(ox, oy);
      ov.arc(ox, oy, hitRadius, startA, endA);
      ov.closePath();
      ov.strokePath();
      ov.lineStyle(2.4, amber, 0.92);
      ov.beginPath();
      ov.arc(ox, oy, hitRadius * progress, startA, endA);
      ov.strokePath();
      for (const offset of [-geom.halfAngle * 0.55, 0, geom.halfAngle * 0.55]) {
        const ca = aimAngle + offset;
        const dist = hitRadius * Math.max(0.46, Math.min(0.84, progress));
        this.drawArrowhead(ov, ox + Math.cos(ca) * dist, oy + Math.sin(ca) * dist, ca, 8, amber, 0.95);
      }
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else if (geom.kind === 'meteor') {
      const tx = enemy.targetX ?? fallbackX;
      const ty = enemy.targetY ?? fallbackY;
      const r = geom.radius;
      // Ground fill (depth 4)
      g.fillStyle(0x090d16, 0.44).fillCircle(tx, ty, r);
      g.fillStyle(0xff3b3b, 0.16 + progress * 0.32).fillCircle(tx, ty, r * progress);
      // Upper overlay (depth 850): bullseye target ring + shrinking lock-on circle + crosshairs
      ov.lineStyle(3.4, crimson, 0.96).strokeCircle(tx, ty, r);
      ov.lineStyle(1.6, amber, 0.72 * pulse).strokeCircle(tx, ty, r - 4);
      ov.lineStyle(2.6, amber, 0.94).strokeCircle(tx, ty, Math.max(8, r * (1 - progress * 0.78)));
      ov.lineStyle(2.2, amber, 0.9);
      ov.lineBetween(tx - 26, ty, tx + 26, ty);
      ov.lineBetween(tx, ty - 26, tx, ty + 26);
      // Trajectory sightline from caster to impact zone
      top.lineStyle(2, 0xfbbf24, 0.5 + progress * 0.42);
      const steps = 8;
      for (let i = 0; i < steps; i += 2) {
        const f0 = i / steps;
        const f1 = Math.min(1, (i + 1) / steps);
        top.lineBetween(ox + (tx - ox) * f0, oy + (ty - oy) * f0, ox + (tx - ox) * f1, oy + (ty - oy) * f1);
      }
      // Falling meteor preview starting during the final 140ms of windup!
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
    } else if (geom.kind === 'laser') {
      const endX = enemy.targetX ?? ox + Math.cos(aimAngle) * geom.length;
      const endY = enemy.targetY ?? oy + Math.sin(aimAngle) * geom.length;
      const dx = endX - ox;
      const dy = endY - oy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const hw = geom.halfWidth; // Exact server half-width (26px -> 52px full danger lane!)
      const curHw = Math.max(4, hw * progress);

      // 1) Ground dark contrast corridor + expanding crimson fill matching exact server hitbox
      g.fillStyle(0x090d16, 0.42).fillPoints(
        [
          { x: ox + nx * hw, y: oy + ny * hw },
          { x: endX + nx * hw, y: endY + ny * hw },
          { x: endX - nx * hw, y: endY - ny * hw },
          { x: ox - nx * hw, y: oy - ny * hw },
        ],
        true,
      );
      g.fillStyle(urgentFlash ? 0xf97316 : 0xff3b3b, 0.18 + progress * 0.3).fillPoints(
        [
          { x: ox + nx * curHw, y: oy + ny * curHw },
          { x: endX + nx * curHw, y: endY + ny * curHw },
          { x: endX - nx * curHw, y: endY - ny * curHw },
          { x: ox - nx * curHw, y: oy - ny * curHw },
        ],
        true,
      );
      // 2) Upper overlay (depth 850): crisp glowing crimson/amber danger rail borders + end caps + directional arrowheads!
      ov.lineStyle(3.2, crimson, 0.96);
      ov.lineBetween(ox + nx * hw, oy + ny * hw, endX + nx * hw, endY + ny * hw);
      ov.lineBetween(ox - nx * hw, oy - ny * hw, endX - nx * hw, endY - ny * hw);
      ov.lineBetween(endX + nx * hw, endY + ny * hw, endX - nx * hw, endY - ny * hw);
      ov.lineBetween(ox + nx * hw, oy + ny * hw, ox - nx * hw, oy - ny * hw);
      // Inner pulsing amber charge rails
      ov.lineStyle(1.6, amber, 0.72 * pulse);
      ov.lineBetween(ox + nx * curHw, oy + ny * curHw, endX + nx * curHw, endY + ny * curHw);
      ov.lineBetween(ox - nx * curHw, oy - ny * curHw, endX - nx * curHw, endY - ny * curHw);
      // Pulsing centerline + forward directional arrowheads along beam corridor
      ov.lineStyle(2 + progress * 2.5, urgentFlash ? 0xffffff : 0xfbbf24, 0.8 + progress * 0.2);
      ov.lineBetween(ox, oy, endX, endY);
      const arrowCount = Math.max(2, Math.floor(len / 95));
      const slide = reduced ? 0 : ((time * 0.0018) % 1) / arrowCount;
      for (let i = 0; i < arrowCount; i++) {
        const f = Math.min(0.92, (i + 0.5) / arrowCount + slide);
        this.drawArrowhead(ov, ox + dx * f, oy + dy * f, aimAngle, 8, amber, 0.95);
      }
      // 3) Bright converging charge core at caster
      top.fillStyle(0xff3b3b, 0.55).fillCircle(ox, oy, 8 + progress * 6);
      top.fillStyle(0xfef08a, 0.92).fillCircle(ox, oy, 4 + progress * 4);
      this.drawOffscreenWarningChevron(ox, oy, urgentFlash, Boolean(enemy.isBoss), time, reduced);
    } else {
      // Exact circular melee danger zone matching server hit radius + lunge direction arrow!
      const r = geom.radius;
      g.fillStyle(0x090d16, 0.34).fillCircle(ox, oy, r);
      g.fillStyle(0xff3b3b, 0.14 + progress * 0.28).fillCircle(ox, oy, r * progress);
      ov.lineStyle(3, crimson, 0.88 + progress * 0.12).strokeCircle(ox, oy, r);
      ov.lineStyle(2, amber, 0.82).strokeCircle(ox, oy, r * progress);
      // Lunge direction arrow pointing from caster toward target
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
    // Exclamation mark inside warning triangle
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
    const reduced = useUi.getState().reducedMotion;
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
      s.time.delayedCall(680, () => t.active && t.destroy());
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

  /** Renders combat, movement, loot, chest, shrine, potion, and boss-phase effects with pixelfx & game juice. */
  effect(e: CaveEffect) {
    const s = this.scene;
    const reduced = useUi.getState().reducedMotion;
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
              : e.kind === 'blessing'
                ? 0xe879f9
                : 0xf5dfae);

    if (e.kind === 'dodge') {
      play('cyber_dash');
      playPoofVfx(s, e.x, e.y, { scale: 0.72, tint: 0x7dd3fc, depth: e.y + 85 });
      const tx = e.targetX ?? e.x;
      const ty = e.targetY ?? e.y;
      if (!reduced) {
        // Crisp 4-ghost cyan dash afterimage trail
        for (let i = 0; i < 4; i++) {
          const frac = i / 4;
          const gx = e.x + (tx - e.x) * frac;
          const gy = e.y + (ty - e.y) * frac;
          const ghost = s.add
            .graphics()
            .setPosition(gx, gy - 16)
            .setDepth(gy - 1);
          ghost.fillStyle(0x38bdf8, 0.35 - i * 0.06).fillEllipse(0, 0, 20, 34);
          ghost.fillStyle(0xe0f2fe, 0.45 - i * 0.08).fillCircle(0, -14, 7);
          s.tweens.add({
            targets: ghost,
            alpha: 0,
            scaleX: 0.75,
            duration: 240 - i * 35,
            ease: 'Quad.Out',
            onComplete: () => ghost.destroy(),
          });
        }
        const streak = s.add.graphics().setDepth(e.y + 40);
        streak.lineStyle(3, 0xbae6fd, 0.75).lineBetween(e.x, e.y - 16, tx, ty - 16);
        s.tweens.add({
          targets: streak,
          alpha: 0,
          duration: 210,
          onComplete: () => streak.destroy(),
        });
      }
      this.spawnFloatingText(tx, ty - 48, e.label ?? 'LƯỚT NÉ!', '#7dd3fc', {
        fontSize: '12px',
        rise: 22,
        duration: 500,
      });
      return;
    }

    if (e.kind === 'potion') {
      play('cave_loot');
      playHealingBloomVfx(s, e.x, e.y, { scale: 0.9, depth: e.y + 100 });
      if (!reduced) {
        const ring = s.add
          .graphics()
          .setPosition(e.x, e.y - 10)
          .setDepth(e.y + 90);
        s.tweens.addCounter({
          from: 10,
          to: 54,
          duration: 380,
          ease: 'Quad.Out',
          onUpdate: (tw) => {
            const v = tw.getValue() ?? 10;
            ring.clear();
            ring.lineStyle(3, 0x4ade80, 1 - v / 54).strokeEllipse(0, 6, v * 1.4, v * 0.7);
          },
          onComplete: () => ring.destroy(),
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
      spawnPixelFx(s, 'chest-open', e.x, e.y, { scale: 0.85, depth: e.y + 115 });
      playConfettiVfx(s, e.x, e.y - 12, { scale: 0.75, depth: e.y + 125 });
      if (!reduced) {
        for (let i = 0; i < 12; i++) {
          const ang = (i * Math.PI * 2) / 12;
          const gem = s.add.rectangle(e.x, e.y - 14, 5, 5, i % 2 === 0 ? 0xfacc15 : color).setDepth(1420);
          s.tweens.add({
            targets: gem,
            x: e.x + Math.cos(ang) * (34 + (i % 3) * 14),
            y: e.y - 26 + Math.sin(ang) * 26,
            alpha: 0,
            angle: 180,
            duration: 460 + i * 24,
            ease: 'Cubic.Out',
            onComplete: () => gem.destroy(),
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

    if (e.kind === 'blessing') {
      play('cave_loot');
      spawnPixelFx(s, 'sunburst', e.x, e.y - 20, {
        scale: 0.9,
        tint: color,
        durationMs: 1100,
        depth: e.y + 110,
      });
      playHealingBloomVfx(s, e.x, e.y, { scale: 0.85, tint: color, depth: e.y + 112 });
      if (!reduced) {
        const pillar = s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 108);
        pillar.fillStyle(color, 0.22).fillRect(-26, -150, 52, 155);
        pillar.fillStyle(0xffffff, 0.3).fillRect(-8, -150, 16, 155);
        s.tweens.add({
          targets: pillar,
          alpha: 0,
          scaleX: 1.6,
          duration: 620,
          ease: 'Quad.Out',
          onComplete: () => pillar.destroy(),
        });
      }
      this.spawnFloatingText(e.x, e.y - 64, e.label ? `✦ ${e.label}` : '✦ CHÚC PHÚC CỔ NGỮ!', '#f5d0fe', {
        fontSize: '16px',
        rise: 50,
        duration: 1050,
        popScale: 1.25,
      });
      return;
    }

    if (e.kind === 'boss_phase') {
      play('cave_defeat');
      playFireworkVfx(s, e.x, e.y - 20, { scale: 0.95, tint: color, depth: 1520 });
      if (!reduced) {
        s.cameras.main.shake(220, 0.0075);
        const wave = s.add.graphics().setPosition(e.x, e.y).setDepth(1500);
        s.tweens.addCounter({
          from: 18,
          to: 185,
          duration: 520,
          ease: 'Cubic.Out',
          onUpdate: (tw) => {
            const v = tw.getValue() ?? 18;
            wave.clear();
            wave.lineStyle(5, 0xef4444, 1 - v / 185).strokeCircle(0, 0, v);
            wave.lineStyle(2, 0xe879f9, 1 - v / 185).strokeCircle(0, 0, v * 0.72);
          },
          onComplete: () => wave.destroy(),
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
      playPoofVfx(s, e.x, e.y, { scale: 0.95, tint: color, depth: e.y + 110 });
      return;
    }

    if (e.kind === 'radial_burst') {
      play('cave_swing');
      // Always use crimson-orange hostility palette (never healing-teal!)
      const burstRingCol = 0xff3b3b;
      const burstNeedleCol = 0xf97316;
      if (reduced) {
        const ring = s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 98);
        ring.lineStyle(3.5, burstRingCol, 0.85).strokeCircle(0, 0, 96);
        s.time.delayedCall(260, () => ring.active && ring.destroy());
        return;
      }
      const ring = s.add
        .graphics()
        .setPosition(e.x, e.y)
        .setDepth(e.y + 98);
      s.tweens.addCounter({
        from: 10,
        to: 102,
        duration: 340,
        ease: 'Quad.Out',
        onUpdate: (tw) => {
          const val = tw.getValue() ?? 0;
          ring.clear();
          ring.lineStyle(3.5, burstRingCol, 1 - val / 102).strokeCircle(0, 0, val);
          ring.lineStyle(2, 0xfbbf24, (1 - val / 102) * 0.85).strokeCircle(0, 0, val * 0.78);
        },
        onComplete: () => ring.destroy(),
      });
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const needle = s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 99);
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
          onComplete: () => needle.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'cone_slam') {
      play('cave_hit');
      spawnPixelFx(s, 'heavy-landing', e.x, e.y, { scale: 0.85, tint: color, depth: e.y + 95 });
      const ang = e.angle ?? 0;
      const slamColor = e.color ?? 0x38bdf8;
      const fissure = s.add
        .graphics()
        .setPosition(e.x, e.y)
        .setDepth(e.y - 1);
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
        s.time.delayedCall(340, () => fissure.active && fissure.destroy());
        return;
      }
      s.cameras.main.shake(130, 0.006);
      s.tweens.add({
        targets: fissure,
        alpha: 0,
        delay: 200,
        duration: 400,
        onComplete: () => fissure.destroy(),
      });
      for (let i = 0; i < 12; i++) {
        const ra = ang - Math.PI / 3 + (Math.random() * Math.PI * 2) / 3;
        const dist = 32 + Math.random() * 88;
        const chunk = s.add
          .rectangle(e.x, e.y, 4 + Math.random() * 4, 4 + Math.random() * 4, slamColor)
          .setDepth(e.y + 100);
        s.tweens.add({
          targets: chunk,
          x: e.x + Math.cos(ra) * dist,
          y: e.y + Math.sin(ra) * dist - 16,
          angle: 180,
          scale: 0.2,
          alpha: 0,
          duration: 350 + Math.random() * 150,
          ease: 'Quad.Out',
          onComplete: () => chunk.destroy(),
        });
      }
      return;
    }

    if (e.kind === 'poison_spray') {
      play('cave_swing');
      const ang = e.angle ?? 0;
      if (reduced) {
        const arcG = s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y + 90);
        arcG.fillStyle(0x84cc16, 0.35);
        arcG.beginPath();
        arcG.moveTo(0, 0);
        arcG.arc(0, 0, 120, ang - Math.PI / 4, ang + Math.PI / 4);
        arcG.closePath();
        arcG.fillPath();
        s.time.delayedCall(260, () => arcG.active && arcG.destroy());
        return;
      }
      for (let i = 0; i < 14; i++) {
        const spread = ang - Math.PI / 4 + (Math.random() * Math.PI) / 2;
        const dist = 42 + Math.random() * 98;
        const drop = s.add.ellipse(e.x, e.y, 6, 4, 0x84cc16).setDepth(e.y + 100);
        drop.rotation = spread;
        s.tweens.add({
          targets: drop,
          x: e.x + Math.cos(spread) * dist,
          y: e.y + Math.sin(spread) * dist,
          duration: 220 + Math.random() * 120,
          ease: 'Quad.Out',
          onComplete: () => {
            if (!drop.active) return;
            drop.setFillStyle(0x22c55e, 0.7).setScale(1.5, 0.8);
            s.tweens.add({
              targets: drop,
              alpha: 0,
              scaleX: 2.2,
              scaleY: 1.2,
              duration: 360,
              onComplete: () => drop.destroy(),
            });
          },
        });
      }
      return;
    }

    if (e.kind === 'meteor') {
      play('cave_defeat');
      if (reduced) {
        const crater = s.add
          .graphics()
          .setPosition(e.x, e.y)
          .setDepth(e.y - 1);
        crater.fillStyle(0x3b0764, 0.7).fillEllipse(0, 0, 74, 38);
        crater.lineStyle(2, 0xa855f7, 0.9).strokeEllipse(0, 0, 74, 38);
        s.time.delayedCall(380, () => crater.active && crater.destroy());
        return;
      }
      const meteor = this.trackTransient(
        s.add
          .graphics()
          .setPosition(e.x - 18, e.y - 180)
          .setDepth(1600),
      );
      meteor.fillStyle(0x7c3aed, 0.85).fillCircle(0, 0, 14);
      meteor.fillStyle(0xc084fc, 0.95).fillCircle(-2, -2, 9);
      meteor.fillStyle(0xffffff, 1).fillCircle(-3, -3, 4);

      s.tweens.add({
        targets: meteor,
        x: e.x,
        y: e.y,
        duration: 110,
        ease: 'Quad.In',
        onComplete: () => {
          if (!this.scene.scene.isActive()) return;
          if (meteor.active) meteor.destroy();
          s.cameras.main.shake(150, 0.008);
          playPoofVfx(s, e.x, e.y, { tint: 0xc084fc, scale: 0.95, depth: e.y + 106 });
          const crater = this.trackTransient(
            s.add
              .graphics()
              .setPosition(e.x, e.y)
              .setDepth(e.y - 1),
          );
          crater.fillStyle(0x3b0764, 0.7).fillEllipse(0, 0, 74, 38);
          crater.lineStyle(2, 0xa855f7, 0.9).strokeEllipse(0, 0, 74, 38);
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
              ring.lineStyle(4, 0xd8b4fe, 1 - val / 88).strokeCircle(0, 0, val);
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
      const beam = s.add.graphics().setDepth(1600);
      // Match fired laser width 1:1 with authoritative hitbox (halfWidth = 26 -> 52px outer glow + 28px bright core)
      beam.lineStyle(52, 0xff3b3b, 0.34).lineBetween(e.x, e.y, targetX, targetY);
      beam.lineStyle(28, e.color ?? 0x38bdf8, 0.85).lineBetween(e.x, e.y, targetX, targetY);
      beam.lineStyle(10, 0xffffff, 0.98).lineBetween(e.x, e.y, targetX, targetY);
      if (reduced) {
        s.time.delayedCall(260, () => beam.active && beam.destroy());
        return;
      }
      s.cameras.main.shake(80, 0.003);
      s.tweens.add({
        targets: beam,
        alpha: 0,
        duration: 300,
        ease: 'Sine.In',
        onComplete: () => beam.destroy(),
      });
      return;
    }

    if (e.kind === 'slash') {
      play('cave_swing');
      const angle = e.angle ?? 0;
      playSwordSlashVfx(s, e.x, e.y - 6, {
        flipX: Math.cos(angle) < 0,
        tint: color,
        depth: e.y + 102,
      });
      const reverse = ++this.swing % 2 ? 1 : -1;
      const sword = s.add
        .graphics()
        .setPosition(e.x, e.y - 17)
        .setDepth(e.y + 100);
      sword.rotation = reduced ? angle : angle - reverse * 1.5;
      sword.fillStyle(0x202b38).fillPoints(
        [
          { x: 10, y: -4 },
          { x: 46, y: -3 },
          { x: 56, y: 0 },
          { x: 46, y: 3 },
          { x: 10, y: 4 },
        ],
        true,
      );
      sword.fillStyle(color).fillPoints(
        [
          { x: 15, y: -2 },
          { x: 45, y: -2 },
          { x: 54, y: 0 },
          { x: 15, y: 2 },
        ],
        true,
      );
      sword.lineStyle(1, 0xf8ffff).lineBetween(16, -2, 46, -2);
      sword.fillStyle(0xe4bc75).fillRect(12, -9, 3, 18);
      sword.fillStyle(0x86543c).fillRect(1, -2, 11, 4);
      sword.fillStyle(0xc6a271).fillRect(0, -3, 3, 6);

      if (reduced) {
        s.time.delayedCall(150, () => sword.active && sword.destroy());
        return;
      }

      s.tweens.add({
        targets: sword,
        rotation: angle - reverse * 1.85,
        duration: 55,
        ease: 'Sine.Out',
        onComplete: () => {
          if (!this.scene.scene.isActive() || !sword.active) return;
          const trail = this.trackTransient(
            s.add
              .graphics()
              .setPosition(e.x, e.y - 17)
              .setDepth(e.y + 99),
          );
          for (let i = 0; i < 6; i++) {
            trail
              .lineStyle(2 + i * 0.45, color, 0.09 + i * 0.04)
              .beginPath()
              .arc(0, 0, 42 + i, angle - reverse * 1.15, angle + reverse * 0.9, reverse < 0)
              .strokePath();
          }
          s.tweens.add({
            targets: trail,
            alpha: 0,
            duration: 170,
            onComplete: () => trail.active && trail.destroy(),
          });
          s.tweens.add({
            targets: sword,
            rotation: angle + reverse * 1.25,
            duration: 85,
            ease: 'Cubic.Out',
            onComplete: () => {
              if (!this.scene.scene.isActive() || !sword.active) return;
              s.tweens.add({
                targets: sword,
                rotation: angle + reverse * 0.7,
                alpha: 0,
                duration: 140,
                ease: 'Sine.Out',
                onComplete: () => sword.active && sword.destroy(),
              });
            },
          });
        },
      });
      return;
    }

    if (e.kind === 'hit' || e.kind === 'crit' || e.kind === 'hurt') {
      const isCrit = e.kind === 'crit';
      play(e.kind === 'hurt' ? 'cave_hurt' : isCrit ? 'cyber_headshot' : 'cave_hit');
      playHitSparkVfx(s, e.x, e.y - 14, {
        tint: isCrit ? 0xfde047 : color,
        scale: isCrit ? 1.15 : 0.85,
        depth: 1440,
      });

      for (const a of this.actors.values()) {
        if (Math.hypot(a.x - e.x, a.y - e.y) < 44) a.hit = s.time.now + 145;
      }

      const spark = s.add
        .graphics()
        .setPosition(e.x, e.y - 26)
        .setDepth(1430);
      const spLen = isCrit ? 17 : 12;
      spark.lineStyle(isCrit ? 4 : 3, isCrit ? 0xfef08a : 0xfff4d4);
      spark.lineBetween(-spLen, -spLen, spLen, spLen).lineBetween(-spLen + 2, spLen, spLen - 2, -spLen);
      if (isCrit) {
        spark.lineStyle(2, 0xf97316).strokeCircle(0, 0, 14);
      }

      if (reduced) {
        s.time.delayedCall(140, () => spark.active && spark.destroy());
      } else {
        s.tweens.add({
          targets: spark,
          scaleX: isCrit ? 1.9 : 1.5,
          scaleY: isCrit ? 1.9 : 1.5,
          alpha: 0,
          duration: isCrit ? 180 : 130,
          onComplete: () => spark.destroy(),
        });
        if (isCrit) s.cameras.main.shake(90, 0.0035);
      }

      if (e.kind === 'hurt') {
        const p = this.player();
        p?.sprite?.setTint(0xff9a94);
        s.time.delayedCall(130, () => p?.sprite?.active && p.sprite.clearTint());
        if (!reduced) s.cameras.main.shake(80, 0.0022);
      }
    } else if (e.kind === 'loot') {
      play('cave_loot');
      playCatchBurstVfx(s, e.x, e.y - 8, { tint: color, scale: 0.78, depth: 1320 });
    } else if (e.kind === 'mine') {
      play('cave_mine');
      playHitSparkVfx(s, e.x, e.y - 16, { tint: color, scale: 0.65, depth: 1420 });
    } else if (e.kind === 'defeat') {
      play('cave_defeat');
      playPoofVfx(s, e.x, e.y, { tint: color, scale: 0.98, depth: e.y + 105 });
      if (e.label?.includes('Boss') || e.label?.includes('Chúa Tể')) {
        playFireworkVfx(s, e.x, e.y - 24, { scale: 0.9, depth: 1560 });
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
      const particle = s.add.rectangle(e.x, e.y - 16, (i % 3) + 2, (i % 3) + 2, color, 0.92).setDepth(1300);
      s.tweens.add({
        targets: particle,
        x: e.x + Math.cos(ang) * (20 + i * 2.5),
        y: e.y - 20 + Math.sin(ang) * 26,
        alpha: 0,
        scale: 0.2,
        angle: 90,
        duration: 260 + i * 22,
        ease: 'Quad.Out',
        onComplete: () => particle.destroy(),
      });
    }

    // Bouncing loot gem magnetizing into player (skip tween when reduced!)
    if (e.kind === 'loot' && e.amount && !reduced) {
      const gem = s.add
        .graphics()
        .setPosition(e.x, e.y - 18)
        .setDepth(1305);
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
          if (!this.scene.scene.isActive() || !gem.active) return;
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
          fontSize: '22px',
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
          fontSize: e.kind === 'loot' ? '14px' : '19px',
          rise: e.kind === 'loot' ? 32 : 40,
          duration: 780,
          popScale: e.kind === 'hit' ? 1.15 : 1,
        });
      }
    }
  }

  destroy() {
    this.reset();
    this.hazardsGfx.destroy();
    this.warnings.destroy();
    this.telegraphs.destroy();
    this.telegraphOverlay.destroy();
    this.telegraphTop.destroy();
    this.offscreenWarnings.destroy();
    this.motes.destroy();
  }
}
