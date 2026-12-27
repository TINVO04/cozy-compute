import type Phaser from 'phaser';
import { MARTIAL_SKILLS, type MartialEffect, type MartialSkillId } from '@cozy/game-data';
import { useUi } from '../lib/store';
import { play } from '../lib/sound';
import type { Avatar } from './players';
import {
  COMBAT_PIXEL_FX,
  preloadPixelFx,
  spawnPixelFx,
  type PixelFxName,
  type SpawnPixelFxOptions,
} from './vfx';

/** The arts that are struck with the sword in hand. The others are a stance or a step. */
const SKILL_BLOWS: Partial<Record<MartialSkillId, 'light' | 'heavy'>> = {
  slash: 'light',
  wave: 'heavy',
  spin: 'heavy',
  bolt: 'heavy',
  rain: 'heavy',
};
/** Arts that leave the hands start at the chest; the others lie on the ground around the feet. */
const liftOf = (skill: MartialSkillId) =>
  skill === 'slash' || skill === 'wave' || skill === 'bolt' ? 18 : 0;

/** The facing nearest to an angle: 0 down, 1 left, 2 right, 3 up. */
export const facingOf = (angle: number) =>
  Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle))
    ? Math.cos(angle) < 0
      ? 1
      : 2
    : Math.sin(angle) < 0
      ? 3
      : 0;

const SKILL_BY_ID = new Map(MARTIAL_SKILLS.map((s) => [s.id, s]));

// Reusable scratch buffers — zero per-frame heap allocations during intense multi-sword combat!
const SWORD_PTS_4 = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];
const SWORD_PTS_5 = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];
const TRI_PTS_3 = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];
const OCT_PTS_8 = Array.from({ length: 8 }, () => ({ x: 0, y: 0 }));

const SWORD_COORDS_AURA = [-4, -9, 32, -8, 52, 0, 32, 8, -4, 9];
const SWORD_COORDS_TOP = [0, -4, 30, -4, 44, 0, 0, 0];
const SWORD_COORDS_BOT = [0, 0, 44, 0, 30, 4, 0, 4];
const SWORD_COORDS_GUARD = [-4, -11, 1, -8, 2, 8, -4, 11, -2, 0];
const SWORD_COORDS_GRIP = [-15, -2, -3, -2, -3, 2, -15, 2];
const SWORD_COORDS_POMMEL = [-18, -3, -14, -3, -14, 3, -18, 3];

// Deterministic sky-drop offsets for the 10 spirit swords of Vạn Kiếm Trận
const RAIN_SWORD_OFFSETS: readonly { dx: number; dy: number; delay: number; scale: number }[] = [
  { dx: 0, dy: -4, delay: 0.0, scale: 1.22 },
  { dx: -32, dy: -16, delay: 0.05, scale: 1.05 },
  { dx: 34, dy: -14, delay: 0.09, scale: 1.08 },
  { dx: -18, dy: 20, delay: 0.13, scale: 1.04 },
  { dx: 24, dy: 22, delay: 0.17, scale: 1.1 },
  { dx: -48, dy: 4, delay: 0.21, scale: 0.96 },
  { dx: 48, dy: 6, delay: 0.25, scale: 0.98 },
  { dx: -10, dy: -28, delay: 0.29, scale: 1.0 },
  { dx: 12, dy: 30, delay: 0.33, scale: 1.02 },
  { dx: 4, dy: 6, delay: 0.38, scale: 1.16 },
];

const activeCasterTweens = new WeakMap<Phaser.GameObjects.Container, Phaser.Tweens.Tween[]>();

function px(n: number): number {
  return Math.round(n);
}

function isReducedMotion(): boolean {
  return (
    useUi.getState().reducedMotion ||
    (typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
}

function findCasterSprite(container: Phaser.GameObjects.Container): Phaser.GameObjects.Sprite | null {
  const list = container.list;
  if (!Array.isArray(list)) return null;
  for (const child of list) {
    if (child && child.type === 'Sprite') {
      return child as Phaser.GameObjects.Sprite;
    }
  }
  return null;
}

function stopCasterTweens(container: Phaser.GameObjects.Container): void {
  const prev = activeCasterTweens.get(container);
  if (prev) {
    for (const tw of prev) {
      tw.stop();
    }
    activeCasterTweens.delete(container);
  }
  if (container.active) {
    container.setScale(1, 1);
    container.setRotation(0);
    const body = findCasterSprite(container);
    if (body && body.active) {
      body.x = 0;
    }
  }
}

function spawnGhostAfterimage(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  worldX: number,
  worldY: number,
  tint: number,
  initialAlpha: number,
  durationMs: number,
): void {
  if (isReducedMotion()) return;
  if (!scene.add || typeof scene.add.image !== 'function' || !scene.tweens?.add) return;
  const body = findCasterSprite(container);
  if (!body || !body.texture?.key) return;

  const ghost = scene.add
    .image(px(worldX), px(worldY + body.y), body.texture.key, body.frame?.name)
    .setOrigin(body.originX, body.originY)
    .setFlipX(body.flipX)
    .setTint(tint)
    .setAlpha(initialAlpha)
    .setDepth(px(worldY) - 2);

  let disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    scene.events?.off?.('shutdown', cleanup);
    if (ghost.active) ghost.destroy();
  };
  scene.events?.once?.('shutdown', cleanup);

  scene.tweens.add({
    targets: ghost,
    alpha: 0,
    scaleX: 0.94,
    scaleY: 1.04,
    duration: durationMs,
    ease: 'Quad.easeOut',
    onComplete: cleanup,
  });
}

export interface CasterMotionOptions {
  endX?: number;
  endY?: number;
  duration?: number;
}

/**
 * Animates snappy martial-arts body anticipation (windup crouch), explosive strike lunge
 * (cast squash-stretch), and fading spirit ghost afterimages (`wave` / `step`).
 * Strictly creates ZERO Phaser tweens whenever `reducedMotion` is active.
 */
export function animateCasterMotion(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container | null | undefined,
  angle: number,
  phase: MartialEffect['phase'],
  skill: MartialSkillId,
  opts?: CasterMotionOptions,
): void {
  if (isReducedMotion()) return;
  if (!scene || !container || !container.active) return;
  if (!scene.tweens || typeof scene.tweens.add !== 'function') return;

  stopCasterTweens(container);
  const body = findCasterSprite(container);
  const cos = Math.cos(angle);
  const leanSign = cos < 0 ? -1 : 1;
  const created: Phaser.Tweens.Tween[] = [];

  const registerCleanup = () => {
    if (activeCasterTweens.get(container) === created) {
      activeCasterTweens.delete(container);
    }
    if (container.active) {
      container.setScale(1, 1);
      container.setRotation(0);
    }
    if (body && body.active) {
      body.x = 0;
    }
  };

  if (phase === 'hit') {
    // Crisp target impact recoil flinch (only invoked on hit targets, never reducedMotion)
    created.push(
      scene.tweens.add({
        targets: container,
        scaleX: 1.1,
        scaleY: 0.9,
        rotation: leanSign * 0.06,
        duration: 75,
        ease: 'Quad.easeOut',
        yoyo: true,
        onComplete: registerCleanup,
      }),
    );
    if (body) {
      created.push(
        scene.tweens.add({
          targets: body,
          x: cos * 5,
          duration: 75,
          ease: 'Quad.easeOut',
          yoyo: true,
        }),
      );
    }
    activeCasterTweens.set(container, created);
    return;
  }

  if (phase === 'windup') {
    const crouchScaleX = skill === 'heal' || skill === 'rain' ? 1.08 : 1.12;
    const crouchScaleY = skill === 'heal' || skill === 'rain' ? 0.92 : 0.87;
    const holdMs = Math.min(240, Math.max(85, Math.round((SKILL_BY_ID.get(skill)?.windup ?? 200) * 0.45)));
    created.push(
      scene.tweens.add({
        targets: container,
        scaleX: crouchScaleX,
        scaleY: crouchScaleY,
        rotation: skill === 'heal' ? 0 : -leanSign * 0.055,
        duration: holdMs,
        ease: 'Quad.easeOut',
        yoyo: true,
        onComplete: registerCleanup,
      }),
    );
    if (body && skill !== 'heal' && skill !== 'guard') {
      created.push(
        scene.tweens.add({
          targets: body,
          x: -cos * 5,
          duration: holdMs,
          ease: 'Quad.easeOut',
          yoyo: true,
        }),
      );
    }
    activeCasterTweens.set(container, created);
    return;
  }

  if (phase === 'dash') {
    const dashMs = opts?.duration ?? 240;
    created.push(
      scene.tweens.add({
        targets: container,
        scaleX: 1.14,
        scaleY: 0.88,
        rotation: leanSign * 0.09,
        duration: Math.round(dashMs * 0.52),
        ease: 'Cubic.easeOut',
        yoyo: true,
        onComplete: registerCleanup,
      }),
    );
    activeCasterTweens.set(container, created);

    // Translucent spirit afterimages along the dash trajectory for wave / step
    if (skill === 'wave' || skill === 'step') {
      const tint = skill === 'step' ? 0xa78bfa : 0x5eead4;
      const startX = container.x;
      const startY = container.y;
      const endX = opts?.endX ?? startX + cos * 116;
      const endY = opts?.endY ?? startY + Math.sin(angle) * 116;
      const count = skill === 'step' ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const frac = i / count;
        const gx = startX + (endX - startX) * frac;
        const gy = startY + (endY - startY) * frac;
        const delayMs = Math.round(dashMs * frac * 0.65);
        const alpha = (skill === 'step' ? 0.56 : 0.44) * (1 - i * 0.14);
        const fadeMs = skill === 'step' ? 320 : 260;
        if (delayMs <= 0 || !scene.time?.delayedCall) {
          spawnGhostAfterimage(scene, container, gx, gy, tint, alpha, fadeMs);
        } else {
          scene.time.delayedCall(delayMs, () => {
            if (container.active) {
              spawnGhostAfterimage(scene, container, gx, gy, tint, alpha, fadeMs);
            }
          });
        }
      }
    }
    return;
  }

  // phase === 'cast'
  if (skill === 'guard' || skill === 'heal') {
    created.push(
      scene.tweens.add({
        targets: container,
        scaleX: skill === 'guard' ? 1.12 : 0.93,
        scaleY: skill === 'guard' ? 0.9 : 1.1,
        duration: 125,
        ease: 'Back.easeOut',
        yoyo: true,
        onComplete: registerCleanup,
      }),
    );
    activeCasterTweens.set(container, created);
    return;
  }

  const stretchX = skill === 'spin' ? 1.16 : 0.91;
  const stretchY = skill === 'spin' ? 0.88 : 1.13;
  const lungeDist = skill === 'spin' || skill === 'rain' ? 4 : 9;
  created.push(
    scene.tweens.add({
      targets: container,
      scaleX: stretchX,
      scaleY: stretchY,
      rotation: skill === 'spin' ? leanSign * 0.11 : leanSign * 0.075,
      duration: 105,
      ease: 'Cubic.easeOut',
      yoyo: true,
      onComplete: registerCleanup,
    }),
  );
  if (body) {
    created.push(
      scene.tweens.add({
        targets: body,
        x: cos * lungeDist,
        duration: 95,
        ease: 'Quad.easeOut',
        yoyo: true,
      }),
    );
  }
  activeCasterTweens.set(container, created);

  // Subtle trailing ghost on wave / step cast arrival or standalone release
  if (skill === 'wave' || skill === 'step') {
    const tint = skill === 'step' ? 0xa78bfa : 0x5eead4;
    spawnGhostAfterimage(
      scene,
      container,
      container.x - cos * 18,
      container.y - Math.sin(angle) * 18,
      tint,
      0.42,
      240,
    );
  }
}

