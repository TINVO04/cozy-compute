import {
  artHaste,
  artPower,
  CAVE_BLOCKERS,
  CAVE_HEIGHT,
  CAVE_WIDTH,
  MARTIAL_DASH_DISTANCE,
  MARTIAL_DASH_MS,
  MARTIAL_SKILLS,
  RAIN_RADIUS,
  clearWay,
  isWalkable,
  martialAim,
  martialDashHits,
  martialHits,
  type ArtSkill,
  type CaveArts,
  type CaveEnemy,
  type FormSide,
  type MartialEffect,
  type Rect,
} from '@cozy/game-data';

type Spot = { x: number; y: number };
type Position = Spot & { dir: number; connected: boolean };
type Cast = MartialEffect & { skill: ArtSkill; at: number; form?: FormSide };
type Skill = Extract<(typeof MARTIAL_SKILLS)[number], { id: ArtSkill }>;

const GUARD_MS = { plain: 1600, long: 3000 } as const;
/** What a technique still does after it has come down, and how much of it. */
const PULSE = { rain: { times: 2, everyMs: 650, share: 0.5 }, spin: { times: 1, everyMs: 450, share: 0.6 } };
/** Half the width of the swords when they fan out. */
const FAN = { half: 0.55, reach: 250 };

export interface CaveCombatStartOpts {
  /** What is left of the time a technique takes to come back. */
  haste?: number;
  enemies?: readonly CaveEnemy[];
  /** Where somebody is running to, if they are. */
  heading?: number | null;
  onStepStart?: (now: number) => void;
}

export interface CaveCombatUpdateOpts {
  blockers?: Rect[];
  /** Inner energy that comes by itself in a second. */
  trickle?: number;
  /** What stands about in the room feels a technique as well. */
  touch?: (reaches: (at: Spot) => boolean) => void;
  /** Wears down the stand of a great one. */
  batter?: (foe: CaveEnemy, amount: number) => void;
  onStepDash?: (from: Spot, to: Spot, now: number) => void;
}

/** The techniques of the dojo in the cave. Only the authoritative room can supply ownership, targets and strength. */
export class CaveCombat {
  set: ArtSkill[] = [];
  form: CaveArts['form'] = {};
  /** How good each of them is. */
  known: CaveArts['known'] = {};
  energy = 100;
  cooldowns: Partial<Record<ArtSkill, number>> = {};
  guardUntil = 0;
  private cast: Cast | null = null;
  private pulses: { at: number; cast: Cast; share: number }[] = [];
  private dash: { cast: Cast; from: Spot; to: Spot; elapsed: number; ms: number; hit: Set<string> } | null =
    null;

  constructor(private emit: (e: MartialEffect) => void) {}

  get busy() {
    return !!this.cast || !!this.dash;
  }
  /** On the way somewhere the player does not steer. */
  get dashing() {
    return !!this.dash;
  }

  get casting() {
    return this.cast?.skill ?? this.dash?.cast.skill ?? null;
  }

  isGuarding(now: number): boolean {
    return now < this.guardUntil;
  }

  cancel() {
    this.cancelCast();
    this.pulses = [];
    this.guardUntil = 0;
  }

  /** Cancels an active skill windup or dash (e.g., reactive Shift dodge) without stripping Guard shield. */
  cancelCast() {
    this.cast = null;
    this.dash = null;
  }

  /** At the start of an expedition nothing has to be waited for. */
  fresh(energy: number) {
    this.energy = energy;
    this.cooldowns = {};
  }
  /** How long until a technique may be used again; Infinity for one that was not taken along. */
  wait(id: string, now: number): number {
    const skill = this.set.find((s) => s === id);
    return skill ? Math.max(0, (this.cooldowns[skill] ?? 0) - now) : Infinity;
  }
  /** Shortens what is still to be waited for. */
  hurry(share: number, now: number) {
    for (const id of this.set) {
      const left = this.wait(id, now);
      if (left) this.cooldowns[id] = now + Math.round(left * (1 - share));
    }
  }

  /** Which way a technique goes and, for a rain of swords, how far. */
  private aim(move: Skill, p: Position, opts?: CaveCombatStartOpts): { angle: number; far?: number } {
    const facing = opts?.heading ?? [Math.PI / 2, Math.PI, 0, -Math.PI / 2][p.dir] ?? 0;
    if (move.id === 'step') return { angle: facing };
    const foes = (opts?.enemies ?? []).filter((e) => e.hp > 0);
    const foe = move.range ? martialAim(p, facing, foes, move.range) : null;
    if (!foe) return { angle: facing, ...(move.id === 'rain' ? { far: 116 } : {}) };
    if (move.id !== 'rain') return { angle: Math.atan2(foe.y - p.y, foe.x - p.x) };
    // Where most of them are; the nearest when it makes no difference.
    const crowd = (at: Spot) => foes.filter((e) => Math.hypot(e.x - at.x, e.y - at.y) <= RAIN_RADIUS).length;
    const at = foes
      .filter((e) => Math.hypot(e.x - p.x, e.y - p.y) <= move.range)
      .reduce((best, e) => (crowd(e) > crowd(best) ? e : best), foe);
    return { angle: Math.atan2(at.y - p.y, at.x - p.x), far: Math.round(Math.hypot(at.x - p.x, at.y - p.y)) };
  }

