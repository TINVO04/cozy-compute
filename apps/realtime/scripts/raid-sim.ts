/**
 * Holds evenings with the guardian of the world by itself, much faster than the clock, to see how long they take and how
 * often it wins:
 *   tsx scripts/raid-sim.ts [evenings] [region:people ...]
 * SKILL=0.6 is how much of what comes they see in time (0 to 1). The hall is the real one; the walking, the network and
 * the clock are made up.
 */
import type { Client } from '@colyseus/core';
import {
  CAVE_WEAPONS,
  ART_SKILLS,
  caveArts,
  DEFAULT_APPEARANCE,
  emptyCaveResources,
  FIRST_SET,
  getCaveWeapon,
  isWalkable,
  SOUL_IDS,
  SOUL_STYLES,
  SOUL_TIME,
  SOULS,
  swordHit,
  swordStyle,
  type CaveAccount,
  type CaveEnemy,
  type CaveThing,
  type RaidMark,
} from '@cozy/game-data';
import { PlayerState, RoomState } from '../src/schema.js';
import { BaseRoom, setDeps } from '../src/rooms/base.js';
import type { Explorer } from '../src/rooms/cave-explorer.js';
import { GuardianRoom } from '../src/rooms/guardian.js';
import type { Raid } from '../src/rooms/raid.js';

let now = 1_000_000;
Date.now = () => now;
const proto = BaseRoom.prototype as unknown as Record<string, unknown>;
proto.setup = () => undefined;
proto.tick = () => undefined;
proto.onJoin = () => undefined;
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
type Spot = { x: number; y: number };
interface Inside {
  enemies: CaveEnemy[];
  explorers: Map<string, Explorer>;
  raid: Raid;
  ready: boolean;
  rng(): number;
  layout: { hazards: { x: number; y: number; radius: number; damagePerTick: number }[]; blockers: never[] };
  wrath: {
    view: { from: number; mode: string; strikeAt: number; safe: Spot[] } | null;
    sheltered(at: Spot): boolean;
  };
  tricks: { things: CaveThing[]; tide: { from: number } | null };
  playerSpeedFor(d: unknown, p: PlayerState): number;
  applyPlayerDamage(...a: unknown[]): unknown;
  nobodyStands(...a: unknown[]): void;
  tick(ms: number): void;
}
/** KNOWN=0 is an evening of people without any technique. */
const LEVEL = Number(process.env.KNOWN ?? 1);
/** SOUL=seraph (or bao, dream) has everybody turn into that soul whenever they can. */
const SOUL = SOUL_IDS.find((id) => id === process.env.SOUL) ?? null;
const SKILL = Number(process.env.SKILL ?? 0.6);
const arsenal = CAVE_WEAPONS.map((w) => w.id);

