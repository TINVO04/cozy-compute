import { randomUUID } from 'node:crypto';
import type { AuthContext, Client } from '@colyseus/core';
import {
  abyssEven,
  CAVE_REGIONS,
  caveArena,
  caveFloorLayout,
  caveNear,
  caveSpots,
  ENTRANCE_MS,
  GEM_ELEMENT_IDS,
  getBienHoaDateKey,
  getCaveWeapon,
  guardianName,
  nestling,
  RAID,
  roomFoes,
  startingGems,
  TRIP_ROOMS,
  WORLD_BOSS,
  WORLD_BOSS_DOOR,
  worldDamage,
  type CaveEnemy,
  type CaveSnapshotSent,
  type CaveTripView,
} from '@cozy/game-data';
import type { PlayerState } from '../schema.js';
import { consumeEntryTicket } from '../security/redis-security.js';
import { getDeps, type AuthenticatedSession } from './base.js';
import type { Explorer } from './cave-explorer.js';
import { Journey } from './cave-journey.js';
import { CaveRoom, type CaveSession, type RoomTask } from './cave.js';
import { eveningIsOver, eveningsOver, guardianTurn } from './guardian-clock.js';
import { Raid, type RaidFighter } from './raid.js';

/** How long to wait before somebody who is still here is shown out once more. */
const AGAIN_MS = 5000;
/** Whoever comes in gets so long to look round. */
const WELCOME_MS = 4000;
/** So many gems come with the kind of the weapon in hand. */
const GIVEN_GEMS = 3;

/**
 * The hall of the guardian of the world: open for one evening, and closed again when that is over. It is fought as any
 * guardian of the cave is; what is new is how many they are, and what `Raid` makes of that.
 */
export class GuardianRoom extends CaveRoom {
  override maxClients = 30;
  private readonly turn = guardianTurn(Date.now());
  private readonly raid = new Raid(this.raidHost(), this.turn, guardianName(this.turn.region));
  /** Nothing begins before it is known whether tonight is over already. */
  private ready = false;
  private shownOutAt = 0;
  /** Potions handed out, gems still to be chosen and falls so far, by whose they are: walking out changes nothing. */
  private readonly own = new Map<string, { flasks: number; picks: number; falls: number; upAt: number }>();
  private wipedAt = 0;
  private lastShown = 0;
  private foes = 1;

  override onCreate() {
    super.onCreate({ ownerId: 'guardian-hall' });
    this.state.kind = 'guardian';
    this.state.label = 'Điện Thủ Hộ';
    this.floor = CAVE_REGIONS[this.turn.region - 1]!.end;
    this.quiet();
    void eveningsOver().then((day) => {
      if (day === this.turn.day) this.raid.over = true;
      this.ready = true;
    });
  }

  protected override presenceKey() {
    return 'guardian';
  }
  protected override world() {
    // Asked for before anything else is: the hall is the one where this guardian always waits.
    this.layout = caveFloorLayout(caveArena((this.turn ?? guardianTurn(Date.now())).region));
    const { width, height, blockers, spawn } = this.layout;
    return { width, height, blockers, spawn };
  }

  /** The hall with nobody in it but those who wait. */
  private quiet() {
    this.world();
    this.forgetRoom();
    this.open = true;
    this.task = {
      kind: 'boss',
      waves: [],
      total: 1,
      killed: 0,
      until: 0,
      nextAt: 0,
      escaped: false,
      core: null,
      altar: null,
      repeated: true,
      uses: 0,
    } satisfies RoomTask;
  }

  protected static override async authorizeJoin(
    session: AuthenticatedSession,
    _options: Record<string, unknown>,
    _context?: AuthContext,
  ): Promise<CaveSession> {
    if (!(await consumeEntryTicket(getDeps()?.redis, `guardian:entry:${session.userId}`)))
      throw new Error('Hãy vào từ Cổng Hang ở trại Hang Ngọc.');
    const account = await getDeps().api.cave({
      userId: session.userId,
      action: 'load',
      requestId: randomUUID(),
    });
    // As everywhere below: what they fight with in the cave is what they have in hand.
    const sword = getCaveWeapon(account.weapon).swordItemId;
    return {
      ...session,
      appearance: { ...session.appearance, sword },
      caveInit: { account, dailyDateKey: getBienHoaDateKey(), taken: {}, trip: null, banks: {} },
    };
  }

  /** Side by side at the entrance, not all on one spot. */
  protected override spawnFor() {
    const { x, y } = this.layout.spawn;
    return {
      x: x + Math.round((Math.random() - 0.3) * 80),
      y: y + Math.round((Math.random() - 0.5) * 130),
    };
  }

