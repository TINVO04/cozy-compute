import {
  BLOOM_HEALS,
  SPARK_ENERGY,
  SPIKES_MS,
  STRIKEABLE,
  CART_SPEED,
  CAVE_HEIGHT,
  CAVE_THINGS,
  CAVE_WIDTH,
  isWalkable,
  KEG_FUSE_MS,
  POISE,
  roomThings,
  THING_BACK_MS,
  TIDE,
  type CaveEffect,
  type CaveEnemy,
  type CaveFloorLayout,
  type CaveRoomKind,
  type CaveThing,
  type CaveTide,
} from '@cozy/game-data';

export interface Spot {
  x: number;
  y: number;
}
/** What the tricks may ask of the room they are played in. */
export interface TricksHost {
  readonly layout: CaveFloorLayout;
  readonly enemies: CaveEnemy[];
  readonly region: number;
  /** How many it takes to shake a guardian as fast as one alone does. */
  readonly crowd: number;
  /** As much health as somebody can get back to. */
  topOf(foe: CaveEnemy): number;
  /** One plain blow of the weapon in hand. */
  readonly weaponDamage: number;
  /** Whoever is meant just now. */
  readonly player: Spot | undefined;
  /** All who are on their feet. */
  readonly everyone: readonly Spot[];
  rng(): number;
  effect(effect: CaveEffect): void;
  tell(text: string): void;
  hurtFoe(foe: CaveEnemy, damage: number, color: number): void;
  hurtPlayer(who: Spot, damage: number, label: string, color: number): void;
  stun(foe: CaveEnemy, until: number): void;
  /** Lets fly at the traveller. */
  shoot(foe: CaveEnemy, now: number): void;
  freeNear(x: number, y: number): Spot;
  /** Gives everybody near a place so much of their full health back. */
  heal(at: Spot, reach: number, share: number): void;
  /** What a jar or a stone holds, for whoever broke it. */
  energy(amount: number): void;
  essence(amount: number, at: Spot): void;
  /** A piece of a riddle has been touched. */
  touch(piece: CaveThing, now: number): void;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
/** How far a place lies from the way between two others, and how far along that way. */
function besideWay(from: Spot, to: Spot, at: Spot) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((at.x - from.x) * dx + (at.y - from.y) * dy) / long)) : 0;
  return { t, off: Math.hypot(at.x - from.x - t * dx, at.y - from.y - t * dy) };
}
const DROPLET = 'brood-drop-';
const FLOOD_DAMAGE = 7;

/** Everything in a room that can be turned against those who live there, and how the guardians are brought down. */
export class CaveTricks {
  things: CaveThing[] = [];
  tide: CaveTide | null = null;
  private boss = false;
  private nextTide = 0;
  private nextFlood = 0;
  private nextId = 1;
  /** Shots that have yet to reach what they will hit. */
  private onTheWay: { at: number; thing: CaveThing; from: Spot }[] = [];
  /** Who has been run over by which cart in this one go. */
  private readonly runOver = new Map<string, Set<string>>();
  /** How many quarters of its body the great slime has already lost. */
  private parts = 0;
  private nextDive = 0;
  private dive: { cap: string; until: number; nextShot: number } | null = null;

  constructor(private readonly host: TricksHost) {}

  clear() {
    this.things = [];
    this.tide = null;
    this.dive = null;
    this.parts = 0;
    this.onTheWay = [];
    this.runOver.clear();
  }

  /** Nobody is there to see it: whatever was to come, comes so much later. */
  hold(ms: number) {
    this.nextTide += ms;
    this.nextFlood += ms;
    this.nextDive += ms;
    if (this.tide) this.tide = { from: this.tide.from + ms, until: this.tide.until + ms };
    if (this.dive)
      Object.assign(this.dive, { until: this.dive.until + ms, nextShot: this.dive.nextShot + ms });
    for (const s of this.onTheWay) s.at += ms;
    for (const t of this.things) {
      if (t.fuse) t.fuse += ms;
      if (t.back) t.back += ms;
    }
  }

  enter(kind: CaveRoomKind, taken: readonly Spot[], now: number, sparks = 0) {
    this.clear();
    this.boss = kind === 'boss';
    const { host } = this;
    this.things = roomThings(host.region, kind, host.layout, taken, () => host.rng(), sparks);
    this.nextTide = now + 11_000;
    this.nextDive = now + 9000;
  }