function spawnDirectionalPixelFx(
  scene: Phaser.Scene,
  name: PixelFxName,
  x: number,
  y: number,
  angle: number,
  opts: SpawnPixelFxOptions & { originX?: number; originY?: number } = {},
): void {
  const baseScale = opts.scale ?? 1;
  const flipVertical = Math.cos(angle) < 0;
  const scaleX = opts.scaleX ?? baseScale;
  const scaleY = (opts.scaleY ?? baseScale) * (flipVertical ? -1 : 1);
  const { originX, originY, onSpawn, ...rest } = opts;

  spawnPixelFx(scene, name, px(x), px(y), {
    ...rest,
    scaleX,
    scaleY,
    rotation: angle,
    onSpawn: (sprite) => {
      if (originX !== undefined || originY !== undefined) {
        sprite.setOrigin(originX ?? sprite.originX, originY ?? sprite.originY);
      }
      onSpawn?.(sprite);
    },
  });
}

/** How far from whoever calls it the rain of swords comes down. */
const ahead = (e: MartialEffect): number => e.far ?? 116;

function slotLifeFor(e: MartialEffect, windup: number): number {
  if (e.phase === 'windup') return Math.max(100, e.duration ?? windup);
  if (e.phase === 'dash') return (e.duration ?? 240) + 120;
  if (e.phase === 'hit') return 520;
  switch (e.skill) {
    // The shell is seen for as long as it holds.
    case 'guard':
      // In the ring it comes without a wait, which says nothing of how long it holds.
      return e.duration || 1050;
    case 'rain':
      return 760;
    case 'heal':
      return 700;
    case 'spin':
    case 'bolt':
      return 540;
    case 'wave':
      return 480;
    case 'slash':
      return 440;
    case 'step':
      return 420;
  }
}

function slotDepthFor(e: MartialEffect): number {
  if (e.phase === 'hit') return 4700;
  if (e.phase === 'windup') {
    if (e.skill === 'rain') return px(e.y + Math.sin(e.angle) * ahead(e)) + 20;
    return px(e.y) + 20;
  }
  if (e.phase === 'dash') {
    return px(Math.max(e.y, e.endY ?? e.y)) + 88;
  }
  if (e.skill === 'rain') return px(e.y + Math.sin(e.angle) * ahead(e)) + 114;
  return px(e.y) + 106;
}

type Slot = {
  g: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  e: MartialEffect | null;
  elapsed: number;
  life: number;
  attachedSprite: Phaser.GameObjects.Sprite | null;
};

/**
 * Bounded AAA Wuxia/Xianxia martial VFX controller.
 * Pairs bespoke rotated `pixelfx` sprite sheets with zero-allocation pixel-snapped
 * secondary motifs on a fixed Graphics pool, keeping live visible Graphics strictly bounded.
 */
export class MartialEffects {
  private slots: Slot[];
  private timers = new Set<Phaser.Time.TimerEvent>();
  private lastStepDashAt = new Map<string, number>();