  protected override welcome(client: Client, known: boolean): boolean {
    const { who } = this;
    if (known && this.journey) {
      this.snapshot(client);
      return true;
    }
    const { region } = this.turn;
    const element = this.arm.kind ?? GEM_ELEMENT_IDS[Math.floor(this.rng() * GEM_ELEMENT_IDS.length)]!;
    const journey = Journey.begin(randomUUID(), region, element, new Map(), () => this.rng());
    Object.assign(journey.state, {
      room: TRIP_ROOMS - 1,
      door: { id: 'door-0', kind: 'boss' },
      layoutFloor: caveArena(region),
    });
    // Three of one kind, whatever region it is: they are in tune from the start.
    journey.state.gems = startingGems(CAVE_REGIONS.length, element, () => this.rng()).slice(0, GIVEN_GEMS);
    this.journey = journey;
    if (!this.own.has(who.userId))
      this.own.set(who.userId, { flasks: WORLD_BOSS.flasks, picks: WORLD_BOSS.picks, falls: 0, upAt: 0 });
    // Whoever has been here before has what they chose to choose again, but not what they drank.
    else this.own.get(who.userId)!.picks = WORLD_BOSS.picks;
    this.hp = this.maxHp;
    this.combat.fresh(journey.state.energy);
    this.dodgeInvulnUntil = Date.now() + WELCOME_MS;
    this.snapshot(client);
    return true;
  }

  protected override removePlayer(sessionId: string) {
    super.removePlayer(sessionId);
    if (!this.explorers.size) this.raid.startOver(Date.now());
  }

  // ---------------------------------------------------------------- nothing of it goes into the bag

  protected override keep() {}
  protected override sendUp() {}
  protected override writeDown() {}
  protected override earn() {}
  protected override gainEssence() {}
  protected override enterCamp() {}
  protected override closeBook() {
    this.journey = null;
    return null;
  }

  // ---------------------------------------------------------------- the rules of the hall

  protected override get given() {
    return this.own.get(this.who.userId) ?? null;
  }
  protected override get weaponDamage(): number {
    return worldDamage(this.account?.weapon ?? 'training', this.temper);
  }
  /** It knows all that a guardian learns at the bottom of the Abyss. */
  protected override get wrathDepth() {
    return 5;
  }
  protected override get aims() {
    return Math.min(4, 1 + Math.floor(this.fit.length / 5));
  }
  protected override get crowd() {
    return 1 + 0.65 * (Math.max(1, this.raid?.fighters ?? 1) - 1);
  }
  protected override get beat() {
    return this.open ? 400 : this.explorers.size > 8 ? 150 : 100;
  }
  /** Whoever did something sees it at once; the others in their turn, or thirty of them would drown the line. */
  protected override snapshot(client?: Client) {
    const now = Date.now();
    if (client || this.explorers.size <= 4) return super.snapshot(client);
    if (now - this.lastShown < 90) return;
    this.lastShown = now;
    super.snapshot();
  }

  private get keeper(): CaveEnemy | undefined {
    return this.enemies.find((e) => e.isBoss);
  }

  protected override topOf(foe: CaveEnemy): number {
    return foe.isBoss ? this.raid.top : foe.maxHp;
  }
  protected override runTask(): boolean {
    return false;
  }
  protected override damageEnemy(...[target, much, opts]: Parameters<CaveRoom['damageEnemy']>) {
    super.damageEnemy(target, target.isBoss ? much * this.raid.takes : much, opts);
  }
  protected override wound(target: CaveEnemy, damage: number) {
    const before = target.hp;
    super.wound(target, damage);
    const name = this.me?.name ?? '';
    if (target.isBoss || target.kind === 'nest')
      this.raid.dealt({ userId: this.who.userId, name }, before - target.hp);
  }

  protected override action(client: Client, action: 'attack' | 'interact' | 'retreat') {
    const p = this.playerOf(this.who);
    const leaves =
      action === 'retreat' ||
      (action === 'interact' && p?.connected && caveNear(p, WORLD_BOSS_DOOR, WORLD_BOSS_DOOR.r + 12));
    if (leaves) return void this.showOut(client);
    super.action(client, action);
  }

  // ---------------------------------------------------------------- from moment to moment