  // ---------------------------------------------------------------- how firmly they stand

  /** What a blow does on top of itself to somebody who is down or open. */
  weakness(foe: CaveEnemy, now: number): number {
    return (
      (foe.downUntil && now < foe.downUntil ? POISE.downPower : 1) *
      (foe.openUntil && now < foe.openUntil ? POISE.openPower : 1)
    );
  }

  wear(foe: CaveEnemy, amount: number, now: number) {
    if (foe.poise === undefined || foe.hp <= 0 || (foe.downUntil && now < foe.downUntil)) return;
    const open = foe.openUntil && now < foe.openUntil ? 2 : 1;
    foe.poise -= amount * open * (foe.isBoss ? 1 / this.host.crowd : POISE.elite);
    if (foe.poise <= 0) this.bringDown(foe, POISE.downMs, now);
  }

  private bringDown(foe: CaveEnemy, ms: number, now: number) {
    if (foe.hp <= 0) return;
    foe.poise = POISE.full;
    foe.downUntil = now + ms;
    this.host.stun(foe, now + ms);
    this.host.effect({ kind: 'ward', x: foe.x, y: foe.y - 40, label: 'GỤC THẾ!', color: 0xfde047 });
  }

  // ---------------------------------------------------------------- things that are struck

  private live(kind?: CaveThing['kind']) {
    return this.things.filter((t) => t.hp > 0 && (!kind || t.kind === kind));
  }

  /** Fire, or lightning, over a place: powder goes off, spores burst, and stones full of thunder answer. */
  flare(at: Spot, reach: number, now: number): boolean {
    let any = false;
    for (const t of this.live())
      if (
        (t.kind === 'keg' || t.kind === 'cap' || t.kind === 'spark') &&
        !t.fuse &&
        apart(t, at) <= reach + CAVE_THINGS[t.kind].size * 0.6
      ) {
        this.setOff(t, at, now);
        any = true;
      }
    return any;
  }

  /** The nearest thing worth striking on the side somebody faces. */
  within(from: Spot, reach: number, facing: number): Spot | undefined {
    return this.live()
      .filter((t) => STRIKEABLE.includes(t.kind) && !t.fuse && !t.roll)
      .filter((t) => {
        const d = apart(t, from);
        return (
          d <= reach + CAVE_THINGS[t.kind].size &&
          (d < 40 || Math.cos(Math.atan2(t.y - from.y, t.x - from.x) - facing) > 0.6)
        );
      })
      .sort((a, b) => apart(a, from) - apart(b, from))[0];
  }

  /** A blow, or a shot that flies so fast, from here. True when it moves something. */
  struck(from: Spot, reaches: (at: Spot, size: number) => boolean, now: number, flies?: number): boolean {
    let any = false;
    for (const t of this.live())
      if (STRIKEABLE.includes(t.kind) && !t.fuse && !t.roll)
        if (reaches(t, CAVE_THINGS[t.kind].size)) {
          if (flies) this.onTheWay.push({ at: now + (apart(from, t) / flies) * 1000, thing: t, from });
          else this.setOff(t, from, now);
          any = true;
        }
    return any;
  }

  private setOff(t: CaveThing, from: Spot, now: number) {
    if (t.kind === 'cart') {
      t.roll = (t.x >= from.x ? 1 : -1) * CART_SPEED;
      this.runOver.set(t.id, new Set());
      this.host.effect({ kind: 'mine', x: t.x, y: t.y });
    } else if (t.kind === 'keg') {
      t.fuse = now + KEG_FUSE_MS;
      this.host.effect({
        kind: 'volatile_burst',
        x: t.x,
        y: t.y,
        radius: CAVE_THINGS.keg.reach,
        damage: 0,
        label: 'XÌ XÌ...',
        color: 0xf97316,
      });
    } else if (t.kind === 'cap') this.burstCap(t, now);
    else if (t.kind === 'urn') {
      t.hp = 0;
      this.host.effect({ kind: 'urn', x: t.x, y: t.y });
      // Either a little for the bag, or a sip that somebody left.
      if (this.host.rng() < 0.5) this.host.essence(1, t);
      else this.host.heal(t, 90, 0.06);
    } else if (t.kind === 'bloom') {
      t.hp = 0;
      const { reach } = CAVE_THINGS.bloom;
      this.host.effect({ kind: 'bloom', x: t.x, y: t.y, radius: reach, color: 0xfb7185 });
      this.host.heal(t, reach, BLOOM_HEALS);
    } else if (t.kind === 'spark') {
      t.hp = 0;
      const { reach, power } = CAVE_THINGS.spark;
      const near = this.host.enemies.filter((e) => e.hp > 0 && !e.hidden && apart(e, t) <= reach);
      this.host.effect({
        kind: 'spark',
        x: t.x,
        y: t.y,
        radius: reach,
        color: 0xfacc15,
        struck: near.map((e) => e.id),
      });
      this.host.energy(SPARK_ENERGY);
      for (const e of near) {
        this.host.hurtFoe(e, Math.round(this.host.weaponDamage * power), 0xfacc15);
        if (e.hp > 0 && !e.isBoss && e.kind !== 'nest') this.host.stun(e, now + 900);
      }
      this.flare(t, 110, now);
    } else if (t.kind === 'rune' || t.kind === 'lamp' || t.kind === 'prism') this.host.touch(t, now);
  }