  constructor(
    private scene: Phaser.Scene,
    private avatar: (sid: string) => Avatar | undefined = () => undefined,
  ) {
    void preloadPixelFx(COMBAT_PIXEL_FX);
    this.slots = Array.from({ length: 48 }, () => ({
      g: scene.add.graphics().setDepth(4500).setVisible(false),
      text: scene.add
        .text(0, 0, '', {
          fontFamily: 'Inter, sans-serif',
          fontSize: '17px',
          fontStyle: 'bold',
          stroke: '#1b1f33',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(5000)
        .setVisible(false),
      e: null,
      elapsed: 0,
      life: 0,
      attachedSprite: null,
    }));
    scene.events.on('update', this.onSceneUpdate, this);
    scene.events.once('shutdown', this.destroy, this);
    scene.events.once('destroy', this.destroy, this);
  }

  private onSceneUpdate = (_time: number, dt: number): void => {
    this.update(dt);
  };

  private schedule(delayMs: number, fn: () => void): void {
    if (isReducedMotion()) return;
    if (!this.scene.time || typeof this.scene.time.delayedCall !== 'function') return;
    const timer = this.scene.time.delayedCall(delayMs, () => {
      this.timers.delete(timer);
      fn();
    });
    this.timers.add(timer);
  }

  /** Primary entry point — plays a skill phase with optional explicit caster container. */
  play(e: MartialEffect, caster?: Phaser.GameObjects.Container): void {
    this.emit(e, caster);
  }

  /** Explicit alias for callers animating a known caster container. */
  playWithCaster(e: MartialEffect, casterContainer?: Phaser.GameObjects.Container): void {
    this.emit(e, casterContainer);
  }

  /** Backward-compatible entry point used by CaveScene, MartialScene, and martial-art.ts. */
  emit(e: MartialEffect, caster?: Phaser.GameObjects.Container): void {
    const skill = SKILL_BY_ID.get(e.skill);
    if (!skill) return;

    const slot =
      this.slots.find((s) => !s.e) ??
      this.slots.reduce((a, b) => (a.elapsed / (a.life || 1) > b.elapsed / (b.life || 1) ? a : b));

    if (slot.attachedSprite?.active) {
      slot.attachedSprite.destroy();
    }
    slot.attachedSprite = null;
    slot.e = e;
    slot.elapsed = 0;
    slot.life = slotLifeFor(e, skill.windup);
    slot.g.setDepth(slotDepthFor(e)).setVisible(true).setAlpha(1);
    slot.text.setVisible(false);

    // Floating combat numbers
    if (e.phase === 'hit') {
      if (e.amount !== undefined && e.amount > 0) {
        slot.text
          .setText('−' + e.amount)
          .setColor(e.skill === 'rain' ? '#fde047' : e.skill === 'guard' ? '#fef08a' : '#fff0c1')
          .setVisible(true);
      }
    } else if (e.phase === 'cast' && e.skill === 'heal') {
      slot.text
        .setText('+' + (e.amount ?? 0))
        .setColor('#aeffd0')
        .setVisible(true);
    }

    // Distinct per-skill & per-phase WebAudio feedback
    this.playAudioCue(e);

    // Resolve caster container (explicit param or scene avatar lookup)
    const sid = e.sid ?? e.sessionId;
    if (e.phase === 'hit') {
      const targetContainer = e.targetSid ? this.avatar(e.targetSid)?.container : undefined;
      if (targetContainer) {
        animateCasterMotion(this.scene, targetContainer, e.angle, 'hit', e.skill);
      }
    } else {
      const resolvedCaster = caster ?? (sid ? this.avatar(sid)?.container : undefined);
      const fighter = sid ? this.avatar(sid) : undefined;
      const blow = SKILL_BLOWS[e.skill];
      if (blow && fighter && e.phase === 'windup')
        fighter.follow(blow, this.scene.time.now, facingOf(e.angle));
      if (resolvedCaster) {
        animateCasterMotion(this.scene, resolvedCaster, e.angle, e.phase, e.skill, {
          endX: e.endX,
          endY: e.endY,
          duration: e.duration,
        });
      }
    }

    // Bespoke pixelfx sheet orchestration (strictly skipped under reducedMotion)
    if (!isReducedMotion()) {
      this.spawnSkillPixelFx(e, slot);
    }
  }

  private playAudioCue(e: MartialEffect): void {
    if (e.phase === 'windup') {
      play(e.skill === 'rain' ? 'cave_telegraph' : 'cyber_order');
      return;
    }
    if (e.phase === 'dash') {
      play(e.skill === 'step' ? 'cave_blink' : 'cave_charge');
      return;
    }
    if (e.phase === 'hit') {
      if (e.skill === 'guard') play('cave_counter');
      else if (e.skill === 'step') play('cave_decoy');
      else if (e.skill === 'rain' || e.skill === 'bolt') play('cave_combo3');
      else play('cave_hit');
      return;
    }
    // phase === 'cast'
    switch (e.skill) {
      case 'slash':
        play('cyber_slash');
        break;
      case 'wave':
        play('cave_combo3');
        break;
      case 'spin':
        play('cyber_slash');
        break;
      case 'guard':
        play('cave_counter');
        break;
      case 'bolt':
        play('cave_orb');
        break;
      case 'rain':
        play('cave_nova');
        break;
      case 'step':
        play('cave_blink');
        break;
      case 'heal':
        play('farm_harvest');
        break;
    }
  }

  private spawnSkillPixelFx(e: MartialEffect, slot: Slot): void {
    const a = e.angle;
    const torsoY = e.y - 20 - (e.phase === 'hit' ? 0 : liftOf(e.skill));
    const sidKey = e.sid ?? e.sessionId ?? '_';

    if (e.phase === 'hit') {
      if (e.skill === 'guard') {
        spawnDirectionalPixelFx(this.scene, 'shield-block', e.x, e.y - 16, a, {
          scale: 0.9,
          depth: 4720,
          originX: 0.34,
          originY: 0.58,
        });
        return;
      }
      if (e.skill === 'step') {
        spawnPixelFx(this.scene, 'dark-explosion', e.x, e.y + 4, {
          scale: 0.55,
          depth: 4720,
        });
        return;
      }
      const hitTint =
        e.skill === 'slash'
          ? 0x7dd3fc
          : e.skill === 'wave'
            ? 0x5eead4
            : e.skill === 'spin'
              ? 0xfda4af
              : e.skill === 'bolt'
                ? 0x93c5fd
                : e.skill === 'rain'
                  ? 0xfde047
                  : 0x6ee7b7;
      spawnDirectionalPixelFx(this.scene, 'hit-spark', e.x, torsoY, a, {
        scale: e.skill === 'rain' ? 1.0 : 0.9,
        tint: hitTint,
        depth: 4720,
        originX: 0.42,
        originY: 0.55,
      });
      return;
    }

    if (e.phase === 'windup') {
      if (e.skill === 'rain') {
        const zx = e.x + Math.cos(a) * ahead(e);
        const zy = e.y + Math.sin(a) * ahead(e);
        spawnPixelFx(this.scene, 'magic-circle', zx, zy + 4, {
          scale: 1.05,
          durationMs: slot.life + 60,
          depth: px(zy) + 22,
        });
      } else if (e.skill === 'heal') {
        spawnPixelFx(this.scene, 'healing-bloom', e.x, e.y + 2, {
          scale: 0.62,
          durationMs: 850,
          depth: px(e.y) + 95,
        });
      } else if (e.skill === 'guard') {
        spawnPixelFx(this.scene, 'divine-shield', e.x, e.y + 6, {
          scale: 0.95,
          durationMs: e.duration ?? 1050,
          depth: px(e.y) + 115,
          onSpawn: (sprite) => {
            slot.attachedSprite = sprite;
          },
        });
      }
      return;
    }

    if (e.phase === 'dash') {
      if (e.skill === 'wave') {
        spawnDirectionalPixelFx(this.scene, 'thrust-wave', e.x, torsoY, a, {
          scale: 1.05,
          tint: 0x99f6e4,
          depth: px(Math.max(e.y, e.endY ?? e.y)) + 104,
          originX: 34 / 196,
          originY: 0.5,
        });
      } else if (e.skill === 'step') {
        this.lastStepDashAt.set(sidKey, Date.now());
        spawnPixelFx(this.scene, 'shadow-rift', e.x, e.y + 4, {
          scale: 0.58,
          durationMs: 650,
          depth: px(e.y) + 94,
        });
        const arriveX = e.endX ?? e.x + Math.cos(a) * 116;
        const arriveY = e.endY ?? e.y + Math.sin(a) * 116;
        const travelMs = Math.max(80, (e.duration ?? 240) - 20);
        this.schedule(travelMs, () => {
          spawnPixelFx(this.scene, 'poof', arriveX, arriveY + 2, {
            scale: 0.78,
            tint: 0xa78bfa,
            depth: px(arriveY) + 96,
          });
        });
      }
      return;
    }

    // phase === 'cast'
    switch (e.skill) {
      case 'slash': {
        // Dual-layer double-slash + staggered golden-edged sword-slash rotated cleanly along angle
        spawnDirectionalPixelFx(this.scene, 'double-slash', e.x, torsoY, a, {
          scale: 0.96,
          depth: px(e.y) + 108,
          originX: 44 / 164,
          originY: 0.56,
        });
        this.schedule(45, () => {
          spawnDirectionalPixelFx(this.scene, 'sword-slash', e.x, torsoY, a + 0.08, {
            scale: 0.92,
            tint: 0xfef08a,
            alpha: 0.88,
            depth: px(e.y) + 112,
            originX: 44 / 136,
            originY: 0.54,
          });
        });
        break;
      }
      case 'wave': {
        spawnDirectionalPixelFx(this.scene, 'thrust-wave', e.x, torsoY, a, {
          scale: 1.05,
          depth: px(e.y) + 110,
          originX: 34 / 196,
          originY: 0.5,
        });
        break;
      }
      case 'spin': {
        spawnPixelFx(this.scene, 'spin-slash', e.x, e.y + 6, {
          scale: 1.15,
          depth: px(e.y) + 110,
        });
        break;
      }
      case 'guard': {
        spawnPixelFx(this.scene, 'divine-shield', e.x, e.y + 6, {
          scale: 0.95,
          durationMs: e.duration ?? 1050,
          depth: px(e.y) + 115,
          onSpawn: (sprite) => {
            slot.attachedSprite = sprite;
          },
        });
        break;
      }
      case 'bolt': {
        spawnDirectionalPixelFx(this.scene, 'chain-lightning', e.x, torsoY, a, {
          scale: 1.05,
          depth: px(e.y) + 112,
          originX: 40 / 248,
          originY: 0.5,
        });
        break;
      }
      case 'rain': {
        const zx = e.x + Math.cos(a) * ahead(e);
        const zy = e.y + Math.sin(a) * ahead(e);
        spawnPixelFx(this.scene, 'star-fall', zx, zy + 4, {
          scale: 0.95,
          depth: px(zy) + 118,
        });
        // Climax celestial lightning strike dead-center
        this.schedule(120, () => {
          spawnPixelFx(this.scene, 'lightning-strike', zx, zy + 6, {
            scale: 0.72,
            depth: px(zy) + 128,
          });
        });
        // Staggered ground crater impacts across the 84px impact ring
        const craters: readonly [number, number, number][] = [
          [-26, -8, 80],
          [28, 12, 200],
          [-6, 16, 330],
        ];
        for (const [ox, oy, delay] of craters) {
          this.schedule(delay, () => {
            spawnPixelFx(this.scene, 'heavy-landing', zx + ox, zy + oy + 6, {
              scale: 0.55,
              tint: 0xd8b4fe,
              depth: px(zy + oy) + 42,
            });
          });
        }
        break;
      }
      case 'step': {
        const recentDash = Date.now() - (this.lastStepDashAt.get(sidKey) ?? 0) < 420;
        if (!recentDash) {
          spawnPixelFx(this.scene, 'shadow-rift', e.x, e.y + 4, {
            scale: 0.58,
            durationMs: 650,
            depth: px(e.y) + 94,
          });
          spawnPixelFx(this.scene, 'poof', e.x + Math.cos(a) * 44, e.y + Math.sin(a) * 44 + 2, {
            scale: 0.76,
            tint: 0xa78bfa,
            depth: px(e.y) + 96,
          });
        }
        break;
      }
      case 'heal': {
        spawnPixelFx(this.scene, 'holy-heal', e.x, e.y + 4, {
          scale: 0.78,
          depth: px(e.y) + 110,
        });
        break;
      }
    }
  }

  /** Steps all active effect slots forward by `dt` ms (called automatically on scene update). */
  update(dt: number): void {
    const reduced = isReducedMotion();
    const stepMs = Math.min(Math.max(dt, 0), 100);

    for (const s of this.slots) {
      if (!s.e) continue;
      s.elapsed += stepMs;
      const e = s.e;
      const t = Math.min(1, s.elapsed / (s.life || 1));

      if (t >= 1) {
        s.e = null;
        s.attachedSprite = null;
        s.g.clear().setVisible(false);
        s.text.setVisible(false);
        continue;
      }

      const skill = SKILL_BY_ID.get(e.skill);
      if (!skill) continue;

      const g = s.g;
      let anchorX = e.x;
      let anchorY = e.y;

      // Guard and Heal follow the caster smoothly if they move while protected/channeling
      if ((e.skill === 'guard' || e.skill === 'heal') && e.phase !== 'hit') {
        const sid = e.sid ?? e.sessionId;
        const target = sid ? this.avatar(sid) : undefined;
        if (target) {
          anchorX = target.container.x;
          anchorY = target.container.y;
          if (s.attachedSprite?.active) {
            s.attachedSprite.setPosition(px(anchorX), px(anchorY + 6));
            s.attachedSprite.setDepth(px(anchorY) + 115);
          }
          g.setDepth(px(anchorY) + (e.phase === 'windup' ? 20 : 106));
        }
      }

      g.clear()
        .setPosition(px(anchorX), px(anchorY - 14 - (s.e.phase === 'hit' ? 0 : liftOf(s.e.skill))))
        .setRotation(0)
        .setAlpha(1);
      if (s.text.visible) {
        s.text.setPosition(px(anchorX), px(anchorY - 50 - (reduced ? 0 : 26 * t))).setAlpha(1 - t * 0.9);
      }

      const a = e.angle;
      const color = skill.color;
      const fade = Math.min(1, (1 - t) * 2.8);

      if (e.phase === 'hit') {
        drawHitMotif(g, e.skill, a, t, fade, color, reduced);
        continue;
      }
      if (e.phase === 'dash') {
        drawDashMotif(g, e, t, s.elapsed, fade, color, reduced);
        continue;
      }
      if (e.phase === 'windup') {
        drawWindupMotif(g, e.skill, a, t, color, reduced, ahead(e));
        continue;
      }
      drawCastMotif(g, e.skill, a, t, fade, color, reduced, ahead(e));
    }
  }

  clear(): void {
    for (const timer of this.timers) {
      timer.remove(false);
    }
    this.timers.clear();
    this.lastStepDashAt.clear();
    for (const s of this.slots) {
      if (s.attachedSprite?.active) {
        s.attachedSprite.destroy();
      }
      s.attachedSprite = null;
      s.e = null;
      s.elapsed = 0;
      s.life = 0;
      s.g.clear().setVisible(false);
      s.text.setVisible(false);
    }
  }

  destroy(): void {
    this.scene.events.off('update', this.onSceneUpdate, this);
    for (const timer of this.timers) {
      timer.remove(false);
    }
    this.timers.clear();
    this.lastStepDashAt.clear();
    for (const s of this.slots) {
      if (s.attachedSprite?.active) {
        s.attachedSprite.destroy();
      }
      s.attachedSprite = null;
      s.g.destroy();
      s.text.destroy();
    }
    this.slots = [];
  }
}

/* -------------------------------------------------------------------------- */
/*  Phase Renderers (zero per-frame heap allocations, pixel-snapped geometry) */
/* -------------------------------------------------------------------------- */

function drawWindupMotif(
  g: Phaser.GameObjects.Graphics,
  skill: MartialSkillId,
  a: number,
  t: number,
  color: number,
  reduced: boolean,
  far: number,
): void {
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const intro = Math.min(1, t * 4);

  switch (skill) {
    case 'slash': {
      // Subtle cyan-gold floor stance arc (120°) + blade-draw spark behind caster
      const arcR = 48;
      g.lineStyle(2, 0x7dd3fc, (0.28 + 0.36 * t) * intro)
        .beginPath()
        .arc(0, 14, arcR, a - 1.05, a + 1.05)
        .strokePath();
      g.lineStyle(1, 0xfde68a, (0.22 + 0.25 * t) * intro)
        .beginPath()
        .arc(0, 14, arcR - 7, a - 0.9, a + 0.9)
        .strokePath();

      // Rear blade-draw spark condensing into blade tip
      const drawAngle = a - 1.35 + (reduced ? 0 : 0.25 * t);
      const sx = px(Math.cos(drawAngle) * 24);
      const sy = px(Math.sin(drawAngle) * 18 - 4);
      pixelSparkStar(g, sx, sy, 5 + (reduced ? 2 : Math.round(t * 7)), 0xfef08a, intro * 0.95);
      pixelSparkStar(g, sx, sy, 3 + (reduced ? 1 : Math.round(t * 4)), 0x7dd3fc, intro * 0.85);
      break;
    }

    case 'wave': {
      // Focused jade-cyan qi vortex rings condensing at blade point + aim gleam
      const bx = px(cos * 26);
      const by = px(sin * 26 - 4);
      // Directional corridor rails
      for (const side of [-1, 1]) {
        const nx = -sin * side * 16;
        const ny = cos * side * 16;
        g.lineStyle(1, 0x5eead4, (0.22 + 0.35 * t) * intro).lineBetween(
          px(nx * 0.5),
          px(14 + ny * 0.5),
          px(cos * 132 + nx),
          px(sin * 132 + ny + 14),
        );
      }
      // Contracting vortex rings at blade tip
      const ringR = reduced ? 16 : 30 - 18 * t;
      g.lineStyle(2, 0x5eead4, 0.72 * intro).strokeCircle(bx, by, Math.max(4, px(ringR)));
      g.lineStyle(1, 0xccfbf1, 0.85 * intro).strokeCircle(bx, by, Math.max(2, px(ringR * 0.55)));
      // Spiraling jade qi motes pulling inward
      for (let i = 0; i < 4; i++) {
        const theta = (i * Math.PI) / 2 + (reduced ? 0 : t * 4.2);
        const mr = reduced ? 14 : 26 * (1 - t * 0.75);
        g.fillStyle(i % 2 === 0 ? 0x5eead4 : 0xffffff, 0.85 * intro).fillRect(
          px(bx + Math.cos(theta) * mr - 1),
          px(by + Math.sin(theta) * mr - 1),
          3,
          3,
        );
      }
      // Focused aim gleam + converging sword
      pixelSparkStar(g, bx, by, 4 + Math.round(t * 6), 0x99f6e4, intro);
      pixelSword(g, px(bx - cos * 10), px(by - sin * 10), a, 0.65 + 0.3 * t, 0x5eead4, intro);
      break;
    }

    case 'spin': {
      // Blooming rose-gold 6-petal pixel lotus outline expanding underfoot (32 -> 58px)
      const lotusR = 32 + 26 * t;
      pixelLotusSeal(g, 0, 14, lotusR, reduced ? 0 : t * 0.9, 0xfda4af, 0xfde68a, 0.48 + 0.42 * t);
      g.lineStyle(1, 0xf5a1c8, 0.25 + 0.3 * t).strokeEllipse(0, 14, 224, 142);

      // 6 rising spirit swords circling outward
      const swordR = 30 + 24 * t;
      for (let i = 0; i < 6; i++) {
        const theta = (i * Math.PI) / 3 + (reduced ? 0 : t * 1.6);
        const sx = px(Math.cos(theta) * swordR);
        const sy = px(Math.sin(theta) * swordR * 0.56 - 16 - 10 * t);
        pixelSword(g, sx, sy, -Math.PI / 2, 0.48 + 0.34 * t, 0xfda4af, intro * 0.9);
      }
      break;
    }

    case 'guard': {
      sacredOctagonSeal(g, 0, 14, 38, reduced ? 0 : t * 1.4, 0xf9d477, 0.82 * intro);
      break;
    }

    case 'bolt': {
      // 3 luminous azure-violet spirit blades in triangular formation behind caster, humming & vibrating
      const backX = -cos * 26;
      const backY = -sin * 26;
      const perpX = -sin;
      const perpY = cos;
      const vib = reduced ? 0 : Math.sin(t * 48) * 1.8;

      // Subtle aim beam preview
      g.lineStyle(1, 0x93c5fd, 0.2 + 0.32 * t).lineBetween(0, 14, px(cos * 230), px(sin * 230 + 14));

      const formation: readonly [number, number, number][] = [
        [backX - cos * 6, backY - sin * 6 - 30, 0],
        [backX + perpX * 26, backY + perpY * 26 - 14, 1],
        [backX - perpX * 26, backY - perpY * 26 - 14, 2],
      ];
      for (const [fx, fy, idx] of formation) {
        const jx = px(fx + (idx === 0 ? 0 : vib * (idx === 1 ? 1 : -1)));
        const jy = px(fy + (idx === 0 ? vib : -vib * 0.5));
        const bladeColor = idx === 0 ? 0xc4b5fd : 0x93c5fd;
        pixelSword(g, jx, jy, a, 0.56 + 0.34 * t, bladeColor, intro * 0.95);
        pixelSparkStar(
          g,
          px(jx + cos * 22),
          px(jy + sin * 22),
          3 + Math.round(t * 3),
          0xe0f2fe,
          intro * 0.85,
        );
      }
      // Faint electric tether between the 3 blades
      if (!reduced && t > 0.25) {
        pixelJaggedBolt(
          g,
          formation[1]![0],
          formation[1]![1],
          formation[0]![0],
          formation[0]![1],
          Math.floor(t * 14),
          0x93c5fd,
          0.55 * t,
        );
        pixelJaggedBolt(
          g,
          formation[0]![0],
          formation[0]![1],
          formation[2]![0],
          formation[2]![1],
          Math.floor(t * 14) + 5,
          0xc4b5fd,
          0.55 * t,
        );
      }
      break;
    }

    case 'rain': {
      // Glowing golden-violet celestial hexagram rune ring marking the 84px impact zone
      const zx = px(cos * far);
      const zy = px(sin * far + 14);
      const rot = reduced ? 0 : t * 1.1;
      celestialHexagram(g, zx, zy, 84, rot, 0xc3a3ff, 0xfde047, 0.42 + 0.52 * t);

      // Subtle rising skyward swords hovering over the celestial target ring
      for (let i = 0; i < 6; i++) {
        const theta = (i * Math.PI) / 3 + rot * 1.3;
        const sx = px(zx + Math.cos(theta) * (44 - 8 * t));
        const sy = px(zy - 62 - 22 * t + Math.sin(theta) * 18);
        pixelSword(g, sx, sy, Math.PI / 2, 0.55 + 0.3 * t, i % 2 === 0 ? 0xc3a3ff : 0xfde047, intro * 0.88);
      }
      // Ground caster resonance ring
      g.lineStyle(1, 0xc3a3ff, 0.4 * intro).strokeEllipse(0, 14, 52, 26);
      break;
    }

    case 'step': {
      // Quick violet smoke wisps gathering underfoot
      const r = reduced ? 22 : 34 - 18 * t;
      g.lineStyle(2, 0x8b5cf6, 0.7 * intro).strokeEllipse(0, 14, px(r * 2), px(r));
      for (let i = 0; i < 6; i++) {
        const theta = (i * Math.PI) / 3 + (reduced ? 0 : t * 3.6);
        const wx = px(Math.cos(theta) * r);
        const wy = px(14 + Math.sin(theta) * r * 0.5 - t * 6);
        g.fillStyle(i % 2 === 0 ? 0x7c3aed : 0xc4b5fd, 0.55 * intro).fillRect(wx - 2, wy - 2, 4, 4);
      }
      break;
    }

    case 'heal': {
      // Soft emerald lotus petals spiraling upward around caster
      pixelLotusSeal(g, 0, 14, 34 + 6 * t, reduced ? 0 : t * 0.8, 0x6ee7b7, 0xfde68a, 0.45 + 0.4 * t);
      for (let i = 0; i < 6; i++) {
        const theta = (i * Math.PI) / 3 + (reduced ? 0 : t * 2.4);
        const rise = reduced ? 16 : (t * 58 + i * 11) % 58;
        const r = 32 - rise * 0.22;
        pixelPetal(
          g,
          px(Math.cos(theta) * r),
          px(14 + Math.sin(theta) * r * 0.45 - rise),
          theta + 0.6,
          6,
          0x6ee7b7,
          0xd1fae5,
          0.75 * intro,
        );
      }
      break;
    }
  }
}

function drawDashMotif(
  g: Phaser.GameObjects.Graphics,
  e: MartialEffect,
  _t: number,
  elapsed: number,
  fade: number,
  color: number,
  reduced: boolean,
): void {
  const a = e.angle;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = (e.endX ?? e.x + cos * 132) - e.x;
  const dy = (e.endY ?? e.y + sin * 132) - e.y;
  const progress = Math.min(1, elapsed / (e.duration ?? 240));
  const curX = dx * progress;
  const curY = dy * progress;

  if (e.skill === 'step') {
    // Glowing violet-indigo phantom streak + shadow ripple ellipses along the blink path
    g.lineStyle(4, 0x6d28d9, 0.48 * fade).lineBetween(0, 0, px(curX), px(curY));
    g.lineStyle(2, 0xc4b5fd, 0.82 * fade).lineBetween(px(curX * 0.15), px(curY * 0.15), px(curX), px(curY));
    if (!reduced) {
      for (let i = 0; i < 5; i++) {
        const q = Math.max(0, progress - i * 0.14);
        const sx = px(dx * q);
        const sy = px(dy * q);
        const stepAlpha = (1 - i / 6) * fade;
        g.fillStyle(i % 2 === 0 ? 0x7c3aed : 0x4c1d95, 0.28 * stepAlpha).fillEllipse(sx, sy - 6, 16, 28);
        g.lineStyle(1, 0xc4b5fd, 0.55 * stepAlpha).strokeEllipse(sx, sy + 12, 22 - i * 2, 10 - i);
      }
    }
    return;
  }

  // Skill 2 — wave ('Kiếm khí'): streaking cyan-jade phantom speed-ribbons & crescent energy wave
  const perpX = -sin;
  const perpY = cos;
  if (!reduced) {
    for (let i = -2; i <= 2; i++) {
      const offset = i * 7;
      const tailFrac = Math.max(0, progress - 0.55);
      const sx = px(dx * tailFrac + perpX * offset);
      const sy = px(dy * tailFrac + perpY * offset);
      const ex = px(curX + perpX * offset * 0.65);
      const ey = px(curY + perpY * offset * 0.65);
      g.lineStyle(i === 0 ? 3 : 2, i === 0 ? 0xecfeff : 0x5eead4, (i === 0 ? 0.85 : 0.55) * fade).lineBetween(
        sx,
        sy,
        ex,
        ey,
      );
    }
  }
  // Leading luminous crescent energy wave + spirit sword
  pixelWindBlade(g, px(curX - cos * 12), px(curY - sin * 12), 34, a - 0.88, a + 0.88, 0x5eead4, fade * 0.92);
  pixelWindBlade(g, px(curX - cos * 8), px(curY - sin * 8), 28, a - 0.72, a + 0.72, 0xffffff, fade * 0.85);
  pixelSword(g, px(curX), px(curY), a, 1.24, color, fade);
}

function drawCastMotif(
  g: Phaser.GameObjects.Graphics,
  skill: MartialSkillId,
  a: number,
  t: number,
  fade: number,
  color: number,
  reduced: boolean,
  far: number,
): void {
  const cos = Math.cos(a);
  const sin = Math.sin(a);

  switch (skill) {
    case 'slash': {
      // Sharp pixel wind-blades whipping across the 120° fan arc
      const sweep = a - 1.05 + (reduced ? 1.05 : Math.min(1, t * 2.1) * 2.1);
      pixelWindBlade(g, 0, 0, 56, sweep - 1.15, sweep, 0x7dd3fc, fade * 0.78);
      pixelWindBlade(g, 0, 0, 68, sweep - 1.0, sweep, 0xfde68a, fade * 0.7);
      pixelWindBlade(g, 0, 0, 74, sweep - 0.78, sweep, 0xffffff, fade * 0.92);

      // 3 crisp pixel wind-blade darts shearing outward along the fan
      if (!reduced) {
        for (let i = -1; i <= 1; i++) {
          const ba = a + i * 0.52;
          const dist = 36 + t * 48;
          const wx = px(Math.cos(ba) * dist);
          const wy = px(Math.sin(ba) * dist);
          g.lineStyle(2, i === 0 ? 0xfef08a : 0x7dd3fc, fade * 0.85).lineBetween(
            wx,
            wy,
            px(wx - Math.cos(ba) * 14),
            px(wy - Math.sin(ba) * 14),
          );
        }
      }
      break;
    }

    case 'wave': {
      // Surging jade-cyan crescent energy wave across 132px + speed-ribbons
      const travel = reduced ? 66 : Math.min(1, t * 1.75) * 132;
      const perpX = -sin;
      const perpY = cos;
      const cx = px(cos * travel);
      const cy = px(sin * travel);

      // Phantom cyan-jade speed ribbons behind the wave
      for (let i = -2; i <= 2; i++) {
        const off = i * 8;
        const tailLen = 34 + (2 - Math.abs(i)) * 12;
        g.lineStyle(
          i === 0 ? 3 : 1.5,
          i === 0 ? 0xffffff : 0x5eead4,
          (i === 0 ? 0.8 : 0.55) * fade,
        ).lineBetween(
          px(cx + perpX * off),
          px(cy + perpY * off),
          px(cx - cos * tailLen + perpX * off),
          px(cy - sin * tailLen + perpY * off),
        );
      }
      // Double crescent wave crest
      pixelWindBlade(g, px(cx - cos * 16), px(cy - sin * 16), 36, a - 0.95, a + 0.95, 0x5eead4, fade * 0.95);
      pixelWindBlade(g, px(cx - cos * 10), px(cy - sin * 10), 28, a - 0.78, a + 0.78, 0xecfeff, fade * 0.9);
      pixelSword(g, cx, cy, a, 1.08, 0x5eead4, fade);
      break;
    }

    case 'spin': {
      // 6 spinning pixel spirit-swords + 12 fluttering pixel sakura/lotus petals expanding to 112px
      const r = 34 + Math.sin(Math.min(1, t * 1.35) * (Math.PI / 2)) * 78;
      const spinAngle = reduced ? 0 : t * Math.PI * 2.4;

      pixelLotusSeal(g, 0, 14, r * 0.62, spinAngle * 0.35, 0xfda4af, 0xfde68a, fade * 0.52);

      for (let i = 0; i < 6; i++) {
        const theta = (i * Math.PI) / 3 + spinAngle;
        const sx = px(Math.cos(theta) * r);
        const sy = px(Math.sin(theta) * r * 0.72);
        pixelSword(g, sx, sy, theta + Math.PI / 2, 0.92, i % 2 === 0 ? 0xfda4af : 0xfde68a, fade);
        pixelWindBlade(g, 0, 0, px(r * 0.96), theta - 0.75, theta, 0xf5a1c8, fade * 0.58);
      }

      // Fluttering sakura/lotus petals orbiting outward
      if (!reduced) {
        for (let i = 0; i < 12; i++) {
          const pt = (i * Math.PI) / 6 + spinAngle * 0.8 + t * 0.6;
          const pr = r * (0.62 + (i % 3) * 0.22);
          const pxPos = px(Math.cos(pt) * pr);
          const pyPos = px(Math.sin(pt) * pr * 0.72 - 12 * Math.sin(t * Math.PI + i));
          pixelPetal(
            g,
            pxPos,
            pyPos,
            pt + t * 3,
            i % 2 === 0 ? 6 : 5,
            i % 3 === 0 ? 0xfde68a : 0xfda4af,
            0xfff1f2,
            fade * 0.88,
          );
        }
      }
      break;
    }

    case 'guard': {
      // Rotating octagonal golden sacred seal on floor (r=38px) + rising golden qi embers
      const rot = reduced ? 0 : t * Math.PI * 1.1;
      sacredOctagonSeal(g, 0, 14, 38, rot, 0xf9d477, fade * 0.85);
      g.lineStyle(2, 0xfef08a, fade * 0.42).strokeEllipse(0, -6, 74, 88);

      // 4 golden guardian blades rotating serenely around the dome
      for (let i = 0; i < 4; i++) {
        const theta = (i * Math.PI) / 2 + rot * 1.5;
        pixelSword(
          g,
          px(Math.cos(theta) * 34),
          px(Math.sin(theta) * 18 - 4),
          -Math.PI / 2,
          0.54,
          0xfde047,
          fade * 0.78,
        );
      }

      // Rising golden qi embers
      for (let i = 0; i < 10; i++) {
        const ex = px(Math.sin(i * 7.3 + (reduced ? 0 : t * 2)) * 30);
        const ey = px(20 - ((i * 11 + (reduced ? 20 : t * 76)) % 76));
        g.fillStyle(i % 2 === 0 ? 0xfde047 : 0xffffff, fade * 0.72).fillRect(ex, ey, 2, 4);
      }
      break;
    }

    case 'bolt': {
      // 3 staggered glowing pixel spirit swords streaking ahead with electric trails & pierce rings
      const perpX = -sin;
      const perpY = cos;
      const lanes: readonly [number, number][] = [
        [0, 0],
        [-1, 0.08],
        [1, 0.14],
      ];

      // Rings pop as the lead blade punches through
      for (const dist of [80, 180, 280]) {
        const reach = Math.min(1, t * 1.55) * 320;
        if (reach >= dist) {
          const ringAge = Math.min(1, (reach - dist) / 70);
          const rx = px(cos * dist);
          const ry = px(sin * dist);
          const rr = 8 + ringAge * 14;
          g.lineStyle(2, 0x93c5fd, (1 - ringAge) * fade * 0.8).strokeEllipse(rx, ry, px(rr), px(rr * 1.45));
        }
      }

      for (const [lane, stagger] of lanes) {
        const localT = Math.max(0, Math.min(1, (t - stagger) * 1.65));
        if (localT <= 0) continue;
        const travel = reduced ? 130 : localT * 320;
        const lat = lane * 17;
        const sx = px(cos * travel + perpX * lat);
        const sy = px(sin * travel + perpY * lat);
        const tailDist = Math.min(travel, 74);
        const tx = px(sx - cos * tailDist);
        const ty = px(sy - sin * tailDist);

        // Electric trail
        if (!reduced) {
          pixelJaggedBolt(g, tx, ty, sx, sy, Math.floor(t * 18) + lane * 3, 0x93c5fd, fade * 0.72);
        }
        g.lineStyle(2, 0xe0f2fe, fade * 0.65).lineBetween(tx, ty, sx, sy);
        pixelSword(g, sx, sy, a, lane === 0 ? 1.12 : 0.96, lane === 0 ? 0xc4b5fd : 0x93c5fd, fade);
      }
      break;
    }

    case 'rain': {
      // 10 staggered pixel spirit swords plunging vertically from the sky into glowing ground craters
      const cx = px(cos * far);
      const cy = px(sin * far);
      celestialHexagram(g, cx, cy + 14, 84, reduced ? 0 : t * 0.7, 0xc3a3ff, 0xfde047, fade * 0.78);

      for (let i = 0; i < RAIN_SWORD_OFFSETS.length; i++) {
        const spec = RAIN_SWORD_OFFSETS[i]!;
        const local = (t - spec.delay) * 2.8;
        if (local < 0) continue;
        const drop = Math.min(1, local);
        const sx = px(cx + spec.dx);
        const sy = px(cy + spec.dy);
        const fallH = reduced ? 18 : (1 - drop) * 165;
        const bladeY = px(sy - fallH);
        const bladeColor = i % 3 === 0 ? 0xfde047 : 0xc3a3ff;

        // Vertical celestial descent beam
        g.lineStyle(2, bladeColor, (1 - drop * 0.45) * fade * 0.48).lineBetween(
          sx,
          px(bladeY - 36),
          sx,
          sy + 8,
        );
        // Plunging spirit sword
        pixelSword(g, sx, bladeY, Math.PI / 2, spec.scale, bladeColor, fade);

        // Glowing ground crater ring on impact
        if (drop >= 0.82) {
          const impactAge = Math.min(1, (local - 0.82) / 0.85);
          const cr = 6 + impactAge * 18;
          g.lineStyle(2, 0xfde047, (1 - impactAge * 0.65) * fade * 0.85).strokeEllipse(
            sx,
            sy + 12,
            px(cr * 2),
            px(cr),
          );
          g.fillStyle(0xe9d5ff, (1 - impactAge) * fade * 0.55).fillEllipse(sx, sy + 12, px(cr), px(cr * 0.5));
        }
      }
      break;
    }

    case 'step': {
      // Arrival shadow-mist ring + phantom blade glint
      const r = 18 + t * 24;
      g.lineStyle(2, 0xa78bfa, fade * 0.78).strokeEllipse(0, 14, px(r * 2), px(r));
      g.lineStyle(1, 0xe9d5ff, fade * 0.55).strokeEllipse(0, 14, px(r * 1.25), px(r * 0.62));
      pixelSparkStar(g, px(cos * 14), px(sin * 14 - 4), px(7 * fade), 0xc4b5fd, fade);
      break;
    }

    case 'heal': {
      // Blooming emerald sanctuary ring + double-helix emerald-gold qi ribbons + floating `+` sparkles
      const ringR = 32 + Math.sin(t * Math.PI * 0.5) * 18;
      pixelLotusSeal(g, 0, 14, ringR, reduced ? 0 : t * 1.1, 0x34d399, 0xfde68a, fade * 0.75);

      // Spiraling emerald-gold qi ribbons rising around caster
      for (let strand = 0; strand < 2; strand++) {
        const ribbonColor = strand === 0 ? 0x34d399 : 0xfde68a;
        g.lineStyle(2, ribbonColor, fade * 0.8).beginPath();
        for (let step = 0; step <= 10; step++) {
          const frac = step / 10;
          const theta = strand * Math.PI + frac * Math.PI * 2.2 + (reduced ? 0 : t * 5.2);
          const rad = 28 - frac * 10;
          const rx = px(Math.cos(theta) * rad);
          const ry = px(14 - frac * 62 + Math.sin(theta) * 8);
          if (step === 0) g.moveTo(rx, ry);
          else g.lineTo(rx, ry);
        }
        g.strokePath();
      }

      // Floating pixel `+` sparkles
      for (let i = 0; i < 6; i++) {
        const pxX = px(Math.sin(i * 2.15 + (reduced ? 0 : t * 1.4)) * 30);
        const pxY = px(10 - ((i * 12 + (reduced ? 18 : t * 62)) % 62));
        pixelPlusSparkle(g, pxX, pxY, i % 2 === 0 ? 4 : 3, i % 3 === 0 ? 0xfde68a : 0x6ee7b7, fade * 0.92);
      }
      break;
    }
  }
}

function drawHitMotif(
  g: Phaser.GameObjects.Graphics,
  skill: MartialSkillId,
  _a: number,
  t: number,
  fade: number,
  color: number,
  reduced: boolean,
): void {
  const spread = reduced ? 10 : 38 * t;

  if (skill === 'guard') {
    // Golden Kim Chung Tráo counter-bell shockwave ripple
    const r = 16 + spread * 1.15;
    g.lineStyle(3, 0xfde047, fade * 0.9).strokeCircle(0, 0, px(r));
    g.lineStyle(1, 0xffffff, fade * 0.8).strokeCircle(0, 0, px(r * 0.72));
  } else if (skill === 'wave') {
    // Luminous jade shockwave ring
    const r = 14 + spread * 1.05;
    g.lineStyle(2, 0x5eead4, fade * 0.88).strokeEllipse(0, 6, px(r * 2.1), px(r * 1.15));
  } else if (skill === 'bolt') {
    // Electric azure mini lightning crackle
    if (!reduced) {
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + t * 2;
        pixelJaggedBolt(
          g,
          0,
          0,
          px(Math.cos(ang) * (16 + spread * 0.7)),
          px(Math.sin(ang) * (16 + spread * 0.7)),
          i * 7 + Math.floor(t * 10),
          0x93c5fd,
          fade * 0.9,
        );
      }
    }
  } else if (skill === 'step') {
    // Dark violet decoy blast ring
    const r = 16 + spread * 1.1;
    g.lineStyle(2, 0xa78bfa, fade * 0.85).strokeEllipse(0, 6, px(r * 2), px(r * 1.1));
  } else if (skill === 'spin') {
    // Rose-gold petal burst
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 + t;
      pixelPetal(
        g,
        px(Math.cos(ang) * (10 + spread * 0.85)),
        px(Math.sin(ang) * (10 + spread * 0.65)),
        ang,
        5,
        0xfda4af,
        0xfde68a,
        fade,
      );
    }
  }

