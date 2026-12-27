import {
  clearWay,
  ENTRANCE_MS,
  POISE,
  WRATH,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveThing,
  type CaveWrathView,
  wrathRules,
} from '@cozy/game-data';
import type { Spot } from './cave-tricks.js';

export interface WrathHost {
  readonly layout: CaveFloorLayout;
  readonly enemies: CaveEnemy[];
  readonly things: readonly CaveThing[];
  readonly region: number;
  /** How deep in the Abyss. */
  readonly depth: number;
  /** For how many of them its smaller blow is meant at once. */
  readonly aims: number;
  /** Whether the hall is under water, or worse. */
  readonly flooded: boolean;
  readonly everyone: readonly Spot[];
  rng(): number;
  effect(effect: CaveEffect): void;
  /** Takes a share of somebody's full health. */
  strike(who: Spot, share: number, label: string, color: number): void;
  /** Something comes down on a place after a while, seen by all beforehand. */
  fall(at: Spot, radius: number, damage: number, delay: number, label: string, color: number): void;
  stun(foe: CaveEnemy, until: number): void;
  spots(count: number): Spot[];
}

const COLORS = [0x2dd4bf, 0xf59e0b, 0xa3e635, 0x7dd3fc, 0xf97316, 0xc084fc] as const;
const MIDDLE = { x: 604, y: 408 };
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** The great blow of a guardian over its whole hall, and the smaller one it strikes in between. */
export class CaveWrath {
  view: CaveWrathView | null = null;
  /** How many of its great blows have come. */
  private spent = 0;
  private nextTrick = 0;
  /** How far the ring has run, and whom it has passed. */
  private ran = 0;
  private passed = new Set<Spot>();

  constructor(private readonly host: WrathHost) {}

  enter(now: number) {
    this.view = null;
    this.spent = 0;
    this.nextTrick = now + ENTRANCE_MS + 6000;
  }
  /** Nobody is there to see it: whatever was to come, comes so much later. */
  hold(ms: number) {
    this.nextTrick += ms;
    if (this.view)
      this.view = {
        ...this.view,
        from: this.view.from + ms,
        strikeAt: this.view.strikeAt + ms,
        until: this.view.until + ms,
      };
  }

  private get rules() {
    return wrathRules(this.host.region, this.host.depth);
  }
  private get color() {
    return COLORS[this.host.region - 1]!;
  }

  /** Whether the guardian has its hands full with it. */
  get busy(): boolean {
    return this.view !== null;
  }

  update(now: number, ms: number): boolean {
    const boss = this.host.enemies.find((e) => e.isBoss && e.keeper);
    if (!boss) return false;
    if (boss.hp <= 0) {
      const was = this.view !== null;
      this.view = null;
      return was;
    }
    if (this.view) return this.goOn(boss, now, ms);
    const { at, parts } = this.rules;
    const due = at.filter((share) => boss.hp <= boss.maxHp * share).length;
    // Whoever has brought it down, or lived through the last one, gets their time with it first.
    const helpless = now < Math.max(boss.downUntil ?? 0, boss.openUntil ?? 0);
    if (due > this.spent && !boss.hidden && !helpless && !this.host.flooded) {
      this.spent = due;
      this.begin(boss, 0, now);
      return parts.length > 0;
    }
    if (
      now >= this.nextTrick &&
      !boss.hidden &&
      boss.windup <= 0 &&
      !(boss.recoverUntil && now < boss.recoverUntil)
    ) {
      this.nextTrick =
        now + this.rules.trick.everyMs * (this.host.depth >= 5 && boss.hp <= boss.maxHp * 0.35 ? 0.5 : 1);
      this.trick(boss);
    }
    return false;
  }

  private begin(boss: CaveEnemy, part: number, now: number) {
    const { host } = this;
    const { parts, name, hints } = this.rules;
    const mode = parts[part];
    if (!mode) return;
    if (part === 0) {
      // It gathers itself in the middle of the hall, where everybody sees it.
      host.effect({
        kind: 'enemy_blink',
        ...MIDDLE,
        fromX: boss.x,
        fromY: boss.y,
        color: this.color,
      });
      Object.assign(boss, MIDDLE);
    }
    Object.assign(boss, {
      windup: 0,
      windupDuration: undefined,
      skillLabel: undefined,
      recoverUntil: undefined,
    });
    const strikeAt = now + (part ? WRATH.nextMs : WRATH.warnMs);
    this.ran = 0;
    this.passed.clear();
    this.view = {
      name,
      hint: hints[part]!,
      mode,
      ...MIDDLE,
      from: now,
      strikeAt,
      until: strikeAt + (mode === 'wave' ? (WRATH.waveEnds / WRATH.waveSpeed) * 1000 : 350),
      safe: mode === 'slabs' ? this.havens() : [],
      part: part + 1,
      parts: parts.length,
    };
  }

  /** Bright places, one of them within reach of everybody. */
  private havens(): CaveWrathView['safe'] {
    const { host } = this;
    const all = host.spots(12).filter((s) => apart(s, MIDDLE) > 130);
    const out: Spot[] = [];
    for (const p of host.everyone) {
      const near = all.filter(
        (s) => apart(s, p) > 110 && apart(s, p) < 300 && out.every((o) => apart(o, s) > 190),
      );
      const one = near[Math.floor(host.rng() * near.length)];
      if (one && out.length < 3) out.push(one);
    }
    for (const s of all) if (out.length < 3 && out.every((o) => apart(o, s) > 230)) out.push(s);
    return out.map(({ x, y }) => ({ x, y, r: WRATH.safeRadius }));
  }