  /** Stands somebody on a trap, it springs a moment later, whoever is on it by then. */
  private trap(t: CaveThing, now: number): boolean {
    const { host } = this;
    const { reach, power } = CAVE_THINGS.spikes;
    const on = (at: Spot) => ((at.x - t.x) / reach) ** 2 + ((at.y - t.y) / (reach * 0.62)) ** 2 <= 1;
    if (!t.stirs) {
      if (t.back && now < t.back) return false;
      const foes = host.enemies.some((e) => e.hp > 0 && !e.hidden && !e.isBoss && on(e));
      if (!foes && !host.everyone.some(on)) return false;
      t.stirs = true;
      t.back = now + SPIKES_MS.warn;
      return true;
    }
    if (now < t.back!) return false;
    t.stirs = false;
    t.back = now + SPIKES_MS.back;
    host.effect({ kind: 'spikes', x: t.x, y: t.y });
    for (const p of host.everyone) if (on(p)) host.hurtPlayer(p, 4 + host.region, 'Bẫy Chông', 0xf87171);
    for (const e of host.enemies)
      if (e.hp > 0 && !e.hidden && on(e)) {
        host.hurtFoe(e, Math.round(host.weaponDamage * power), 0xf87171);
        this.wear(e, 12, now);
      }
    return true;
  }

  private blast(at: Spot, kind: 'keg' | 'cap' | 'gate', label: string, color: number, now: number) {
    const { reach, power } = CAVE_THINGS[kind];
    const damage = Math.round(this.host.weaponDamage * power);
    this.host.effect({ kind: 'decoy_burst', ...at, radius: reach, damage, label, color });
    for (const e of this.host.enemies)
      if (e.hp > 0 && !e.hidden && apart(e, at) <= reach) {
        this.wear(e, 30, now);
        this.host.hurtFoe(e, damage, color);
        if (e.hp > 0 && !e.isBoss && e.kind !== 'nest')
          this.host.stun(e, now + (kind === 'cap' ? 2000 : 900));
      }
  }

  private burstCap(t: CaveThing, now: number) {
    t.hp = 0;
    t.back = now + THING_BACK_MS.cap;
    const found = t.stirs;
    t.stirs = false;
    this.blast(t, 'cap', 'BÀO TỬ!', 0x84cc16, now);
    if (!found) return;
    const mother = this.host.enemies.find((e) => e.hidden && e.hp > 0);
    if (!mother) return;
    this.surface(mother, t, now);
    this.bringDown(mother, 3600, now);
  }

  // ---------------------------------------------------------------- what they do to one another

  /** Somebody threw themselves forward and was stopped short. Rock is harder than any head. */
  rammed(foe: CaveEnemy, from: Spot, angle: number, meant: number, now: number) {
    const far = apart(from, foe);
    for (const keg of this.live('keg'))
      if (!keg.fuse && besideWay(from, foe, keg).off < 40) this.setOff(keg, from, now);
    if (far > meant - 10) return;
    const next = { x: foe.x + Math.cos(angle) * 9, y: foe.y + Math.sin(angle) * 9 };
    const inside = next.x > 78 && next.x < CAVE_WIDTH - 78 && next.y > 106 && next.y < CAVE_HEIGHT - 80;
    if (!inside || isWalkable(next.x, next.y, this.host.layout.blockers)) return;
    this.host.effect({ kind: 'mine', x: next.x, y: next.y });
    if (foe.poise === undefined) this.host.stun(foe, now + 1400);
    else this.bringDown(foe, foe.isBoss ? 4000 : 2200, now);
  }