  // Crisp pixel radial spark lines on all hits
  const sparkColor =
    skill === 'slash'
      ? 0x7dd3fc
      : skill === 'wave'
        ? 0x5eead4
        : skill === 'spin'
          ? 0xfda4af
          : skill === 'bolt'
            ? 0x93c5fd
            : skill === 'rain'
              ? 0xfde047
              : color;

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = 8 + spread;
    g.lineStyle(i % 2 ? 2 : 3, i % 2 ? sparkColor : 0xffffff, fade).lineBetween(
      px(Math.cos(angle) * r),
      px(Math.sin(angle) * r),
      px(Math.cos(angle) * (r + 10)),
      px(Math.sin(angle) * (r + 10)),
    );
  }
}

/* -------------------------------------------------------------------------- */
/*  Pixel-Snapped Motif Primitives                                            */
/* -------------------------------------------------------------------------- */

function pixelWindBlade(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  start: number,
  end: number,
  color: number,
  alpha: number,
): void {
  g.lineStyle(3, color, alpha)
    .beginPath()
    .arc(px(x), px(y), Math.max(2, px(r)), start, end)
    .strokePath();
}

function pixelSparkStar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  color: number,
  alpha: number,
): void {
  const s = Math.max(2, px(size));
  const ix = px(x);
  const iy = px(y);
  g.fillStyle(color, alpha)
    .fillRect(ix - s, iy - 1, s * 2 + 1, 2)
    .fillRect(ix - 1, iy - s, 2, s * 2 + 1);
  g.fillStyle(0xffffff, Math.min(1, alpha * 1.1)).fillRect(ix - 1, iy - 1, 3, 3);
}

