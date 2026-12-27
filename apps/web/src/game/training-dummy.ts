/**
 * The snowman by the tackle shop does not mind being struck. Blows hurt it as they hurt in the cave, so weapons can be
 * compared, but it is only counted here: nobody gains anything by it. It is there as long as Christmas is.
 */
import {
  angleApart,
  CAVE_COMBO,
  CAVE_WEAPONS,
  drawnShot,
  facingAngle,
  getCaveWeapon,
  inTheWay,
  normalizeSwordId,
  passesBack,
  SECRET_POWER,
  soulOfWeapon,
  swordHit,
  TILE,
  type PersonAct,
  type SwordHit,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { facingOf } from './martial-effects';
import type { Avatar, PlayerLayer } from './players';

type Spot = { x: number; y: number };
export const DUMMY_AT: Spot = { x: 30.5 * TILE, y: 21 * TILE };
export const DUMMY_NAME = 'xmas:snowman:dummy';
/** So long after the last blow the count begins anew, and so long it can still be read. */
const RESTS = 4000;
const READS = 9000;

const fist = (power: number): SwordHit => ({
  kind: 'light',
  step: 1,
  lands: [230],
  pace: 400,
  power,
  reach: 62,
  arc: 1.2,
  most: 1,
  shake: 0.6,
});
const FISTS: Partial<Record<PersonAct, SwordHit>> = {
  jab: fist(0.5),
  cross: fist(0.5),
  hook: fist(0.7),
  smash: { ...fist(1.1), kind: 'heavy' },
};
export const blowOf = (sword: string | null | undefined, act: PersonAct): SwordHit | null =>
  sword ? swordHit(normalizeSwordId(sword), act) : (FISTS[act] ?? null);

/** What a blow is worth down in the cave with a weapon fresh from the shelf: no tempering, no gems, no one else's help. */
export function worthOf(sword: string | null | undefined, hit: SwordHit): { damage: number; crit: number } {
  const soul = soulOfWeapon(sword);
  const id = sword ? normalizeSwordId(sword) : null;
  const weapon = CAVE_WEAPONS.find((w) => w.swordItemId === id) ?? getCaveWeapon('training');
  const base = soul
    ? Math.max(soul.least, weapon.damage) * soul.might
    : id
      ? weapon.damage
      : weapon.damage * 0.6;
  return {
    damage: base * hit.power * (hit.kind === 'secret' ? SECRET_POWER : 1),
    crit: weapon.critChance + (soul?.crit ?? 0),
  };
}

/** What a soul adds to its blows, and hears of them. */
export interface Trial {
  /** A blow comes down, whether anybody is there or not. Says how much more it is worth. */
  lands(hit: SwordHit, last: boolean, struck: boolean): number;
  begins(act: PersonAct): void;
  /** It hurt. */
  hurt(hit: SwordHit, damage: number): void;
  /** Each light blow comes once more. */
  echo: { after: number; share: number } | null;
}

export class TrainingDummy {
  /** The snowman of the town itself, while it stands there. */
  private image: Phaser.GameObjects.Image | null = null;
  private readonly chips: Phaser.GameObjects.Graphics;
  private readonly board: Phaser.GameObjects.Text;
  private layer: PlayerLayer | null = null;
  private count = { blows: 0, total: 0, first: 0, last: -Infinity };
  private jolt = { at: -Infinity, side: 1, force: 0 };
  private flying: { x: number; y: number; vx: number; vy: number; at: number; tone: number }[] = [];
  private jolted = false;
  private dazedUntil = 0;
  trial: Trial | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    const { x, y } = DUMMY_AT;
    this.chips = scene.add.graphics().setDepth(y + 2);
    this.board = scene.add
      .text(x, y + 3, '', {
        fontFamily: 'Inter, sans-serif',
        fontSize: '6px',
        fontStyle: 'bold',
        align: 'center',
        color: '#2a2438',
        backgroundColor: 'rgba(255, 252, 245, 0.94)',
        padding: { x: 4, y: 2 },
        lineSpacing: 1,
        resolution: 6,
      })
      .setOrigin(0.5, 0)
      .setDepth(1500)
      .setVisible(false);
  }

  get here(): boolean {
    // Christmas may be switched off while somebody stands in front of it.
    return Boolean(this.image?.active && this.image.visible);
  }

  /** The room may be left and entered again, and brings everybody anew. */
  attach(layer: PlayerLayer | null): void {
    if (layer === this.layer) return;
    this.layer = layer;
    if (!layer) return;
    layer.witness = this.witness;
    layer.goal = (av, reach) => (this.here && this.aimed(av.container, av.dir, reach) ? DUMMY_AT : null);
    layer.turnsTo = (blow) => {
      const { self } = layer;
      if (!self || !this.here) return undefined;
      const act = self.nextAct(blow);
      const hit = act && blowOf(self.appearance.sword, act);
      const [dx, dy] = [DUMMY_AT.x - self.container.x, DUMMY_AT.y - self.container.y];
      return hit && Math.hypot(dx, dy) <= Math.min(420, hit.reach + 24)
        ? facingOf(Math.atan2(dy, dx))
        : undefined;
    };
  }

  /** Whoever faces it aims at it, as they would at a foe. */
  private aimed(from: Spot, dir: number, reach: number): boolean {
    const [dx, dy] = [DUMMY_AT.x - from.x, DUMMY_AT.y - from.y];
    return Math.hypot(dx, dy) <= reach && angleApart(Math.atan2(dy, dx), facingAngle(dir)) <= Math.PI / 3;
  }

  private readonly witness = (av: Avatar, act: PersonAct, charge?: number): void => {
    if (av.isSelf) this.trial?.begins(act);
    const plain = blowOf(av.appearance.sword, act);
    if (!plain) return;
    const hit = charge === undefined ? plain : drawnShot(plain, charge);
    // An arrow is on its way already when it is told.
    const begins = charge === undefined ? 0 : hit.lands[0]!;
    hit.lands.forEach((ms, i) =>
      this.scene.time.delayedCall(Math.max(0, ms - begins), () =>
        this.land(av, hit, i === hit.lands.length - 1),
      ),
    );
    const echo = av.isSelf && hit.kind === 'light' ? this.trial?.echo : null;
    if (echo)
      this.scene.time.delayedCall(hit.lands[0]! + echo.after, () =>
        this.land(av, { ...hit, power: hit.power * echo.share, fills: 0, sticks: 0 }, true, true),
      );
  };

  private land(av: Avatar, hit: SwordHit, last: boolean, echo = false): void {
    if (!av.container.active || !this.here) return;
    const from = { x: av.container.x, y: av.container.y };
    const to = Math.atan2(DUMMY_AT.y - from.y, DUMMY_AT.x - from.x);
    const far = Math.hypot(DUMMY_AT.x - from.x, DUMMY_AT.y - from.y);
    const angle = this.aimed(from, av.dir, Infinity) ? to : facingAngle(av.dir);
    const struck = inTheWay(hit, from, DUMMY_AT, angle);
    const more = av.isSelf && !echo ? (this.trial?.lands(hit, last, struck) ?? 1) : 1;
    if (!struck) return;
    const { sword } = av.appearance;
    const strike = () =>
      this.hurt(av, hit, more * (last && hit.ends ? hit.ends : 1), last && !!(hit.sure || hit.ends), sword);
    if (!hit.flies) return strike();
    this.scene.time.delayedCall((far / hit.flies) * 1000, strike);
    if (hit.returns) this.scene.time.delayedCall(passesBack(hit, far, hit.reach), strike);
  }

  private hurt(
    av: Avatar,
    hit: SwordHit,
    more: number,
    sure: boolean,
    sword: string | null | undefined,
  ): void {
    const { damage, crit } = worthOf(sword, hit);
    const critical = sure || Math.random() < crit;
    const n = damage * more * (critical ? CAVE_COMBO.critMultiplier : 1);
    this.takes(n, {
      critical,
      own: av.isSelf,
      from: av.container,
      force: hit.shake * (hit.kind === 'light' ? 1 : 1.7),
    });
    if (hit.stuns) this.daze(hit.stuns);
    if (av.isSelf) this.trial?.hurt(hit, n);
  }

  daze(ms: number): void {
    this.dazedUntil = Math.max(this.dazedUntil, this.scene.time.now + ms);
  }

  /** Whatever it was, so much of it arrived. */
  takes(
    amount: number,
    { critical = false, own = true, from = DUMMY_AT as Spot, force = 1.5, color = '#fff7ed' } = {},
  ): void {
    if (!this.here) return;
    const n = Math.max(1, Math.round(amount));
    const now = this.scene.time.now;
    const side = from.x > DUMMY_AT.x ? -1 : 1;
    this.jolt = { at: now, side, force: Math.min(3, force) };
    if (!useUi.getState().reducedMotion)
      for (let i = 0; i < 6 + force * 4; i++) {
        const a = -Math.PI / 2 + side * 0.5 + (Math.random() - 0.5) * 2.2;
        const v = 40 + Math.random() * 70 * force;
        this.flying.push({
          x: DUMMY_AT.x + (Math.random() - 0.5) * 16,
          y: DUMMY_AT.y - 14 - Math.random() * 28,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          at: now,
          tone: i % 3 ? 0xffffff : 0xbcd7ef,
        });
      }
    this.floats(n, critical, own, color);
    if (!own) return;
    play(critical ? 'cave_hit' : 'pop');
    if (now - this.count.last > RESTS) this.count = { blows: 0, total: 0, first: now, last: now };
    this.count.blows++;
    this.count.total += n;
    this.count.last = now;
    const { blows, total, first } = this.count;
    // One blow says nothing of how much there is in a second.
    const seconds = Math.max(1, (now - first) / 1000);
    const told = (v: number) => Math.round(v).toLocaleString('vi-VN');
    this.board.setText(`${told(total / seconds)}/giây · tổng ${told(total)} · ${blows} đòn`);
  }

  private floats(n: number, critical: boolean, own: boolean, color: string): void {
    const text = this.scene.add
      .text(DUMMY_AT.x + (Math.random() - 0.5) * 30, DUMMY_AT.y - 50, `−${n}${critical ? ' chí mạng' : ''}`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: critical ? '11px' : '9px',
        fontStyle: 'bold',
        color: critical ? '#fbbf24' : color,
        stroke: '#111827',
        strokeThickness: 2.5,
        resolution: 5,
      })
      .setOrigin(0.5)
      .setDepth(1550)
      .setAlpha(own ? 1 : 0.6);
    this.scene.tweens.add({
      targets: text,
      ...(useUi.getState().reducedMotion ? {} : { y: text.y - 34 }),
      alpha: 0,
      delay: 260,
      duration: 700,
      ease: 'Quad.Out',
      onComplete: () => text.destroy(),
    });
  }

  update(time: number): void {
    if (!this.image?.active)
      this.image = this.scene.children.getByName(DUMMY_NAME) as Phaser.GameObjects.Image | null;
    const { image } = this;
    const calm = useUi.getState().reducedMotion;
    const t = (time - this.jolt.at) / 1000;
    if (image && t < 1) {
      const swing = calm ? 0 : Math.exp(-6 * t) * Math.cos(t * 26) * this.jolt.force;
      image.setRotation(this.jolt.side * 0.13 * swing).setScale(1 + 0.035 * swing, 1 - 0.05 * swing);
      this.jolted = true;
    } else if (image && this.jolted) {
      image.setRotation(0).setScale(1);
      this.jolted = false;
    }
    const g = this.chips.clear();
    this.flying = this.flying.filter((c) => time - c.at < 620);
    for (const c of this.flying) {
      const s = (time - c.at) / 1000;
      g.fillStyle(c.tone, 1 - s / 0.62);
      g.fillRect(Math.round(c.x + c.vx * s), Math.round(c.y + c.vy * s + 210 * s * s), 2, 2);
    }
    if (time < this.dazedUntil)
      for (let i = 0; i < 4; i++) {
        const a = (calm ? 0 : time / 260) + (i * Math.PI) / 2;
        const [x, y] = [DUMMY_AT.x + Math.cos(a) * 15, DUMMY_AT.y - 56 + Math.sin(a) * 5];
        g.fillStyle(0xfde047, 1)
          .fillRect(x - 2.5, y - 0.75, 5, 1.5)
          .fillRect(x - 0.75, y - 2.5, 1.5, 5);
      }
    const { self } = this.layer ?? {};
    const near = self && Math.hypot(self.container.x - DUMMY_AT.x, self.container.y - DUMMY_AT.y) < 150;
    const counted = time - this.count.last < READS;
    if (!counted && near) this.board.setText('Đánh thử vào đây');
    this.board.setVisible(Boolean(this.here && (counted || near)));
  }

  destroy(): void {
    if (this.layer?.witness === this.witness)
      this.layer.witness = this.layer.turnsTo = this.layer.goal = null;
    for (const o of [this.chips, this.board]) o.destroy();
  }
}
