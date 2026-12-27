import {
  gatherHurts,
  gatherNeeds,
  pillarCount,
  RAID,
  WORLD_BOSS,
  type RaidMark,
  type RaidView,
  type WorldBossTurn,
} from '@cozy/game-data';

type Spot = { x: number; y: number };
export interface RaidFighter extends Spot {
  sid: string;
  userId: string;
  name: string;
}
/** The guardian as far as the evening has to know it. */
export interface RaidBoss extends Spot {
  hp: number;
  maxHp: number;
}
/** What the evening may ask of the hall it is held in. */
export interface RaidHost {
  rng(): number;
  /** It comes down into the hall, with so much health. */
  come(health: number): RaidBoss;
  /** Those on their feet. */
  standing(): RaidFighter[];
  /** It has its hands full: a great blow, its entrance, or a place where nobody can get at it. */
  busy(now: number): boolean;
  /** Something for everybody in the hall to read. */
  say(text: string, kind?: 'info' | 'warning'): void;
  /** Takes a share of somebody's full health; what is meant for all of them cannot be leapt over. */
  hurt(sid: string, share: number, label: string, sure: boolean): void;
  /** What is seen where a mark comes down. */
  burst(at: Spot, r: number, label: string, good: boolean): void;
  /** So many pillars rise, each with so much health. */
  raisePillars(count: number, health: number): void;
  pillars(): { id: string; x: number; y: number }[];
  /** Those that are left go off. */
  dropPillars(): void;
  /** The ward is gone, and it lies there for so long. */
  stagger(ms: number, now: number): void;
  servants(count: number): void;
  healBoss(amount: number): void;
  /** For the last minutes it bites harder. */
  enrage(): void;
  /** Whoever took a real part in it. */
  reward(day: string, userIds: string[]): void;
}
interface Part {
  userId: string;
  name: string;
  dealt: number;
}
/** How long everybody still stands there before the hall closes. */
const GONE_MS = 14_000;
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** One evening with the guardian of the world, from the opening of its hall until it closes. */
export class Raid {
  phase: RaidView['phase'] | 'closed' = 'closed';
  /** The hall is closed for this evening. */
  over = false;
  boss: RaidBoss | null = null;
  marks: RaidMark[] = [];
  ward: { from: number; until: number; of: number } | null = null;
  rage = false;
  private readonly parts = new Map<string, Part>();
  private until = 0;
  private wards = 0;
  /** To what share of its health it can still get back. */
  private most = 1;
  private nextMark = 0;
  private nextServants = 0;
  private nextMend = 0;
  private gathers = false;
  private seq = 1;

  constructor(
    private readonly host: RaidHost,
    private readonly turn: WorldBossTurn,
    private readonly name: string,
  ) {}

  /** What one alone has to do. */
  private get health(): number {
    return WORLD_BOSS.health * WORLD_BOSS.tough[this.turn.region - 1]!;
  }

  /** `fallen` once it lies there for good. */
  update(now: number, fallen: boolean) {
    if (this.over) return;
    if (this.phase === 'closed') {
      if (now < this.turn.opens) return;
      if (now >= this.turn.ends) return void (this.over = true);
      Object.assign(this, { phase: 'soon', until: this.turn.comes });
    }
    if (this.phase === 'soon') {
      if (now >= this.until) this.begin(now);
    } else if (this.phase === 'fight') this.fight(now, fallen);
    else if (now >= this.until) this.over = true;
  }

  private begin(now: number) {
    this.phase = 'fight';
    this.until = this.turn.ends;
    this.start(now);
    this.host.say(`${this.name} đã thức giấc!`, 'warning');
  }
  private start(now: number) {
    this.boss = this.host.come(this.health);
    this.parts.clear();
    this.marks = [];
    this.ward = null;
    this.rage = false;
    this.wards = 0;
    this.most = 1;
    this.nextMark = now + 11_000;
    this.nextServants = now + 22_000;
  }
  /** Everybody has gone: whoever comes next finds it as strong as ever. */
  startOver(now: number) {
    if (this.phase === 'fight' && this.parts.size) this.start(now);
  }

  /** What a blow at the guardian still does. */
  get takes(): number {
    return this.ward ? RAID.ward.takes : 1;
  }