function pixelPlusSparkle(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  color: number,
  alpha: number,
): void {
  const s = Math.max(2, px(size));
  const ix = px(x);
  const iy = px(y);
  g.fillStyle(color, alpha)
    .fillRect(ix - s, iy - 1, s * 2 + 1, 2)
    .fillRect(ix - 1, iy - s, 2, s * 2 + 1);
  g.fillStyle(0xffffff, alpha).fillRect(ix, iy, 1, 1);
}

function pixelPetal(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
  fill: number,
  accent: number,
  alpha: number,
): void {
  const c = Math.cos(angle) * size;
  const s = Math.sin(angle) * size;
  SWORD_PTS_4[0]!.x = px(x + c);
  SWORD_PTS_4[0]!.y = px(y + s);
  SWORD_PTS_4[1]!.x = px(x - s * 0.45);
  SWORD_PTS_4[1]!.y = px(y + c * 0.45);
  SWORD_PTS_4[2]!.x = px(x - c * 0.9);
  SWORD_PTS_4[2]!.y = px(y - s * 0.9);
  SWORD_PTS_4[3]!.x = px(x + s * 0.45);
  SWORD_PTS_4[3]!.y = px(y - c * 0.45);
  g.fillStyle(fill, alpha).fillPoints(SWORD_PTS_4, true);
  g.fillStyle(accent, alpha * 0.8).fillRect(px(x), px(y), 2, 2);
}