  /** A beam on its way to the traveller. Where a mirror throws it back, if one does. */
  mirrored(foe: CaveEnemy, to: Spot, now: number): Spot | null {
    const p = this.host.player;
    if (!p) return null;
    const reach = apart(foe, p);
    const mirror = this.live('mirror')
      .filter((m) => {
        // On the way, not behind whoever casts it nor beyond where it ends.
        const { t, off } = besideWay(foe, to, m);
        return t > 0 && t < 1 && off < CAVE_THINGS.mirror.size && apart(foe, m) < reach + 6;
      })
      .sort((a, b) => apart(foe, a) - apart(foe, b))[0];
    if (!mirror) return null;
    mirror.hp--;
    if (mirror.hp <= 0) mirror.back = now + THING_BACK_MS.mirror;
    this.host.effect({
      kind: 'laser',
      x: mirror.x,
      y: mirror.y,
      targetX: foe.x,
      targetY: foe.y,
      angle: Math.atan2(foe.y - mirror.y, foe.x - mirror.x),
      color: 0xe0f2fe,
    });
    this.host.hurtFoe(foe, Math.round(this.host.weaponDamage * CAVE_THINGS.mirror.power), 0xbae6fd);
    if (foe.poise === undefined) this.host.stun(foe, now + 1600);
    else this.bringDown(foe, foe.isBoss ? 3600 : 2200, now);
    return { x: mirror.x, y: mirror.y };
  }

  /** Ice stands in the way of what flies. */
  stops(at: Spot): boolean {
    return this.live('mirror').some((m) => apart(m, at) < 26);
  }

  /** Steps into one rift and out of the other; what is left behind falls in upon itself. */
  through(p: Spot, now: number): Spot | null {
    const gates = this.live('gate');
    const here = gates.find((g) => apart(g, p) < 62 && now >= (g.back ?? 0));
    const there = here && gates.find((g) => g !== here);
    if (!here || !there) return null;
    here.back = there.back = now + THING_BACK_MS.gate;
    this.blast(here, 'gate', 'SỤP KHÔNG GIAN!', 0xc084fc, now);
    return this.host.freeNear(there.x - 40, there.y + 10);
  }

  // ---------------------------------------------------------------- the guardians

  /** After somebody lost health. */
  wounded(foe: CaveEnemy, now: number) {
    if (foe.bossVariant !== 'moss' || foe.hp <= 0) return;
    const lost = Math.min(4, Math.floor((1 - foe.hp / foe.maxHp) * 5));
    while (this.parts < lost) {
      this.parts++;
      for (const side of [-1, 1]) {
        const a = this.host.rng() * Math.PI;
        const at = this.host.freeNear(
          Math.max(120, Math.min(CAVE_WIDTH - 120, foe.x + side * Math.cos(a) * 190)),
          Math.max(150, Math.min(CAVE_HEIGHT - 130, foe.y + side * Math.sin(a) * 150)),
        );
        const hp = Math.max(8, Math.round(foe.maxHp * 0.03));
        this.host.enemies.push({
          id: `${DROPLET}${this.nextId++}`,
          kind: 'slime',
          name: 'Slime Con',
          ...at,
          hp,
          maxHp: hp,
          nextAttack: now + 1600,
          windup: 0,
          attackKind: 'radial_burst',
          speed: 74,
          damage: 0,
          aiState: 'move',
        });
        this.host.effect({
          kind: 'enemy_blink',
          ...at,
          fromX: foe.x,
          fromY: foe.y,
          color: 0x2fd9a6,
        });
      }
    }
  }