  protected override tick(dtMs: number) {
    super.tick(dtMs);
    if (!this.ready) return;
    const now = Date.now();
    this.raid.update(now, now >= this.fallsUntil);
    this.open = this.raid.phase !== 'fight';
    if (this.raid.phase === 'soon' || this.raid.phase === 'fight') this.offerPicks();
    if (this.open) this.forAll(() => this.hp <= 0 && this.journey && this.getUp(1));
    if (now < this.shownOutAt + AGAIN_MS || (!this.raid.over && now >= this.turn.opens)) return;
    this.shownOutAt = now;
    for (const client of this.clients) void this.showOut(client);
  }

  /** The gems everybody still has to choose. */
  private offerPicks() {
    this.forAll((who) => {
      const own = this.own.get(who.userId);
      const { journey } = this;
      if (!own?.picks || !journey || journey.offer || !this.account || !this.me?.connected) return;
      own.picks--;
      journey.offerGems(this.arm, 3, 2);
    });
  }

  /** When whoever is meant gets up without help; null when they will not. */
  private get risesAt(): number | null {
    const at = this.own.get(this.who.userId)?.upAt ?? 0;
    return Number.isFinite(at) ? at || null : null;
  }

  protected override lookAfterTheFallen(dt: number): boolean {
    let any = super.lookAfterTheFallen(dt);
    const now = Date.now();
    this.forAll((who) => {
      const own = this.own.get(who.userId);
      if (!own || !this.journey) return;
      if (this.hp > 0) own.upAt = 0;
      else if (!own.upAt) {
        own.upAt = own.falls < RAID.upTimes ? now + RAID.upMs + RAID.upLongerMs * own.falls : Infinity;
        own.falls++;
        any = true;
      } else if (now >= own.upAt && !this.wipedAt) {
        this.getUp(0.5);
        own.upAt = 0;
        any = true;
      }
    });
    return any;
  }
  protected override nobodyStands(fallen: readonly Explorer[], now: number) {
    if (this.raid.phase !== 'fight') return;
    if (!this.wipedAt) {
      this.wipedAt = now + RAID.allDownMs;
      this.raid.allDown();
    } else if (now >= this.wipedAt) {
      this.wipedAt = 0;
      for (const who of fallen) this.as(who, () => this.getUp(0.8));
    }
  }

  // ---------------------------------------------------------------- the evening

  private raidHost(): ConstructorParameters<typeof Raid>[0] {
    return {
      rng: () => this.rng(),
      come: (health) => this.come(health),
      standing: () => this.fit.map((e) => this.fighter(e)),
      busy: (now) =>
        now < this.keeperSafeUntil ||
        this.wrath.busy ||
        Boolean(this.tricks.tide) ||
        Boolean(this.keeper?.hidden),
      say: (text, kind = 'info') => void this.broadcast('notice', { kind, text }),
      hurt: (sid, share, label, sure) => {
        const who = this.explorers.get(sid);
        const p = who && this.playerOf(who);
        if (!p) return;
        this.as(who, () => {
          // Nobody leaps out of what is meant to be borne.
          if (sure) this.dodgeInvulnUntil = 0;
          this.applyPlayerDamage(p, this.maxHp * share, Date.now(), 'hurt', label, 0xfbbf24);
        });
      },
      burst: ({ x, y }, radius, label, good) =>
        this.effect({
          kind: 'decoy_burst',
          x,
          y,
          radius,
          label,
          color: good ? 0x4ade80 : 0xf97316,
        }),
      raisePillars: (count, health) => {
        const taken = [...this.enemies.filter((e) => e.hp > 0), this.layout.spawn];
        const spots = caveSpots(this.layout, count, taken, Math.floor(this.rng() * 18));
        spots.slice(0, count).forEach((at, i) => {
          this.enemies.push({
            id: `pillar-${this.foes++}`,
            kind: 'nest',
            name: `Trụ Kết Giới ${i + 1}`,
            ...at,
            hp: health,
            maxHp: health,
            nextAttack: 0,
            windup: 0,
            damage: 0,
            speed: 0,
            aiState: 'idle',
          });
        });
      },
      pillars: () =>
        this.enemies.filter((e) => e.kind === 'nest' && e.hp > 0).map(({ id, x, y }) => ({ id, x, y })),
      dropPillars: () => {
        for (const e of this.enemies)
          if (e.kind === 'nest' && e.hp > 0) {
            e.hp = 0;
            this.effect({ kind: 'defeat', x: e.x, y: e.y });
          }
      },
      stagger: (ms, now) => {
        const boss = this.keeper;
        if (!boss) return;
        Object.assign(boss, {
          windup: 0,
          skillLabel: undefined,
          downUntil: now + ms,
          recoverUntil: now + ms,
        });
        this.effect({ kind: 'ward', x: boss.x, y: boss.y - 40, label: 'GỤC THẾ!', color: 0xfde047 });
      },
      servants: (count) => this.callServants(count),
      healBoss: (amount) => {
        const boss = this.keeper;
        if (!boss) return;
        const healed = Math.min(this.raid.top - boss.hp, Math.round(amount));
        if (healed <= 0) return;
        boss.hp += healed;
        this.effect({
          kind: 'potion',
          x: boss.x,
          y: boss.y - 30,
          amount: healed,
          label: `+${healed}`,
          color: 0x4ade80,
        });
      },
      enrage: () => {
        const boss = this.keeper;
        if (boss) Object.assign(boss, { damage: Math.round((boss.damage ?? 30) * 1.25), enraged: true });
      },
      reward: (day, userIds) => {
        eveningIsOver(day);
        void this.thank(day, userIds);
      },
    };
  }

