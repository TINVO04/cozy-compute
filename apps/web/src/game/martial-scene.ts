import { MartialEffects } from './martial-effects';
import type { Room } from 'colyseus.js';
import {
  MARTIAL_BLOCKERS,
  MARTIAL_HEIGHT,
  MARTIAL_WIDTH,
  MARTIAL_SKILLS,
  type MartialEffect,
  type MartialSnapshot,
} from '@cozy/game-data';
import { WorldScene } from './scenes';
import { net } from './net';
import { useUi } from '../lib/store';
import { paintMartialHall } from './martial-art';
import { COMBAT_PIXEL_FX, preloadPixelFx } from './vfx';

export class MartialScene extends WorldScene {
  private exiting = false;
  private health?: Phaser.GameObjects.Graphics;
  private effects?: MartialEffects;
  private snapshot: MartialSnapshot | null = null;
  constructor() {
    super('martial');
  }
  private isMotionReduced(): boolean {
    return (
      useUi.getState().reducedMotion ||
      (typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
    );
  }
  protected worldSize() {
    return { width: MARTIAL_WIDTH, height: MARTIAL_HEIGHT };
  }
  protected blockers() {
    return MARTIAL_BLOCKERS;
  }
  protected matchesRoom(room: Room) {
    return room.name === 'martial';
  }
  protected buildWorld() {
    this.exiting = false;
    this.snapshot = null;
    this.cameras.main.setBackgroundColor('#1c302f');
    useUi.getState().setZone(null);
    void preloadPixelFx(COMBAT_PIXEL_FX);
    paintMartialHall(this);
    this.health = this.add.graphics().setDepth(4000);
    this.effects = new MartialEffects(this, (sid) => this.layer?.avatars.get(sid));
    const off = net.onRoomMessage<MartialEffect>('martial:effect', (e) => {
      const sid = e.sid ?? e.sessionId;
      const casterContainer = sid ? this.layer?.avatars.get(sid)?.container : undefined;
      this.effects?.play(e, casterContainer);

      if (!this.isMotionReduced()) {
        if (e.phase === 'hit') {
          const heavy = e.skill === 'rain' || e.skill === 'bolt' || e.skill === 'wave' || e.skill === 'guard';
          this.cameras.main.shake(heavy ? 135 : 85, heavy ? 0.0034 : 0.002);
        } else if (e.phase === 'cast') {
          if (e.skill === 'rain') {
            this.cameras.main.shake(160, 0.004);
          } else if (e.skill === 'spin') {
            this.cameras.main.shake(95, 0.0022);
          }
        }
      }

      const skillDef = MARTIAL_SKILLS.find((s) => s.id === e.skill);
      if (e.phase === 'windup' && sid && skillDef) {
        this.layer?.scriptedMove(sid, e, e, skillDef.windup);
      }
      if (e.phase === 'dash' && sid && e.endX !== undefined && e.endY !== undefined) {
        this.layer?.scriptedMove(sid, e, { x: e.endX, y: e.endY }, e.duration ?? 240);
      }
    });
    const offState = net.onRoomMessage<MartialSnapshot>('martial:state', (s) => {
      this.snapshot = s;
    });
    let cleaned = false;
    const teardown = () => {
      if (cleaned) return;
      cleaned = true;
      off();
      offState();
      this.effects = undefined;
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
  }
  protected override onSelfMove(x: number, y: number) {
    if (!this.exiting && y > 654 && x > 420 && x < 540) {
      this.exiting = true;
      void net.goTown('martial');
    }
  }
  private hadHealthBars = false;
  override update(time: number, dt: number) {
    super.update(time, dt);
    const g = this.health;
    if (!g) return;
    const match = this.snapshot?.match;
    if (!match) {
      if (this.hadHealthBars) {
        g.clear();
        this.hadHealthBars = false;
      }
      return;
    }
    g.clear();
    this.hadHealthBars = true;
    // Pulsing golden-jade dueling aura around the Yin-Yang ring (480, 355, r=196) inside existing Graphics
    const reduced = this.isMotionReduced();
    const pulse = reduced ? 0.55 : 0.4 + Math.sin(time * 0.0042) * 0.35;
    g.lineStyle(4, 0x5eead4, 0.14 + pulse * 0.18).strokeEllipse(480, 355, 404, 384);
    g.lineStyle(2, 0xf6ca6b, 0.28 + pulse * 0.32).strokeEllipse(480, 355, 392, 372);
    if (!reduced) {
      const orbit = time * 0.0014;
      for (let i = 0; i < 4; i++) {
        const a = orbit + (i * Math.PI) / 2;
        const ox = 480 + Math.cos(a) * 196;
        const oy = 355 + Math.sin(a) * 186;
        g.fillStyle(i % 2 === 0 ? 0xfce39c : 0x86efdc, 0.72).fillCircle(ox, oy, 3);
      }
    }
    const players = net.room?.state?.players;
    for (const f of this.snapshot?.fighters ?? []) {
      if (f.sid !== match.a && f.sid !== match.b) continue;
      const p = players?.get(f.sid);
      if (!p) continue;
      g.fillStyle(0x242332).fillRect(p.x - 23, p.y - 56, 46, 6);
      g.fillStyle(f.sid === net.room?.sessionId ? 0x86efdc : 0xf5a1c8).fillRect(
        p.x - 22,
        p.y - 55,
        (44 * f.hp) / 100,
        4,
      );
    }
  }
}