  /** Somebody has hurt it, or what stands by it. */
  dealt(who: Pick<RaidFighter, 'userId' | 'name'>, much: number) {
    const { boss } = this;
    if (this.phase !== 'fight' || !boss || much <= 0) return;
    let part = this.parts.get(who.userId);
    if (!part) {
      part = { userId: who.userId, name: who.name, dealt: 0 };
      this.parts.set(who.userId, part);
      if (this.parts.size > 1 && boss.hp > 0) {
        // The more there are, the more it takes; what was struck off so far stays struck off.
        const share = boss.hp / boss.maxHp;
        boss.maxHp += Math.round(this.health * WORLD_BOSS.perFriend);
        boss.hp = Math.round(boss.maxHp * share);
      }
    }
    part.dealt += much;
  }
  /** As much health as it can still get back to. */
  get top(): number {
    return this.boss ? Math.round(this.boss.maxHp * this.most) : 0;
  }
  get fighters(): number {
    return this.parts.size;
  }
  share(userId: string): number {
    const all = [...this.parts.values()].reduce((sum, p) => sum + p.dealt, 0);
    return all ? (this.parts.get(userId)?.dealt ?? 0) / all : 0;
  }

  /** Nobody stands any more: it gets its breath back. */
  allDown() {
    const { boss } = this;
    if (this.phase !== 'fight' || !boss || boss.hp <= 0) return;
    this.marks = [];
    this.host.healBoss(boss.maxHp * RAID.allDownHeals);
    this.host.say(`Không còn ai đứng vững. ${this.name} hồi lại ${RAID.allDownHeals * 100}% máu.`, 'warning');
  }

  private fight(now: number, fallen: boolean) {
    const { host, boss } = this;
    if (!boss) return;
    if (boss.hp <= 0) {
      this.marks = [];
      this.ward = null;
      if (fallen) this.fall(now);
      return;
    }
    if (now >= this.until) {
      Object.assign(this, { phase: 'gone', until: now + GONE_MS, marks: [], ward: null });
      host.dropPillars();
      host.say(`${this.name} lại chìm vào giấc ngủ. Hẹn lần sau.`);
      return;
    }
    if (!this.rage && now >= this.until - WORLD_BOSS.lastMs) {
      this.rage = true;
      host.enrage();
      host.say(`${this.name} nổi cơn cuồng nộ. Còn hai phút!`, 'warning');
    }
    const up = host.standing();
    this.followMarks(up);
    const due = this.marks.filter((m) => now >= m.at);
    this.marks = this.marks.filter((m) => now < m.at);
    for (const m of due) this.comeDown(m, up);
    if (!up.length) return;
    if (this.ward) return this.keepWard(now, up);
    if (host.busy(now)) {
      // One thing at a time: whatever was to come, comes when the great blow is over.
      this.nextMark = Math.max(this.nextMark, now + 3500);
      return;
    }
    const wards = RAID.wardAt.filter((share) => boss.hp <= boss.maxHp * share).length;
    if (wards > this.wards && !this.marks.length) {
      this.wards = wards;
      this.raiseWard(now);
    } else if (now >= this.nextMark) {
      this.nextMark = now + RAID.marksEveryMs - 4000 * (1 - boss.hp / boss.maxHp) - (this.rage ? 2000 : 0);
      this.mark(now, up);
    } else if (now >= this.nextServants) {
      this.nextServants = now + RAID.servantsEveryMs;
      host.servants(Math.min(7, 1 + Math.ceil(up.length / 2)));
    }
  }

  // ---------------------------------------------------------------- what hangs over them