  private fighter(e: Explorer): RaidFighter {
    const p = this.playerOf(e) as PlayerState;
    return { sid: e.sessionId, userId: e.userId, name: p.name, x: p.x, y: p.y };
  }

  private come(health: number): CaveEnemy {
    const now = Date.now();
    const { region } = this.turn;
    this.quiet();
    this.open = false;
    // Whoever fell in the fight before has nothing to do with this one.
    this.wipedAt = 0;
    const boss = roomFoes(region, TRIP_ROOMS - 1, { kind: 'boss' }, () => this.rng())
      .flat()
      .find((e) => e.isBoss)!;
    const even = abyssEven(region, true);
    boss.hp = boss.maxHp = health;
    boss.damage = Math.round((boss.damage ?? 30) * even.damage * WORLD_BOSS.bite);
    this.keeperSafeUntil = now + ENTRANCE_MS;
    this.tricks.enter('boss', [], now, 0);
    this.wrath.enter(now);
    this.sendIn([boss], now + 700);
    return boss;
  }

  private callServants(count: number) {
    const { region } = this.turn;
    const alive = this.enemies.filter((e) => e.hp > 0 && e.kind !== 'nest' && !e.isBoss).length;
    const even = abyssEven(region);
    const more = Array.from({ length: Math.max(0, Math.min(count, 9 - alive)) }, () => {
      const one = nestling(region, TRIP_ROOMS - 1, `brood-${this.foes++}`, () => this.rng());
      one.hp = one.maxHp = Math.round(one.maxHp * even.hp * 1.5);
      one.damage = Math.round((one.damage ?? 8) * even.damage);
      return one;
    });
    if (!more.length) return;
    this.sendIn(more, Date.now());
  }

  protected override taskView(task: RoomTask): CaveTripView['task'] {
    return this.raid.phase === 'soon'
      ? { text: 'Chọn ngọc rồi chờ trùm thức giấc', done: false }
      : super.taskView(task);
  }
  /** Only those who need a hand: thirty names on a card help nobody. */
  protected override matesView() {
    return super
      .matesView()
      .filter((m) => m.hp <= 0 && !m.away)
      .slice(0, 6);
  }
  protected override besides(): Partial<CaveSnapshotSent> {
    return {
      raid: {
        ...this.raid.view(this.who.userId),
        region: this.turn.region,
        name: guardianName(this.turn.region),
        damage: this.weaponDamage,
        down: this.team.filter((e) => e.journey && e.hp <= 0).length,
        upAt: this.hp <= 0 ? this.wipedAt || this.risesAt : null,
      },
    };
  }

  /** Back to their own camp. */
  private async showOut(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.connected) return;
    try {
      await getDeps().redis.set(`cave:entry:${p.userId}`, '1', 'EX', 30);
      client.send('guardian:home', {});
    } catch {
      client.send('notice', { kind: 'warning', text: 'Chưa về trại được. Hãy thử lại.' });
    }
  }

  /** What is owed to those who brought it down. The account counts each evening only once. */
  private async thank(day: string, userIds: string[]) {
    for (const userId of userIds) {
      for (let again = 0; again < 3; again++) {
        try {
          const done = await getDeps().api.cave({ userId, action: 'world', requestId: `world:${day}` });
          const client = this.clientForUser(userId);
          for (const drop of done.drops ?? []) client?.send('cave:drop', drop);
          for (const { title } of done.honours ?? [])
            client?.send('notice', { kind: 'info', text: `Bạn được gọi là “${title}”.` });
          break;
        } catch {
          await new Promise((go) => setTimeout(go, 1500 * (again + 1)));
        }
      }
    }
  }
}