async function evening(region: number, people: number, seed: number, weapon?: string) {
  const luck = dice(seed * 7919 + 11);
  // The hall opens at the full turn of twenty minutes that belongs to this region.
  process.env.WORLD_BOSS_EVERY_MIN = '20';
  const each = 20 * 60_000;
  now = (Math.ceil(now / each / 6) * 6 + region - 1 + 6) * each;
  const accounts = new Map<string, CaveAccount>();
  setDeps({
    api: { cave: async (r: { userId: string }) => ({ ...accounts.get(r.userId) }) },
    redis: { get: async () => null, set: async () => null },
  } as never);
  const room = new GuardianRoom();
  room.setState(new RoomState());
  const handlers = new Map<string, (c: Client, m: unknown) => void>();
  Object.assign(room, {
    onMessage: (t: string, f: never) => (handlers.set(t, f), room),
    broadcast: () => true,
  });
  const r = room as unknown as Inside;
  r.rng = dice(seed * 104729 + 3);
  room.onCreate();
  r.ready = true;
  const wounds = new Map<string, number>();
  let [falls, wipes] = [0, 0];
  const strike = r.applyPlayerDamage.bind(room);
  r.applyPlayerDamage = (...a) => {
    const who = [...r.explorers.values()].find((e) => e.userId === (a[0] as PlayerState).userId)!;
    const before = who.hp;
    strike(...a);
    const name = `${String(a[4] ?? 'đòn')}`;
    wounds.set(name, (wounds.get(name) ?? 0) + before - who.hp);
    if (before > 0 && who.hp <= 0) falls++;
  };
  const allDown = r.raid.allDown.bind(r.raid);
  r.raid.allDown = () => {
    wipes++;
    allDown();
  };

  const bots = Array.from({ length: people }, (_, i) => {
    const id = `b${i}`;
    const arm = weapon ?? arsenal[Math.floor(luck() * arsenal.length)]!;
    const account: CaveAccount = {
      weapon: arm,
      resources: emptyCaveResources(),
      coin: 0,
      potions: 0,
      highestFloor: 6,
      temper: {},
      essence: 0,
      arts: caveArts({
        known: Object.fromEntries(FIRST_SET.map((s) => [s, LEVEL])),
        set: FIRST_SET,
        souls: SOUL ? [SOUL] : [],
        soul: SOUL,
      }),
    };
    accounts.set(id, account);
    const client = { sessionId: id, send: () => undefined } as unknown as Client;
    room.clients.push(client);
    const p = new PlayerState();
    Object.assign(p, {
      userId: id,
      name: id,
      appearance: JSON.stringify(DEFAULT_APPEARANCE),
      x: 200,
      y: 400 + i,
    });
    room.state.players.set(id, p);
    room.onJoin(client, {}, {
      userId: id,
      caveInit: { account, dailyDateKey: '2026-12-26', taken: {}, trip: null, banks: {} },
    } as never);
    const sword = getCaveWeapon(arm).swordItemId;
    return {
      id,
      p,
      client,
      account,
      sword,
      style: swordStyle(sword)!,
      swing: 0,
      step: 0,
      turn: i % 2 ? 1 : -1,
      seen: 0,
      haven: null as Spot | null,
      round: 0,
      watch: 0,
      was: { x: 0, y: 0 },
      sipped: 0,
      slow: new Map<number, boolean>(),
      act: (action: string, more = {}) => handlers.get('cave:action')!(client, { action, ...more }),
    };
  });
  type Bot = (typeof bots)[number];
  const near = (a: Spot, b: Spot, d: number) => Math.hypot(a.x - b.x, a.y - b.y) < d;
  const burns = (x: number, y: number) =>
    r.layout.hazards.some((h) => h.damagePerTick > 0 && Math.hypot(x - h.x, (y - h.y) / 0.6) < h.radius + 6);
  const walk = (b: Bot, a: Spot, back = false) => {
    const { p } = b;
    const pace = (r.playerSpeedFor({}, p) * 50) / 1000;
    if (now - b.watch > 1500) {
      if (near(p, b.was, 30) && now > b.round) [b.round, b.turn] = [now + 1200, -b.turn];
      [b.watch, b.was] = [now, { x: p.x, y: p.y }];
    }
    const towards =
      Math.atan2(a.y - p.y, a.x - p.x) + (back ? Math.PI : 0) + (now < b.round ? 1.4 * b.turn : 0);
    for (const off of [0, 0.6, 1.2, 1.8, -0.6, -1.2, -1.8]) {
      const [x, y] = [
        p.x + Math.cos(towards + off * b.turn) * pace,
        p.y + Math.sin(towards + off * b.turn) * pace,
      ];
      if (x < 70 || x > 1210 || y < 100 || y > 724 || !isWalkable(x, y, r.layout.blockers)) continue;
      if (burns(x, y) && !burns(p.x, p.y)) continue;
      [p.x, p.y] = [x, y];
      p.dir =
        Math.abs(Math.cos(towards)) > 0.7 ? (Math.cos(towards) < 0 ? 1 : 2) : Math.sin(towards) < 0 ? 3 : 0;
      return;
    }
  };
  /** Whether this one notices something in time. */
  const sees = (b: Bot, id: number) => {
    if (!b.slow.has(id)) b.slow.set(id, luck() < SKILL + 0.25);
    return b.slow.get(id)!;
  };
  const move = (b: Bot) => {
    const { p } = b;
    const who = r.explorers.get(b.id);
    if (!who || who.hp <= 0 || who.dodge) return;
    const { offer } = who.journey!;
    if (offer) return b.act('pick', { offer: offer.id, option: offer.options.at(-1)!.id });
    if (r.raid.phase !== 'fight') return;
    const foes = r.enemies.filter((e) => e.hp > 0 && !e.hidden);
    if (who.hp < 42 && now - b.sipped > 4200) {
      b.sipped = now;
      b.act('potion', { requestId: `sip-${now}-${b.id}` });
    }
    const { view } = r.wrath;
    if (view) {
      if (view.from !== b.seen) {
        b.seen = view.from;
        const all: Spot[] = view.mode === 'slabs' ? [...view.safe] : [];
        if (view.mode !== 'slabs')
          for (let x = 90; x < 1200; x += 40)
            for (let y = 120; y < 710; y += 40)
              if (isWalkable(x, y, r.layout.blockers) && r.wrath.sheltered({ x, y })) all.push({ x, y });
        const far = (a: Spot) => Math.hypot(a.x - p.x, a.y - p.y);
        b.haven = luck() < SKILL + 0.2 ? (all.sort((a, c) => far(a) - far(c))[0] ?? null) : null;
      }
      if (now > view.from + 500) {
        if (b.haven && !near(p, b.haven, 18)) walk(b, b.haven);
        return;
      }
    }
    const islets = r.tricks.things.filter((t) => t.kind === 'islet');
    if (r.tricks.tide && islets.length) {
      const to = islets.sort(
        (a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y),
      )[0]!;
      if (!near(p, to, 24)) return walk(b, to);
    }
    const marks = r.raid.marks as RaidMark[];
    const mine = marks.find((m) => m.sid === b.id);
    const gather = marks.find((m) => m.kind === 'gather');
    if (
      gather &&
      gather.sid !== b.id &&
      now > gather.from + 600 &&
      sees(b, gather.id) &&
      !near(p, gather, 60)
    )
      return walk(b, gather);
    if (mine?.kind === 'scatter' && now > mine.from + 600 && sees(b, mine.id)) {
      const close = bots
        .filter((o) => o !== b)
        .sort((a, c) => Math.hypot(a.p.x - p.x, a.p.y - p.y) - Math.hypot(c.p.x - p.x, c.p.y - p.y))[0];
      if (close && near(p, close.p, 120)) return walk(b, close.p, true);
    }
    const lies = bots.find((o) => o !== b && (r.explorers.get(o.id)?.hp ?? 1) <= 0 && near(p, o.p, 320));
    if (lies && bots.indexOf(b) % 2 === 0) {
      if (!near(p, lies.p, 50)) return walk(b, lies.p);
      return;
    }
    const threat = foes.find((e) => e.windup > now && e.windup - now < 420 && near(e, p, 210));
    if (threat && now >= who.dodgeCooldownUntil && threat.windup - now < 260 && luck() < SKILL * 0.55) {
      const a = Math.atan2(p.y - threat.y, p.x - threat.x) + (luck() - 0.5);
      return b.act('dodge', { dx: Math.cos(a), dy: Math.sin(a) });
    }
    if (threat && now >= b.swing && luck() < SKILL) return walk(b, threat, true);
    const boss = foes.find((e) => e.isBoss);
    const far = (e: CaveEnemy) =>
      Math.hypot(e.x - p.x, e.y - p.y) * (r.raid.ward && e.kind === 'nest' ? 0.35 : e.isBoss ? 0.7 : 1);
    const foe = [...foes].sort((a, c) => far(a) - far(c))[0] ?? boss;
    if (!foe) return;
    const hand = who.soul?.weapon ?? b.sword;
    const style = swordStyle(hand)!;
    const light = swordHit(hand, style.chain[0]!)!;
    if (now < b.swing) return;
    if (who.changed && !who.changed.spent && near(foe, p, 200)) {
      b.act('attack', { act: style.secret!.act, dir: p.dir });
      b.swing = now + swordHit(hand, style.secret!.act)!.pace;
      return;
    }
    if (who.changed && !who.changed.grand && near(foe, p, 260)) {
      const grand = SOUL_STYLES[SOULS[who.changed.id].weapon].grand!;
      b.act('attack', { act: grand.act, dir: p.dir });
      b.swing = now + swordHit(hand, grand.act)!.pace;
      return;
    }
    if (SOUL && !who.changed && who.combat.energy >= 100 && now >= who.soulReadyAt) {
      b.act('soul');
      b.swing = now + SOUL_TIME.rises;
      return;
    }
    if (!who.changed && who.combat.energy >= 100 && b.style.secret && near(foe, p, 100)) {
      b.act('attack', { act: b.style.secret.act, dir: p.dir });
      b.swing = now + swordHit(b.sword, b.style.secret.act)!.pace;
      return;
    }
    if (near(foe, p, 190) && luck() < 0.12) {
      const can = b.account.arts!.set.filter(
        (id) =>
          (who.combat.cooldowns[id] ?? 0) <= now &&
          who.combat.energy >= ART_SKILLS.find((s) => s.id === id)!.energy &&
          id !== 'step' &&
          (id !== 'guard' || threat) &&
          (id !== 'heal' || who.hp < 60),
      );
      if (can[0]) {
        b.act('cast', { skill: can[Math.floor(luck() * can.length)] });
        b.swing = now + 300;
        return;
      }
    }
    if (now >= b.round && near(foe, p, light.reach * 0.72 + (foe.isBoss ? 14 : 0))) {
      const heavy = b.step % 7 === 6;
      const name = heavy ? style.heavy : style.chain[b.step % style.chain.length]!;
      b.step++;
      b.act('attack', { act: name, dir: undefined });
      // People do not strike like clockwork.
      b.swing = now + swordHit(hand, name)!.pace + 60 + luck() * 200;
    } else walk(b, foe);
  };
  let began = 0;
  let last = 0;
  const limit = now + 16 * 60_000;
  while (now < limit && !['fallen', 'gone'].includes(r.raid.phase)) {
    now += 50;
    if (!began && r.raid.phase === 'fight') began = now;
    for (const b of bots) move(b);
    r.tick(50);
    if (++last % 200 === 0) await new Promise(setImmediate);
  }
  const left = r.raid.boss ? r.raid.boss.hp / r.raid.boss.maxHp : 1;
  room.clock.clear();
  return { won: r.raid.phase === 'fallen', ms: now - began, falls, wipes, wounds, left };
}