function pixelLotusSeal(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  color: number,
  goldColor: number,
  alpha: number,
): void {
  const ix = px(cx);
  const iy = px(cy);
  g.lineStyle(1, color, alpha * 0.75).strokeEllipse(ix, iy, px(r * 2), px(r * 1.08));
  g.lineStyle(1, goldColor, alpha * 0.6).strokeEllipse(ix, iy, px(r * 1.15), px(r * 0.62));
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * Math.PI) / 3;
    const tipX = px(ix + Math.cos(a) * r);
    const tipY = px(iy + Math.sin(a) * r * 0.54);
    const lX = px(ix + Math.cos(a - 0.34) * r * 0.56);
    const lY = px(iy + Math.sin(a - 0.34) * r * 0.3);
    const rX = px(ix + Math.cos(a + 0.34) * r * 0.56);
    const rY = px(iy + Math.sin(a + 0.34) * r * 0.3);
    g.lineStyle(1.5, i % 2 === 0 ? color : goldColor, alpha * 0.85)
      .lineBetween(lX, lY, tipX, tipY)
      .lineBetween(tipX, tipY, rX, rY);
  }
}

function sacredOctagonSeal(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  color: number,
  alpha: number,
): void {
  const ix = px(cx);
  const iy = px(cy);
  g.lineStyle(1.5, color, alpha * 0.72).strokeEllipse(ix, iy, px(r * 2.08), px(r * 1.08));
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    OCT_PTS_8[i]!.x = px(ix + Math.cos(a) * r);
    OCT_PTS_8[i]!.y = px(iy + Math.sin(a) * r * 0.52);
  }
  g.lineStyle(2, color, alpha).strokePoints(OCT_PTS_8, true);
  // Bagua 8-trigram rune ticks
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4 + Math.PI / 8;
    const x1 = px(ix + Math.cos(a) * r * 0.66);
    const y1 = px(iy + Math.sin(a) * r * 0.34);
    const x2 = px(ix + Math.cos(a) * r * 0.92);
    const y2 = px(iy + Math.sin(a) * r * 0.48);
    g.lineStyle(1.5, 0xfef08a, alpha * 0.82).lineBetween(x1, y1, x2, y2);
  }
}