  private mark(now: number, up: readonly RaidFighter[]) {
    const { rng } = this.host;
    const others = [...up].sort(() => rng() - 0.5);
    // One after the other; alone there is nobody to share it with.
    this.gathers = up.length > 1 && !this.gathers;
    const hang = (kind: RaidMark['kind'], who: RaidFighter, more: Partial<RaidMark> = {}) => {
      const { warnMs, r } = RAID[kind];
      const { sid, x, y } = who;
      this.marks.push({ id: this.seq++, kind, sid, x, y, r, from: now, at: now + warnMs, ...more });
    };
    if (this.gathers) {
      hang('gather', others[0]!, { needs: gatherNeeds(up.length), inside: 1 });
    } else {
      for (const who of others.slice(0, Math.min(8, 1 + Math.floor(up.length / 2)))) hang('scatter', who);
    }
  }
  private followMarks(up: readonly RaidFighter[]) {
    for (const m of this.marks) {
      const who = up.find((f) => f.sid === m.sid);
      if (who) [m.x, m.y] = [Math.round(who.x), Math.round(who.y)];
      if (m.kind === 'gather') m.inside = up.filter((f) => apart(f, m) <= m.r).length;
    }
  }
  private comeDown(m: RaidMark, up: readonly RaidFighter[]) {
    const { host } = this;
    const there = up.filter((f) => apart(f, m) <= m.r);
    if (m.kind === 'gather') {
      const hurts = gatherHurts(there.length, m.needs ?? 1);
      const borne = there.length >= (m.needs ?? 1);
      host.burst(m, m.r, borne ? 'ĐỠ ĐƯỢC!' : 'THIẾU NGƯỜI!', borne);
      for (const f of there) host.hurt(f.sid, hurts, 'Tụ Lực', true);
    } else {
      host.burst(m, m.r, '', false);
      for (const f of there)
        host.hurt(f.sid, f.sid === m.sid ? RAID.scatter.own : RAID.scatter.others, 'Tản Lực', false);
    }
  }

  // ---------------------------------------------------------------- the ward

  private raiseWard(now: number) {
    const { host, boss } = this;
    const of = pillarCount(this.parts.size);
    this.ward = { from: now, until: now + RAID.ward.ms, of };
    this.nextMend = now + 1000;
    host.raisePillars(of, Math.round((boss!.maxHp * RAID.pillarHealth * 2) / of));
    host.servants(Math.min(7, 1 + Math.ceil(this.parts.size / 2)));
  }
  private keepWard(now: number, up: readonly RaidFighter[]) {
    const { host, boss } = this;
    const ward = this.ward!;
    const left = host.pillars().length;
    if (left && now < ward.until) {
      if (now >= this.nextMend) {
        this.nextMend = now + 1000;
        host.healBoss((boss!.maxHp * RAID.ward.heals * left) / ward.of);
      }
      return;
    }
    this.ward = null;
    this.most = Math.min(this.most, RAID.wardAt[this.wards - 1]! + RAID.wardKeeps);
    this.nextMark = now + 8000;
    this.nextServants = Math.max(this.nextServants, now + 14_000);
    if (!left) return host.stagger(RAID.ward.downMs, now);
    host.dropPillars();
    host.say('Không kịp phá trụ. Kết giới nổ tung!', 'warning');
    for (const f of up) host.hurt(f.sid, (RAID.ward.bursts * left) / ward.of, 'Kết Giới', true);
  }

  private fall(now: number) {
    const fair = (this.boss!.maxHp / Math.max(1, this.parts.size)) * WORLD_BOSS.part;
    const helped = [...this.parts.values()].filter((p) => p.dealt >= fair);
    Object.assign(this, { phase: 'fallen', until: now + GONE_MS });
    this.host.say(
      `${this.name} đã gục! ${helped.length} người có công, mỗi người ${WORLD_BOSS.essence} Tinh Túy Ngọc.`,
    );
    this.host.reward(
      this.turn.day,
      helped.map((p) => p.userId),
    );
  }

  /** What one of them sees of it. */
  view(userId: string): Omit<RaidView, 'region' | 'name' | 'upAt' | 'damage' | 'down'> {
    const waits = this.phase === 'closed' || this.phase === 'soon';
    return {
      phase: this.phase === 'closed' ? 'soon' : this.phase,
      until: waits ? this.turn.comes : this.until,
      rage: this.rage,
      fighters: this.parts.size,
      share: Math.round(this.share(userId) * 1000) / 1000,
      top: [...this.parts.values()]
        .sort((a, b) => b.dealt - a.dealt)
        .slice(0, 3)
        .map((p) => ({ name: p.name, share: Math.round(this.share(p.userId) * 100) / 100 })),
      marks: this.marks,
      ward: this.ward && { ...this.ward, pillars: this.host.pillars() },
    };
  }
}