  /** Those who follow a will of their own for a while. True when nothing else is to be done with them. */
  lead(foe: CaveEnemy, walk: (to: Spot, speed: number) => void, now: number): boolean {
    const { host } = this;
    if (foe.id.startsWith(DROPLET)) {
      const king = host.enemies.find((e) => e.bossVariant === 'moss' && e.hp > 0);
      if (!king) {
        foe.hp = 0;
        return true;
      }
      foe.aiState = 'move';
      if (now < foe.nextAttack) return true;
      if (apart(foe, king) > 58) walk(king, foe.speed ?? 70);
      else {
        foe.hp = 0;
        const healed = Math.max(0, Math.min(host.topOf(king) - king.hp, Math.round(king.maxHp * 0.04)));
        king.hp += healed;
        host.effect({
          kind: 'potion',
          x: king.x,
          y: king.y - 30,
          amount: healed,
          label: `+${healed}`,
          color: 0x4ade80,
        });
      }
      return true;
    }
    if (foe.bossVariant === 'spore') return this.leadMother(foe, now);
    // While the floor burns, whoever called it up holds it there.
    return Boolean(foe.isBoss && this.tide);
  }

  /** A droplet that is killed was a piece of its king. */
  fell(foe: CaveEnemy, now: number) {
    if (foe.id.startsWith(DROPLET)) {
      const king = this.host.enemies.find((e) => e.bossVariant === 'moss' && e.hp > 0);
      if (king) this.wear(king, 22, now);
    } else if (foe.isBoss) {
      this.tide = null;
      for (const e of this.host.enemies) if (e.id.startsWith(DROPLET)) e.hp = 0;
      for (const t of this.things) t.stirs = false;
    }
  }

  private leadMother(foe: CaveEnemy, now: number): boolean {
    const { host, dive } = this;
    if (!foe.hidden) {
      if (now < this.nextDive || foe.windup > 0 || (foe.downUntil && now < foe.downUntil)) return false;
      for (const t of this.things)
        if (t.kind === 'cap' && t.hp <= 0) Object.assign(t, { hp: 1, back: undefined });
      const p = host.player;
      const caps = this.live('cap').sort((a, b) => (p ? apart(b, p) - apart(a, p) : 0));
      const cap = caps[Math.floor(host.rng() * Math.min(3, caps.length))];
      if (!cap) return false;
      host.effect({ kind: 'enemy_blink', x: cap.x, y: cap.y, fromX: foe.x, fromY: foe.y, color: 0x84cc16 });
      Object.assign(foe, { hidden: true, x: cap.x, y: cap.y, windup: 0, skillLabel: undefined });
      cap.stirs = true;
      this.dive = { cap: cap.id, until: now + 8000, nextShot: now + 1500 };
      host.tell('Xà Mẫu lặn xuống dưới một cây nấm. Đánh cây nấm đang rung!');
      return true;
    }
    const cap = dive && this.things.find((t) => t.id === dive.cap);
    if (!dive || !cap || now >= dive.until) {
      if (cap) cap.stirs = false;
      const p = host.player;
      this.surface(foe, p ? host.freeNear(p.x + (foe.x < p.x ? -70 : 70), p.y) : foe, now);
      foe.attackKind = 'radial_burst';
      foe.nextAttack = now;
      return false;
    }
    if (now >= dive.nextShot) {
      dive.nextShot = now + 2900;
      host.shoot(foe, now);
    }
    return true;
  }

  private surface(foe: CaveEnemy, at: Spot, now: number) {
    const free = this.host.freeNear(at.x, at.y);
    Object.assign(foe, { hidden: false, ...free });
    this.dive = null;
    this.nextDive = now + 14_000;
    this.host.effect({ kind: 'enemy_blink', ...free, fromX: free.x, fromY: free.y, color: 0x84cc16 });
  }

  /** Who calls up the flood: the titan of the forge always, the lord of the void when it comes to the last. */
  private get caller(): CaveEnemy | undefined {
    if (!this.boss) return undefined;
    return this.host.enemies.find(
      (e) => e.hp > 0 && (e.bossVariant === 'magma' || (e.bossVariant === 'void' && (e.phase ?? 1) >= 3)),
    );
  }

  /** Whether somebody stands on an islet, out of the flood. */
  dry(at: Spot): boolean {
    const { size } = CAVE_THINGS.islet;
    return this.things.some(
      (t) => t.kind === 'islet' && ((at.x - t.x) / size) ** 2 + ((at.y - t.y) / (size * 0.6)) ** 2 <= 1,
    );
  }