const [evenings = '4', ...wanted] = process.argv.slice(2);
async function main() {
  for (const pair of wanted.length ? wanted : ['1:3', '2:3', '3:3', '4:3', '5:3', '6:3']) {
    const [region, people, weapon] = pair.split(':');
    const all: Awaited<ReturnType<typeof evening>>[] = [];
    for (let i = 1; i <= Number(evenings); i++)
      all.push(await evening(Number(region), Number(people), i, weapon));
    const mean = (of: (a: (typeof all)[number]) => number) => all.reduce((n, a) => n + of(a), 0) / all.length;
    const wounds = new Map<string, number>();
    for (const a of all) for (const [k, n] of a.wounds) wounds.set(k, (wounds.get(k) ?? 0) + n);
    const sum = [...wounds.values()].reduce((a, b) => a + b, 0);
    console.log(
      `trum ${region} x${people}${weapon ? ` ${weapon}` : ''}: ha ${all.filter((a) => a.won).length}/${all.length}, ${(mean((a) => a.ms) / 60_000).toFixed(1)} phut, con ${(mean((a) => a.left) * 100).toFixed(0)}%, guc ${mean((a) => a.falls).toFixed(1)}, guc het ${mean((a) => a.wipes).toFixed(1)} |`,
      [...wounds]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k, n]) => `${k} ${Math.round((n / sum) * 100)}%`)
        .join(', '),
    );
  }
  process.exit(0);
}
void main();