  start(id: string, p: Position, sid: string, now: number, opts?: CaveCombatStartOpts) {
    const move = MARTIAL_SKILLS.find((s): s is Skill => s.id === id && s.id !== 'slash');
    if (!p.connected || !move || this.busy || this.wait(id, now) > 0 || this.energy < move.energy)
      return false;
    this.energy -= move.energy;
    const level = this.known[move.id] ?? 1;
    this.cooldowns[move.id] = now + Math.round(move.cooldown * artHaste(level) * (opts?.haste ?? 1));
    const form = this.form[move.id];
    const effect: Cast = {
      skill: move.id,
      sid,
      phase: 'windup',
      x: p.x,
      y: p.y,
      ...this.aim(move, p, opts),
      at: now + move.windup,
      ...(form ? { form } : {}),
    };
    if (move.id === 'guard') {
      this.guardUntil = now + Math.round((form === 'b' ? GUARD_MS.long : GUARD_MS.plain) * artPower(level));
      this.emit({ ...effect, phase: 'cast', duration: this.guardUntil - now });
    } else {
      this.cast = effect;
      if (move.id === 'step') opts?.onStepStart?.(now);
      this.emit(effect);
    }
    return true;
  }

  /** `strength` is what the weapon in hand does in a second of plain blows. */
  update(
    p: Position,
    enemies: CaveEnemy[],
    strength: number,
    now: number,
    dt: number,
    hit: (e: CaveEnemy, n: number) => void,
    heal: (n: number, form?: FormSide) => number,
    opts?: CaveCombatUpdateOpts,
  ) {
    if (!p.connected) {
      this.cancel();
      return;
    }
    const blockers = opts?.blockers ?? CAVE_BLOCKERS;
    this.energy = Math.min(100, this.energy + ((opts?.trickle ?? 12) * Math.min(dt, 100)) / 1000);
    const damage = (id: ArtSkill, share = 1) =>
      Math.round(
        strength * MARTIAL_SKILLS.find((s) => s.id === id)!.damage * artPower(this.known[id] ?? 1) * share,
      );

    this.goOn(p, enemies, dt, damage, hit, opts);
    const due = this.pulses.filter((pulse) => now >= pulse.at);
    this.pulses = this.pulses.filter((pulse) => now < pulse.at);
    for (const { cast, share } of due) {
      // The swords turn around whoever called them; the rain stays where it falls.
      const at = cast.skill === 'spin' ? { ...cast, x: p.x, y: p.y } : cast;
      this.comeDown(at, enemies, damage(cast.skill, share), blockers, hit, opts);
    }

    if (!this.cast || now < this.cast.at) return;
    const cast = this.cast;
    this.cast = null;

    if (cast.skill === 'wave' || cast.skill === 'step') {
      const from = { x: p.x, y: p.y };
      const far = MARTIAL_DASH_DISTANCE * (cast.skill === 'wave' ? (cast.form === 'a' ? 1.7 : 1.15) : 1);
      let to = { ...from };
      for (let distance = 2; distance <= far; distance += 2) {
        const x = from.x + Math.cos(cast.angle) * distance;
        const y = from.y + Math.sin(cast.angle) * distance;
        if (!inside(x, y, blockers)) break;
        to = { x, y };
      }
      const ms = Math.round((MARTIAL_DASH_MS * far) / MARTIAL_DASH_DISTANCE);
      this.dash = { cast, from, to, elapsed: 0, ms, hit: new Set() };
      if (cast.skill === 'step') opts?.onStepDash?.(from, to, now);
      this.emit({ ...cast, ...from, phase: 'dash', endX: to.x, endY: to.y, duration: ms });
      return;
    }
    if (cast.skill === 'heal') {
      const amount = heal(
        Math.round((cast.form === 'a' ? 40 : 28) * artPower(this.known.heal ?? 1)),
        cast.form,
      );
      this.emit({ ...cast, x: p.x, y: p.y, phase: 'cast', amount });
      return;
    }

    // One may walk while gathering oneself; the rain comes down where it was meant to all the same.
    const at = cast.skill === 'rain' ? cast : { ...cast, x: p.x, y: p.y };
    const again =
      (cast.skill === 'rain' && cast.form === 'a') || (cast.skill === 'spin' && cast.form === 'b')
        ? PULSE[cast.skill]
        : null;
    const first =
      cast.skill === 'rain' && again ? again.share : cast.form === 'b' && cast.skill === 'bolt' ? 1.8 : 1;
    this.comeDown(at, enemies, damage(cast.skill, first), blockers, hit, opts);
    if (again)
      for (let i = 1; i <= again.times; i++)
        this.pulses.push({ at: now + i * again.everyMs, cast: at, share: again.share });
  }