  private flood(now: number): boolean {
    const { host, tide } = this;
    const caller = this.caller;
    if (!tide) {
      if (!caller || now < this.nextTide || caller.windup > 0) return false;
      if ((caller.downUntil ?? 0) > now || (caller.openUntil ?? 0) > now) return false;
      this.tide = { from: now + TIDE.warnMs, until: now + TIDE.warnMs + TIDE.burnMs };
      this.nextFlood = this.tide.from;
      host.tell(
        caller.bossVariant === 'void'
          ? 'Hư không đang tràn lên. Lên bệ đá!'
          : 'Dung nham đang dâng. Lên bệ đá!',
      );
      return true;
    }
    if (now >= tide.until || !caller) {
      this.tide = null;
      this.nextTide = now + TIDE.everyMs;
      if (caller) {
        caller.openUntil = now + POISE.openMs;
        host.stun(caller, now + POISE.openMs * 0.7);
        host.effect({ kind: 'ward', x: caller.x, y: caller.y - 40, label: 'LỘ LÕI!', color: 0xfb923c });
      }
      return true;
    }
    if (now < tide.from || now < this.nextFlood) return false;
    this.nextFlood = now + TIDE.tickMs;
    for (const p of host.everyone)
      if (!this.dry(p)) host.hurtPlayer(p, FLOOD_DAMAGE + host.region, 'Nền Cháy', 0xf97316);
    return true;
  }

  // ---------------------------------------------------------------- from moment to moment

  update(now: number, ms: number): boolean {
    const { host } = this;
    let any = this.flood(now);
    for (const e of host.enemies) {
      if (e.downUntil && now >= e.downUntil) e.downUntil = undefined;
      if (e.openUntil && now >= e.openUntil) e.openUntil = undefined;
      if (e.statusBlindUntil && now >= e.statusBlindUntil) e.statusBlindUntil = undefined;
    }
    for (const { thing, from } of this.onTheWay.filter((s) => now >= s.at))
      if (thing.hp > 0 && !thing.fuse && !thing.roll) {
        this.setOff(thing, from, now);
        any = true;
      }
    this.onTheWay = this.onTheWay.filter((s) => now < s.at);
    for (const t of this.things) {
      if (t.kind === 'spikes') {
        any = this.trap(t, now) || any;
        continue;
      }
      if (t.hp <= 0 && t.back && now >= t.back) {
        Object.assign(t, { hp: CAVE_THINGS[t.kind].hp, back: undefined });
        any = true;
      }
      if (t.fuse && now >= t.fuse) {
        t.hp = 0;
        t.fuse = undefined;
        any = true;
        this.blast(t, 'keg', 'NỔ!', 0xf97316, now);
        for (const other of this.live())
          if ((other.kind === 'cap' || other.kind === 'spark') && apart(other, t) <= CAVE_THINGS.keg.reach)
            this.setOff(other, t, now);
        for (const p of host.everyone)
          if (apart(p, t) <= CAVE_THINGS.keg.reach)
            host.hurtPlayer(p, 10 + host.region * 2, 'Thùng Thuốc', 0xf97316);
        for (const other of this.live('keg'))
          if (!other.fuse && apart(other, t) <= CAVE_THINGS.keg.reach) other.fuse = now + 250;
      }
      if (t.roll) any = this.roll(t, ms, now) || any;
    }
    return any;
  }

  private roll(t: CaveThing, ms: number, now: number): boolean {
    const over = this.runOver.get(t.id) ?? new Set<string>();
    for (let left = (Math.abs(t.roll!) * ms) / 1000; left > 0; left -= 8) {
      const x = t.x + Math.sign(t.roll!) * Math.min(8, left);
      const blocked = x < 110 || x > CAVE_WIDTH - 110 || !isWalkable(x, t.y, this.host.layout.blockers);
      if (blocked) {
        t.roll = undefined;
        this.host.effect({ kind: 'mine', x: t.x, y: t.y });
        return true;
      }
      t.x = Math.round(x * 10) / 10;
      for (const e of this.host.enemies) {
        if (e.hp <= 0 || e.hidden || over.has(e.id)) continue;
        if (Math.abs(e.x - t.x) > CAVE_THINGS.cart.reach || Math.abs(e.y - t.y) > 34) continue;
        over.add(e.id);
        this.wear(e, 35, now);
        this.host.hurtFoe(e, Math.round(this.host.weaponDamage * CAVE_THINGS.cart.power), 0xfbbf24);
        if (e.hp > 0 && !e.isBoss && e.kind !== 'nest') this.host.stun(e, now + 1000);
      }
    }
    return true;
  }
}