function celestialHexagram(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  color: number,
  goldColor: number,
  alpha: number,
): void {
  const ix = px(cx);
  const iy = px(cy);
  g.lineStyle(2, color, alpha * 0.85).strokeEllipse(ix, iy, px(r * 2), px(r * 1.15));
  g.lineStyle(1, goldColor, alpha * 0.7).strokeEllipse(ix, iy, px(r * 1.66), px(r * 0.95));

  // Two counter-rotated triangles forming a 6-pointed celestial hexagram
  for (let tri = 0; tri < 2; tri++) {
    const baseRot = tri === 0 ? rot : -rot + Math.PI / 3;
    for (let i = 0; i < 3; i++) {
      const a = baseRot + (i * Math.PI * 2) / 3;
      TRI_PTS_3[i]!.x = px(ix + Math.cos(a) * r * 0.92);
      TRI_PTS_3[i]!.y = px(iy + Math.sin(a) * r * 0.52);
    }
    g.lineStyle(1.5, tri === 0 ? goldColor : color, alpha * 0.9).strokePoints(TRI_PTS_3, true);
  }
}

function pixelJaggedBolt(
  g: Phaser.GameObjects.Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  color: number,
  alpha: number,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const segs = 4;
  let prevX = px(x1);
  let prevY = px(y1);
  g.lineStyle(2, color, alpha);
  for (let i = 1; i <= segs; i++) {
    const frac = i / segs;
    const jitter = i === segs ? 0 : Math.sin(seed * 3.7 + i * 5.3) * 6;
    const cx = px(x1 + dx * frac + nx * jitter);
    const cy = px(y1 + dy * frac + ny * jitter);
    g.lineBetween(prevX, prevY, cx, cy);
    prevX = cx;
    prevY = cy;
  }
}