  /** Rock, or a pane of ice, between the middle and somebody. */
  private sheltered(p: Spot): boolean {
    const far = apart(MIDDLE, p);
    const angle = Math.atan2(p.y - MIDDLE.y, p.x - MIDDLE.x);
    // From all of them, or half a step to the side would already be death.
    if (
      [-14, 0, 14].some((off) => {
        const at = { x: p.x + Math.sin(angle) * off, y: p.y - Math.cos(angle) * off };
        const a = Math.atan2(at.y - MIDDLE.y, at.x - MIDDLE.x);
        return clearWay(MIDDLE, a, far, this.host.layout.blockers) < far - 14;
      })
    )
      return true;
    return this.host.things.some((t) => {
      if (t.kind !== 'mirror' || t.hp <= 0) return false;
      const along = (t.x - MIDDLE.x) * Math.cos(angle) + (t.y - MIDDLE.y) * Math.sin(angle);
      const off = Math.abs(-(t.x - MIDDLE.x) * Math.sin(angle) + (t.y - MIDDLE.y) * Math.cos(angle));
      return along > 0 && along < far - 8 && off < 44;
    });
  }

  private goOn(boss: CaveEnemy, now: number, ms: number): boolean {
    const { host, rules } = this;
    const view = this.view!;
    if (now < view.strikeAt) return false;
    const hit = (p: Spot) => host.strike(p, rules.hurts, rules.name, this.color);
    if (this.ran === 0) host.effect({ kind: 'wrath', ...MIDDLE, mode: view.mode, color: this.color });
    if (view.mode === 'wave') {
      const before = this.ran;
      this.ran = before + (WRATH.waveSpeed * ms) / 1000;
      for (const p of host.everyone) {
        const far = apart(MIDDLE, p);
        if (this.passed.has(p) || far > this.ran || far < before - 12) continue;
        this.passed.add(p);
        if (!this.sheltered(p)) hit(p);
      }
    } else if (this.ran === 0) {
      this.ran = 1;
      for (const p of host.everyone)
        if (view.mode === 'slabs' ? !view.safe.some((s) => apart(s, p) <= s.r) : !this.sheltered(p)) hit(p);
    }
    if (now < view.until) return false;
    if (view.part < view.parts) {
      this.begin(boss, view.part, now);
      return true;
    }
    this.view = null;
    // All of its strength went into it.
    boss.openUntil = now + WRATH.spentMs;
    boss.poise = Math.min(boss.poise ?? POISE.full, POISE.full * 0.6);
    host.stun(boss, now + WRATH.spentMs * 0.75);
    host.effect({ kind: 'ward', x: boss.x, y: boss.y - 40, label: 'KIỆT SỨC!', color: 0xfb923c });
    this.nextTrick = Math.max(this.nextTrick, now + WRATH.spentMs + 4000);
    return true;
  }

  /** The smaller blow: places over the hall on which something comes down, each guardian in a pattern of its own. */
  private trick(boss: CaveEnemy) {
    const { host } = this;
    const { name } = this.rules.trick;
    const damage = Math.max(4, Math.round((boss.damage ?? 12) * 0.55));
    const all = [...host.everyone];
    const meant = Array.from({ length: Math.min(all.length, host.aims) }, () =>
      all.splice(Math.floor(host.rng() * all.length), 1),
    ).flat();
    if (!meant.length) return;
    const fall = (x: number, y: number, r: number, delay: number) => {
      if (x > 90 && x < 1190 && y > 120 && y < 704) host.fall({ x, y }, r, damage, delay, name, this.color);
    };
    boss.skillLabel = undefined;
    host.effect({
      kind: 'ward',
      x: boss.x,
      y: boss.y - 40,
      label: `${name.toLocaleUpperCase('vi-VN')}!`,
      color: this.color,
    });
    for (const p of meant) this.fallOn(p, boss, fall);
  }
  private fallOn(p: Spot, boss: CaveEnemy, fall: (x: number, y: number, r: number, delay: number) => void) {
    const { host } = this;
    const angle = Math.atan2(p.y - boss.y, p.x - boss.x);
    switch (host.region) {
      case 1:
        for (let i = 0; i < 7; i++)
          fall(p.x + (host.rng() - 0.5) * 460, p.y + (host.rng() - 0.5) * 320, 56, 1000 + i * 130);
        break;
      case 2:
        // Rocks come down in a row, one after the other, towards whoever is meant.
        for (let i = 1; i <= 7; i++) {
          fall(boss.x + Math.cos(angle) * i * 92, boss.y + Math.sin(angle) * i * 92, 54, 800 + i * 170);
        }
        break;
      case 3:
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + host.rng();
          fall(p.x + Math.cos(a) * 130, p.y + Math.sin(a) * 100, 58, 1300);
        }
        break;
      case 4: {
        // A ring of ice closes in, but for one gap.
        const gap = Math.floor(host.rng() * 9);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          if (i !== gap && i !== (gap + 1) % 9)
            fall(p.x + Math.cos(a) * 118, p.y + Math.sin(a) * 92, 50, 1100);
        }
        fall(p.x, p.y, 60, 1900);
        break;
      }
      case 5:
        for (let i = 0; i < 6; i++) {
          const x = p.x - 300 + i * 120;
          for (const dy of [-120, 0, 120]) fall(x, p.y + dy + (i % 2 ? 60 : 0), 46, 900 + i * 160);
        }
        break;
      default:
        for (let i = 0; i < Math.ceil(9 / host.aims); i++)
          fall(130 + host.rng() * 1020, 150 + host.rng() * 520, 62, 1000 + (i % 4) * 260);
        fall(p.x, p.y, 62, 1100);
    }
  }
}