  /** The dash, and whom it goes through. */
  private goOn(
    p: Position,
    enemies: CaveEnemy[],
    dt: number,
    damage: (id: ArtSkill, share?: number) => number,
    hit: (e: CaveEnemy, n: number) => void,
    opts?: CaveCombatUpdateOpts,
  ) {
    const d = this.dash;
    if (!d) return;
    const from = { x: p.x, y: p.y };
    d.elapsed += Math.min(dt, 100);
    const t = Math.min(1, d.elapsed / d.ms);
    p.x = Math.round((d.from.x + (d.to.x - d.from.x) * t) * 10) / 10;
    p.y = Math.round((d.from.y + (d.to.y - d.from.y) * t) * 10) / 10;
    if (d.cast.skill === 'wave') {
      opts?.touch?.((at) => martialDashHits(from, p, at));
      for (const enemy of enemies) {
        if (enemy.hp <= 0 || d.hit.has(enemy.id) || !martialDashHits(from, p, enemy)) continue;
        d.hit.add(enemy.id);
        hit(enemy, damage('wave', d.cast.form === 'a' ? 1.2 : 1));
        this.struck(d.cast, enemy);
        if (d.cast.form === 'b' && enemy.hp <= 0) delete this.cooldowns.wave;
      }
    }
    if (t >= 1) {
      this.emit({ ...d.cast, x: p.x, y: p.y, phase: 'cast' });
      this.dash = null;
    }
  }

  private struck(cast: Cast, enemy: Spot) {
    const { skill, sid, angle } = cast;
    this.emit({ skill, sid, sessionId: sid, phase: 'hit', x: enemy.x, y: enemy.y, angle });
  }

  /** Swords come down, or fly out: whoever is there is hurt. */
  private comeDown(
    cast: Cast,
    enemies: CaveEnemy[],
    damage: number,
    blockers: Rect[],
    hit: (e: CaveEnemy, n: number) => void,
    opts?: CaveCombatUpdateOpts,
  ) {
    this.emit({ ...cast, phase: 'cast' });
    const far = (at: Spot) => Math.hypot(at.x - cast.x, at.y - cast.y);
    const fan = cast.skill === 'bolt' && cast.form === 'a';
    // Rock stops flying swords.
    const way = cast.skill === 'bolt' && !fan ? clearWay(cast, cast.angle, 340, blockers) + 20 : Infinity;
    const reaches = (at: Spot) => {
      if (!fan) return far(at) <= way && martialHits(cast.skill, cast, at, cast.angle, cast.far);
      const off = Math.atan2(at.y - cast.y, at.x - cast.x) - cast.angle;
      if (far(at) > FAN.reach || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > FAN.half) return false;
      return clearWay(cast, cast.angle + off, far(at), blockers) + 20 >= far(at);
    };
    opts?.touch?.(reaches);
    let struck = enemies.filter((e) => e.hp > 0 && reaches(e));
    if (cast.skill === 'bolt' && cast.form === 'b')
      struck = struck.sort((a, b) => far(a) - far(b)).slice(0, 1);
    for (const enemy of struck) {
      if (enemy.hp <= 0) continue;
      hit(enemy, damage);
      this.struck(cast, enemy);
      if (cast.skill === 'rain' && cast.form === 'b') opts?.batter?.(enemy, 45);
      else opts?.batter?.(enemy, 10);
      if (cast.skill === 'spin') shove(enemy, cast, cast.form === 'a' ? -60 : 28, blockers);
    }
  }
}

const inside = (x: number, y: number, blockers: Rect[]) =>
  x >= 74 && x <= CAVE_WIDTH - 74 && y >= 102 && y <= CAVE_HEIGHT - 76 && isWalkable(x, y, blockers);

/** Pushes somebody away from a place, or towards it where `far` is negative, as far as there is room. */
function shove(enemy: CaveEnemy, from: Spot, far: number, blockers: Rect[]) {
  if (enemy.isBoss || enemy.keeper || enemy.kind === 'nest' || enemy.hp <= 0) return;
  const apart = Math.hypot(enemy.x - from.x, enemy.y - from.y);
  const angle = apart > 0.01 ? Math.atan2(enemy.y - from.y, enemy.x - from.x) : 0;
  const most = far < 0 ? Math.min(-far, Math.max(0, apart - 40)) : far;
  let to: Spot = enemy;
  for (let step = 2; step <= most; step += 2) {
    const x = enemy.x + Math.cos(angle) * step * Math.sign(far);
    const y = enemy.y + Math.sin(angle) * step * Math.sign(far);
    if (!inside(x, y, blockers)) break;
    to = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }
  enemy.x = to.x;
  enemy.y = to.y;
}