/** Crisp pixel-aligned Xianxia spirit sword: split steel faces, gilded crossguard, dark grip & tassel. */
function pixelSword(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  scale: number,
  color: number,
  alpha: number,
): void {
  const c = Math.cos(angle) * scale;
  const s = Math.sin(angle) * scale;
  const drawPoly = (coords: number[], buf: { x: number; y: number }[], fill: number, opacity: number) => {
    for (let i = 0; i < buf.length; i++) {
      const u = coords[i * 2]!;
      const v = coords[i * 2 + 1]!;
      buf[i]!.x = px(x + c * u - s * v);
      buf[i]!.y = px(y + s * u + c * v);
    }
    g.fillStyle(fill, opacity).fillPoints(buf, true);
  };
  drawPoly(SWORD_COORDS_AURA, SWORD_PTS_5, color, alpha * 0.2);
  drawPoly(SWORD_COORDS_TOP, SWORD_PTS_4, 0xf8ffff, alpha);
  drawPoly(SWORD_COORDS_BOT, SWORD_PTS_4, color, alpha);
  drawPoly(SWORD_COORDS_GUARD, SWORD_PTS_5, 0xf6c96a, alpha);
  drawPoly(SWORD_COORDS_GRIP, SWORD_PTS_4, 0x283847, alpha);
  drawPoly(SWORD_COORDS_POMMEL, SWORD_PTS_4, 0xfef08a, alpha);
  const tipX = px(x + c * -17);
  const tipY = px(y + s * -17);
  const tailX = px(x + c * -29 - s * 8);
  const tailY = px(y + s * -29 + c * 8);
  g.lineStyle(2, color, alpha * 0.82).lineBetween(tipX, tipY, tailX, tailY);
}
