import {
  ALTAR,
  CAVE_HEIGHT,
  CAVE_WIDTH,
  clearWay,
  WRATH,
  type CaveBossVariant,
  type CaveEffect,
  type CaveFloorLayout,
  type CavePuzzleView,
  type CaveSnapshot,
  type CaveThing,
  type CaveWrathView,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { spawnPixelFx, type PixelFxName } from './vfx';

type Spot = { x: number; y: number };
/** How somebody is shown while they make their entrance, on top of where and how large they are. */
export interface Pose {
  rise: number;
  wide: number;
  tall: number;
  alpha: number;
}
/** The floor between the walls. */
const HALL = { x: 64, y: 96, w: CAVE_WIDTH - 128, h: CAVE_HEIGHT - 168 };
/** How each guardian comes and goes: what bursts around it. */
const SHOW: Record<CaveBossVariant, { fx: PixelFxName; tint: number; from: 'above' | 'below' | 'rift' }> = {
  moss: { fx: 'splash', tint: 0x5eead4, from: 'above' },
  amber: { fx: 'heavy-landing', tint: 0xfbbf24, from: 'below' },
  spore: { fx: 'acid-splash', tint: 0xd946ef, from: 'below' },
  frost: { fx: 'frost-nova', tint: 0x7dd3fc, from: 'rift' },
  magma: { fx: 'fire-ring', tint: 0xf97316, from: 'below' },
  void: { fx: 'shadow-rift', tint: 0xc084fc, from: 'rift' },
};

/** What belongs to the great halls and the vaults: how a guardian enters and falls, its great blow, and the riddles. */
export class CaveHall {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly light: Phaser.GameObjects.Graphics;
  private drew = false;
  private readonly loose = new Set<{ destroy(): void }>();
  /** The dark that the guardian that sees all leaves behind rock, worked out once for each blow. */
  private shade: { at: number; cells: { x: number; y: number }[] } | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    this.floor = scene.add.graphics().setDepth(-4);
    this.light = scene.add.graphics().setDepth(900);
  }

  update(state: CaveSnapshot, layout: CaveFloorLayout, now: number, time: number, reduced: boolean) {
    const { trip } = state;
    const wrath = trip?.wrath && now < trip.wrath.until ? trip.wrath : null;
    const puzzle = trip?.puzzle?.beam ? trip.puzzle : null;
    const steps = trip?.puzzle?.until ? trip.puzzle : null;
    const altar = trip?.altar;
    if (this.drew) {
      this.floor.clear();
      this.light.clear();
    }
    this.drew = Boolean(wrath || puzzle || steps || altar);
    if (wrath) this.drawWrath(wrath, layout, trip!.things, now, time, reduced);
    else this.shade = null;
    if (puzzle) this.drawBeam(puzzle, time, reduced);
    if (steps) this.drawSteps(steps, trip!.things, now);
    if (altar) this.drawAltar(altar, time, reduced);
  }

  /** How long the plates that shine still wait: a ring that closes round each. */
  private drawSteps({ until = 0 }: CavePuzzleView, things: readonly CaveThing[], now: number) {
    const left = Math.max(0, Math.min(1, (until - now) / 3000));
    for (const { kind, lit, x, y } of things)
      if (kind === 'plate' && lit)
        this.floor
          .lineStyle(4, left < 0.35 ? 0xf87171 : 0x5eead4, 0.95)
          .strokeEllipse(x, y, 112 + 90 * left, 78 + 62 * left);
  }

  /** The seal: a ring of signs that lights up piece by piece while somebody stands in it. */
  private drawAltar(altar: { x: number; y: number; done: number }, time: number, reduced: boolean) {
    const { x, y, done } = altar;
    const g = this.floor;
    const [wide, high] = [ALTAR.radius * 2, ALTAR.radius * 1.24];
    const beat = reduced ? 0.5 : 0.5 + Math.sin(time / 320) * 0.5;
    g.fillStyle(0x042f2e, 0.5).fillEllipse(x, y, wide, high);
    g.fillStyle(0x2dd4bf, 0.16 + 0.26 * done).fillEllipse(x, y, wide * done, high * done);
    g.lineStyle(9, 0x0b1120, 0.9).strokeEllipse(x, y, wide, high);
    g.lineStyle(3, 0x5eead4, 0.5 + 0.35 * beat).strokeEllipse(x, y, wide, high);
    g.lineStyle(2, 0x5eead4, 0.45).strokeEllipse(x, y, wide * 0.62, high * 0.62);
    const COUNT = 24;
    for (let i = 0; i < COUNT; i++) {
      const a = -Math.PI / 2 + (i / COUNT) * Math.PI * 2;
      const lit = i / COUNT < done;
      const [px, py] = [x + (Math.cos(a) * wide) / 2, y + (Math.sin(a) * high) / 2];
      g.fillStyle(lit ? 0xfef08a : 0x334155, 1).fillCircle(px, py, lit ? 6.5 : 4.5);
      if (lit) g.fillStyle(0xffffff, 0.95).fillCircle(px, py - 1, 2.5);
    }
  }

  // ---------------------------------------------------------------- the great blow

  private drawWrath(
    w: CaveWrathView,
    layout: CaveFloorLayout,
    things: readonly CaveThing[],
    now: number,
    time: number,
    reduced: boolean,
  ) {
    const share = Math.max(0, Math.min(1, (now - w.from) / (w.strikeAt - w.from)));
    const struck = now >= w.strikeAt;
    const beat = reduced ? 0.5 : 0.5 + Math.sin(time / (150 - share * 90)) * 0.5;
    const danger = struck ? 0.5 : 0.12 + share * 0.2 + beat * 0.05;
    const { floor, light } = this;
    if (w.mode === 'wave') {
      if (!struck) {
        // It draws breath: rings run inward.
        for (let i = 0; i < 3; i++) {
          const r = 420 * (1 - ((share * 2 + i / 3) % 1));
          floor.lineStyle(3, 0xf87171, 0.25 + share * 0.4).strokeCircle(w.x, w.y, r);
        }
        floor.fillStyle(0xef4444, danger * 0.6).fillCircle(w.x, w.y, 60 + share * 70);
        this.shadows(layout, w, floor, 0x4ade80, 0.2 + beat * 0.14);
        return;
      }
      this.shadows(layout, w, floor, 0x4ade80, 0.3);
      const r = ((now - w.strikeAt) / 1000) * WRATH.waveSpeed;
      for (const [off, width, color, alpha] of [
        [-26, 26, 0x0ea5e9, 0.25],
        [-10, 16, 0x2dd4bf, 0.55],
        [0, 7, 0xffffff, 0.95],
      ] as const)
        light.lineStyle(width, color, alpha).strokeCircle(w.x, w.y, Math.max(2, r + off));
      return;
    }
    // All the floor is death, but for what is left bright.
    floor
      .fillStyle(w.mode === 'shade' ? 0x2563eb : 0xdc2626, danger)
      .fillRect(HALL.x, HALL.y, HALL.w, HALL.h);
    if (w.mode === 'slabs') {
      for (const s of w.safe) {
        floor.fillStyle(0x052e16, 0.55).fillCircle(s.x, s.y, s.r);
        floor.fillStyle(0x4ade80, 0.3 + beat * 0.2).fillCircle(s.x, s.y, s.r);
        light.lineStyle(4, 0xbbf7d0, 0.95).strokeCircle(s.x, s.y, s.r);
        // The time that is left, round the rim.
        light
          .lineStyle(7, 0xfde047, 0.95)
          .beginPath()
          .arc(s.x, s.y, s.r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - share))
          .strokePath();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const far = s.r + 32 - (reduced ? 0 : beat * 10);
          const [x, y] = [s.x + Math.cos(a) * far, s.y + Math.sin(a) * far];
          light
            .fillStyle(0xbbf7d0, 0.95)
            .fillTriangle(
              x - Math.cos(a) * 14,
              y - Math.sin(a) * 14,
              x + Math.cos(a + 1.6) * 9,
              y + Math.sin(a + 1.6) * 9,
              x + Math.cos(a - 1.6) * 9,
              y + Math.sin(a - 1.6) * 9,
            );
        }
      }
      return;
    }
    this.shadows(layout, w, floor, 0x4ade80, 0.4 + beat * 0.2, things);
    // The eye, and the time it takes to open.
    light.lineStyle(5, 0xe0f2fe, 0.9).strokeEllipse(w.x, w.y - 80, 120, 52);
    light.fillStyle(0xe0f2fe, 0.9).fillEllipse(w.x, w.y - 80, 26 + share * 30, 44 * share + 4);
    if (!reduced)
      for (let i = 0; i < 26; i++) {
        const drift = (time * (0.2 + (i % 5) * 0.05) + i * 173) % (HALL.w + 80);
        light
          .fillStyle(0xffffff, 0.5)
          .fillRect(HALL.x + drift, HALL.y + ((i * 97 + time * 0.09) % HALL.h), 8, 2);
      }
  }

  /** The floor that rock keeps out of sight of the middle, cell by cell, just as the room works it out. */
  private shadows(
    layout: CaveFloorLayout,
    from: CaveWrathView,
    g: Phaser.GameObjects.Graphics,
    color: number,
    alpha: number,
    things: readonly CaveThing[] = [],
  ) {
    const size = 22;
    if (this.shade?.at !== from.from) {
      const cells: Spot[] = [];
      const panes = things.filter((t) => t.kind === 'mirror' && t.hp > 0);
      for (let y = HALL.y + size / 2; y < HALL.y + HALL.h; y += size)
        for (let x = HALL.x + size / 2; x < HALL.x + HALL.w; x += size) {
          const [dx, dy] = [x - from.x, y - from.y];
          const [far, a] = [Math.hypot(dx, dy), Math.atan2(dy, dx)];
          if (far < 60) continue;
          const behind =
            clearWay(from, a, far, layout.blockers) < far - 14 ||
            panes.some((t) => {
              const along = (t.x - from.x) * Math.cos(a) + (t.y - from.y) * Math.sin(a);
              const off = Math.abs(-(t.x - from.x) * Math.sin(a) + (t.y - from.y) * Math.cos(a));
              return along > 0 && along < far - 8 && off < 44;
            });
          if (behind) cells.push({ x, y });
        }
      this.shade = { at: from.from, cells };
    }
    g.fillStyle(color, alpha);
    for (const { x, y } of this.shade.cells) g.fillRect(x - size / 2, y - size / 2, size, size);
  }

  // ---------------------------------------------------------------- light and mirrors

  private drawBeam({ beam, lamp, goal, solved }: CavePuzzleView, time: number, reduced: boolean) {
    const { floor, light } = this;
    if (lamp) {
      floor.fillStyle(0x78350f, 1).fillCircle(lamp.x - 14, lamp.y, 24);
      floor.fillStyle(0xfbbf24, 1).fillCircle(lamp.x - 14, lamp.y, 17);
      floor.fillStyle(0xffffff, 1).fillCircle(lamp.x - 14, lamp.y, 8);
    }
    if (goal) {
      const beat = reduced ? 0.5 : 0.5 + Math.sin(time / 260) * 0.5;
      const color = solved ? 0xfde047 : 0x818cf8;
      floor.fillStyle(0x1e1b4b, 1).fillCircle(goal.x, goal.y, 30);
      floor.lineStyle(3, color, 0.7 + beat * 0.3).strokeCircle(goal.x, goal.y, 30);
      floor
        .fillStyle(color, 1)
        .fillTriangle(goal.x, goal.y - 20, goal.x + 15, goal.y, goal.x - 15, goal.y)
        .fillTriangle(goal.x, goal.y + 20, goal.x + 15, goal.y, goal.x - 15, goal.y);
      floor
        .fillStyle(0xffffff, 0.8)
        .fillTriangle(goal.x, goal.y - 20, goal.x - 15, goal.y, goal.x - 3, goal.y);
    }
    const way = beam!;
    const flicker = reduced ? 0 : Math.sin(time / 60) * 1.5;
    for (const [width, color, alpha] of [
      [18 + flicker, solved ? 0xfacc15 : 0xf59e0b, 0.25],
      [9, 0xfde047, 0.7],
      [3, 0xffffff, 1],
    ] as const) {
      light.lineStyle(width, color, alpha).beginPath().moveTo(way[0]!.x, way[0]!.y);
      for (const p of way.slice(1)) light.lineTo(p.x, p.y);
      light.strokePath();
    }
  }

  // ---------------------------------------------------------------- coming and going

  private keep<T extends { destroy(): void }>(thing: T): T {
    this.loose.add(thing);
    return thing;
  }
  /** Counts the rooms: whatever was still to come in the last one is not shown in the next. */
  private room = 0;
  /** Later, if it is still the same room by then. */
  private inThisRoom(run: () => void): () => void {
    const { room } = this;
    return () => {
      if (this.room === room && this.scene.sys.isActive()) run();
    };
  }
  private drop(thing: { destroy(): void }) {
    if (this.loose.delete(thing)) thing.destroy();
  }

  /** The guardian comes into its hall, each in its own way. What is given back says how it looks meanwhile. */
  enter(at: Spot, variant: CaveBossVariant, reduced: boolean): Pose | null {
    const { scene } = this;
    const { fx, tint, from } = SHOW[variant];
    if (reduced) return null;
    const body: Pose = { rise: 0, wide: 1, tall: 1, alpha: 1 };
    const land = this.inThisRoom(() => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spawnPixelFx(scene, fx, at.x + Math.cos(a) * 92, at.y + Math.sin(a) * 56, {
          tint,
          scale: 0.85,
          depth: at.y + (Math.sin(a) > 0 ? 40 : -10),
        });
      }
      this.ring(at, tint, 300, 700);
    });
    if (from === 'above') {
      body.rise = 460;
      const mark = this.keep(scene.add.ellipse(at.x, at.y, 30, 12, 0x000000, 0.5).setDepth(-3));
      scene.tweens.add({ targets: mark, width: 150, height: 58, duration: 700, delay: 500 });
      scene.tweens.add({
        targets: body,
        rise: 0,
        duration: 420,
        delay: 780,
        ease: 'Quad.In',
        onComplete: () => {
          this.drop(mark);
          land();
          scene.tweens.add({
            targets: body,
            tall: { from: 0.6, to: 1 },
            wide: { from: 1.3, to: 1 },
            duration: 420,
            ease: 'Back.Out',
          });
        },
      });
    } else if (from === 'below') {
      Object.assign(body, { wide: 1.1, tall: 0.02 });
      for (let i = 0; i < 5; i++)
        scene.time.delayedCall(
          180 + i * 130,
          this.inThisRoom(() => {
            spawnPixelFx(scene, 'heavy-landing', at.x + (i - 2) * 34, at.y + (i % 2) * 16, {
              tint,
              scale: 0.5 + i * 0.08,
              depth: at.y + 30,
            });
          }),
        );
      scene.tweens.add({
        targets: body,
        wide: 1,
        tall: 1,
        duration: 620,
        delay: 820,
        ease: 'Back.Out',
        onStart: land,
      });
    } else {
      body.alpha = 0;
      const tear = this.keep(scene.add.ellipse(at.x, at.y - 60, 6, 190, tint, 0.9).setDepth(at.y - 2));
      const heart = this.keep(scene.add.ellipse(at.x, at.y - 60, 2, 170, 0x0b0320, 1).setDepth(at.y - 1));
      scene.tweens.add({ targets: tear, width: 140, duration: 620, delay: 260, ease: 'Cubic.Out' });
      scene.tweens.add({ targets: heart, width: 118, duration: 620, delay: 260, ease: 'Cubic.Out' });
      scene.tweens.add({ targets: body, alpha: 1, duration: 420, delay: 780, onComplete: land });
      scene.tweens.add({
        targets: [tear, heart],
        width: 0,
        alpha: 0,
        duration: 360,
        delay: 1500,
        onComplete: () => {
          this.drop(tear);
          this.drop(heart);
        },
      });
    }
    return body;
  }

  /** The guardian breaks apart: light through the cracks, a pillar of it, and the pieces drift away. */
  fall(e: CaveEffect, body: Phaser.GameObjects.Sprite | null, reduced: boolean) {
    const { scene } = this;
    const tint = e.color ?? 0xfde047;
    const at = { x: e.x, y: e.y };
    if (reduced) return;
    const pillar = this.keep(scene.add.graphics().setDepth(e.y + 20));
    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 2100,
      onUpdate: (t) => {
        if (!pillar.active) return;
        const v = t.getValue() ?? 0;
        const open = Math.min(1, v / 0.55);
        const gone = v > 0.7 ? 1 - (v - 0.7) / 0.3 : 1;
        pillar.clear();
        for (const [w, color, a] of [
          [110, tint, 0.16],
          [64, tint, 0.3],
          [22, 0xffffff, 0.7],
        ] as const)
          pillar
            .fillStyle(color, a * gone * open)
            .fillRect(e.x - (w * open) / 2, HALL.y - 90, w * open, e.y - HALL.y + 96);
        // Rays out of the cracks, more of them as it goes.
        for (let i = 0; i < 12 * open; i++) {
          const a = i * 2.4 + v * 0.8;
          const far = (110 + ((i * 53) % 130)) * open;
          pillar
            .fillStyle(i % 2 ? 0xffffff : tint, 0.3 * gone)
            .fillTriangle(
              e.x,
              e.y - 50,
              e.x + Math.cos(a) * far,
              e.y - 50 + Math.sin(a) * far * 0.7,
              e.x + Math.cos(a + 0.12) * far,
              e.y - 50 + Math.sin(a + 0.12) * far * 0.7,
            );
        }
      },
      onComplete: () => this.drop(pillar),
    });
    for (let i = 0; i < 9; i++)
      scene.time.delayedCall(
        i * 170,
        this.inThisRoom(() => {
          const a = i * 2.2;
          spawnPixelFx(
            scene,
            i % 3 === 2 ? 'dark-explosion' : 'hit-spark',
            e.x + Math.cos(a) * 44,
            e.y - 46 + Math.sin(a) * 36,
            {
              tint,
              scale: 0.55 + (i % 3) * 0.15,
              depth: e.y + 60,
            },
          );
        }),
      );
    if (body) {
      body.setTint(0xffffff);
      scene.tweens.add({
        targets: body,
        alpha: 0,
        scaleY: body.scaleY * 1.18,
        y: body.y - 26,
        duration: 900,
        delay: 1150,
      });
    }
    scene.time.delayedCall(
      1250,
      this.inThisRoom(() => {
        this.ring(at, tint, 640, 900);
        spawnPixelFx(scene, 'sunburst', e.x, e.y - 50, {
          durationMs: 900,
          scale: 1.5,
          tint,
          depth: e.y + 70,
        });
        this.shards(at, tint);
      }),
    );
  }

  /** The great blow comes down. */
  wrath(e: CaveEffect, reduced: boolean) {
    const { scene } = this;
    if (reduced || e.mode === 'wave') return;
    const color = e.color ?? 0xffffff;
    const flash = this.keep(scene.add.rectangle(640, 400, 1160, 640, color, 0.4).setDepth(880));
    scene.tweens.add({ targets: flash, alpha: 0, duration: 480, onComplete: () => this.drop(flash) });
    const fx: PixelFxName = e.mode === 'shade' ? 'frost-nova' : 'heavy-landing';
    for (let i = 0; i < 16; i++)
      spawnPixelFx(scene, fx, 130 + ((i * 271) % 1030), 150 + ((i * 149) % 540), {
        tint: color,
        scale: 0.8,
        depth: 870,
      });
  }

  private ring(at: Spot, color: number, far: number, ms: number) {
    const g = this.keep(this.scene.add.graphics().setDepth(at.y + 50));
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: ms,
      ease: 'Cubic.Out',
      onUpdate: (t) => {
        if (!g.active) return;
        const v = t.getValue() ?? 0;
        g.clear()
          .lineStyle(10 * (1 - v) + 1, color, 1 - v)
          .strokeEllipse(at.x, at.y, far * v * 2, far * v * 1.2)
          .lineStyle(3, 0xffffff, 1 - v)
          .strokeEllipse(at.x, at.y, far * v * 1.7, far * v);
      },
      onComplete: () => this.drop(g),
    });
  }
  private shards(at: Spot, color: number) {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const far = 90 + ((i * 47) % 150);
      const size = 5 + (i % 4) * 3;
      const bit = this.keep(
        this.scene.add
          .rectangle(at.x, at.y - 50, size, size, i % 3 ? color : 0xffffff)
          .setDepth(at.y + 80)
          .setAngle(i * 30),
      );
      this.scene.tweens.add({
        targets: bit,
        x: at.x + Math.cos(a) * far,
        y: { value: at.y - 50 + Math.sin(a) * far * 0.6 - 60, ease: 'Cubic.Out' },
        angle: i * 30 + 260,
        alpha: 0,
        duration: 900 + (i % 5) * 130,
        onComplete: () => this.drop(bit),
      });
    }
  }

  reset() {
    this.room++;
    for (const thing of this.loose) {
      this.scene.tweens?.killTweensOf?.(thing);
      thing.destroy();
    }
    this.loose.clear();
    this.shade = null;
    this.floor.clear();
    this.light.clear();
  }
  destroy() {
    this.reset();
    this.floor.destroy();
    this.light.destroy();
  }
}
