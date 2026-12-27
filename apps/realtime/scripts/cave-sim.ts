/**
 * Goes on expeditions by itself, much faster than the clock, to see how long rooms take and how often one falls:
 *   tsx scripts/cave-sim.ts [runs] [region:weapon ...]
 * The room is the real one; only the walking, the network and the clock are made up.
 */
import type { Client } from '@colyseus/core';
import {
  ART_SKILLS,
  CAVE_REGIONS,
  caveArts,
  caveMods,
  DEFAULT_APPEARANCE,
  emptyCaveResources,
  FIRST_SET,
  GEM_ELEMENT_IDS,
  gemDef,
  getCaveWeapon,
  isDrawnShot,
  isWalkable,
  resonances,
  SOUL_IDS,
  SOUL_STYLES,
  SOUL_TIME,
  SOULS,
  swordHit,
  swordStyle,
  weaponElement,
  type CaveAccount,
  type CaveEnemy,
  type GemElement,
} from '@cozy/game-data';
import { PlayerState, RoomState } from '../src/schema.js';
import { BaseRoom, setDeps } from '../src/rooms/base.js';
import { CaveRoom } from '../src/rooms/cave.js';

let now = 1_000_000;
Date.now = () => now;
const proto = BaseRoom.prototype as unknown as Record<string, unknown>;
proto.setup = () => undefined;
proto.tick = () => undefined;
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

interface Inside {
  floor: number;
  hp: number;
  maxHp: number;
  open: boolean;
  enemies: CaveEnemy[];
  chest: { x: number; y: number; opened: boolean; unlocked: boolean };
  wrath: {
    view: { from: number; mode: string; safe: { x: number; y: number }[] } | null;
    sheltered(at: { x: number; y: number }): boolean;
  };
  ores: { x: number; y: number; hp: number }[];
  doors: { id: string; kind: string; x: number; y: number }[];
  task: { kind: string; goal?: string; uses: number; altar: { x: number; y: number } | null };
  who: {
    used: number;
    soul: { weapon: string } | null;
    changed: { id: (typeof SOUL_IDS)[number]; spent: boolean; grand: boolean } | null;
    soulReadyAt: number;
  };
  layout: {
    hazards: { x: number; y: number; radius: number; damagePerTick: number }[];
    blockers: never[];
    shrinePos: { x: number; y: number } | null;
  };
  tricks: {
    things: { kind: string; x: number; y: number; hp: number; stirs?: boolean }[];
    tide: { from: number; until: number } | null;
    dry(at: { x: number; y: number }): boolean;
  };
  journey: {
    offer: {
      id: string;
      kind: string;
      options: { id: string; barred?: string; gem?: { id: never } }[];
    } | null;
    state: { gems: never[]; room: number; layoutFloor: number; door: { kind: string; goal?: string } };
  } | null;
  combat: { energy: number; busy: boolean; cooldowns: Partial<Record<string, number>> };
  dodgeCooldownUntil: number;
  nextAction: number;
  rng: () => number;
  dodge: unknown;
  playerSpeedFor(d: unknown, p: PlayerState): number;
  tick(ms: number): void;
}
interface Room {
  what: string;
  seconds: number;
  hurt: number;
}
const COOL = 4200;
const DEPTH = Number(process.env.DEPTH ?? 0);
/** NOART=1 leaves the techniques of the dojo alone. */
const USES_ARTS = !process.env.NOART;
/** KNOWN=0 is somebody new; by default they have the four of the dojo, at the level given. */
const LEVEL = Number(process.env.KNOWN ?? 1);
const SOUL = SOUL_IDS.find((id) => id === process.env.SOUL) ?? null;
const wounds = new Map<string, number>();
const sent = { bytes: 0, times: 0 };

export async function expedition(region: number, weapon: string, seed: number) {
  const luck = dice(seed * 7919 + 11);
  const account: CaveAccount = {
    weapon,
    resources: emptyCaveResources(),
    coin: 0,
    potions: 4,
    highestFloor: 18,
    temper: {},
    essence: 0,
    // DEPTH=2 goes down into the Abyss, ARTS='{"seals":[1,5]}' with what one has made of oneself.
    arts: caveArts({
      known: Object.fromEntries(FIRST_SET.map((id) => [id, LEVEL])),
      set: FIRST_SET,
      // SOUL=seraph (or bao, dream) turns into that soul whenever that can be done.
      souls: SOUL ? [SOUL] : [],
      soul: SOUL,
      depth: Object.fromEntries(CAVE_REGIONS.map((r) => [r.region, DEPTH - 1])),
      ...(JSON.parse(process.env.ARTS ?? '{}') as object),
    }),
  };
  if (DEPTH) account.temper = { [weapon]: 5 };
  setDeps({
    api: {
      cave: async (r: { action: string }) => {
        if (r.action === 'use_potion') account.potions--;
        return { ...account };
      },
    },
    redis: {},
  } as never);
  const room = new CaveRoom();
  room.setState(new RoomState());
  const handlers = new Map<string, (c: Client, m: unknown) => void>();
  Object.assign(room, {
    onMessage: (t: string, f: never) => (handlers.set(t, f), room),
    broadcast: (t: string, m: unknown) => {
      if (t === 'cave:state') {
        sent.times++;
        if (sent.times % 50 === 0) sent.bytes += JSON.stringify(m).length * 50;
      }
      return true;
    },
  });
  let ended = '';
  const client = {
    sessionId: 's',
    send: (t: string, m: { end: string }) => void (t === 'cave:summary' && (ended = m.end)),
  } as unknown as Client;
  room.clients.push(client);
  const p = new PlayerState();
  p.userId = 'sim';
  p.appearance = JSON.stringify(DEFAULT_APPEARANCE);
  room.state.players.set('s', p);
  room.onCreate({ ownerId: 'sim-owner' });
  const r = room as unknown as Inside & { account: CaveAccount };
  r.account = account;
  r.rng = dice(seed * 104729 + 3);
  // What the health goes to, and how much is sent over the line.
  const inner = room as unknown as { applyPlayerDamage(...a: unknown[]): unknown };
  const strike = inner.applyPlayerDamage.bind(room);
  inner.applyPlayerDamage = (...a) => {
    const before = r.hp;
    const out = strike(...a);
    const name = `${String(a[3])}:${String(a[4] ?? '')}:${String(a[1])}`;
    wounds.set(name, (wounds.get(name) ?? 0) + before - r.hp);
    return out;
  };
  const act = (action: string, more = {}) => handlers.get('cave:action')!(client, { action, ...more });
  const element: GemElement =
    (process.env.ELEMENT as GemElement) ?? weaponElement(weapon) ?? GEM_ELEMENT_IDS[seed % 6]!;
  act('start_trip', { region, element, depth: DEPTH });
  // A day like any other, unless another omen or meal is to be tried: OMEN=trang_mau DISH=com_nam.
  Object.assign(
    (r.journey as unknown as { mods: object }).mods,
    caveMods(process.env.DISH, process.env.OMEN),
  );

  const rooms: Room[] = [];
  let [at, since, hp, step, sipped, turn] = ['', now, 100, 0, 0, 1];
  let swing = 0;
  let letGoAt = 0;
  let seenWrath = 0;
  let haven: { x: number; y: number } | null = null;
  let still = 0;
  // A rock between the two of them: goes round it for a while.
  let [health, hitAt] = [0, now];
  let [round, watch, was] = [0, now, { x: 0, y: 0 }];
  const near = (a: { x: number; y: number }, d: number) => Math.hypot(a.x - p.x, a.y - p.y) < d;
  const burns = (x: number, y: number) =>
    r.layout.hazards.some((h) => h.damagePerTick > 0 && Math.hypot(x - h.x, (y - h.y) / 0.6) < h.radius + 6);
  const walk = (a: { x: number; y: number }, ms: number, back = false) => {
    const pace = (r.playerSpeedFor({}, p) * ms) / 1000;
    if (now - watch > 1500) {
      if (Math.hypot(p.x - was.x, p.y - was.y) < 30 && now > round) {
        round = now + 1400;
        turn = -turn;
      }
      [watch, was] = [now, { x: p.x, y: p.y }];
    }
    const towards = Math.atan2(a.y - p.y, a.x - p.x) + (back ? Math.PI : 0) + (now < round ? 1.5 * turn : 0);
    const free = (x: number, y: number) =>
      x > 70 &&
      x < 1210 &&
      y > 100 &&
      y < 724 &&
      isWalkable(x, y, r.layout.blockers) &&
      !(burns(x, y) && !burns(p.x, p.y));
    for (const off of [0, 0.6 * turn, 1.2 * turn, 1.8 * turn, -0.6 * turn, -1.2 * turn, -1.8 * turn]) {
      const [x, y] = [p.x + Math.cos(towards + off) * pace, p.y + Math.sin(towards + off) * pace];
      if (!free(x, y)) continue;
      p.x = x;
      p.y = y;
      p.dir =
        Math.abs(Math.cos(towards)) > 0.7 ? (Math.cos(towards) < 0 ? 1 : 2) : Math.sin(towards) < 0 ? 3 : 0;
      if (Math.abs(off) > 1 && luck() < 0.03) turn = -turn;
      return;
    }
  };
  const e260 = (e: CaveEnemy) => e.windup - now < 260;
  const limit = now + 20 * 60_000;
  while (r.journey && !ended && now < limit) {
    // What is in the hands changes with whoever they are.
    const held = r.who.soul?.weapon ?? getCaveWeapon(weapon).swordItemId;
    const style = swordStyle(held)!;
    const chain = style.chain as readonly string[];
    const close = swordHit(held, chain[0]!)!.reach * 0.71;
    const { state, offer } = r.journey;
    const key = `${state.room}`;
    if (key !== at) {
      at = key;
      since = now;
      hp = r.hp;
      still = 0;
    }
    if (offer) {
      now += 1200;
      const mine = resonances(state.gems, weapon as never);
      const best = [...offer.options.entries()]
        .filter(([, o]) => !o.barred)
        .map(([i, o]) => {
          const e = o.gem ? gemDef(o.gem.id).element : null;
          const good = e === element ? 3 : e && mine.includes(e) ? 2 : e ? 1 : 0;
          const wise =
            o.id === 'drink'
              ? r.hp < r.maxHp * 0.65
                ? 9
                : 0
              : o.id === 'home'
                ? 9
                : o.id === 'melt'
                  ? 1.5
                  : o.id === 'leave'
                    ? 0.5
                    : good;
          return [offer.kind === 'swap' && o.gem ? 3 - good : wise, i] as const;
        })
        .sort((a, b) => b[0] - a[0])[0]!;
      act('pick', { offer: offer.id, option: offer.options[best[1]]!.id });
      continue;
    }
    now += 50;
    if (letGoAt && now >= letGoAt) {
      letGoAt = 0;
      act('loose', {});
    }
    if (!r.dodge) {
      const foes = r.enemies.filter((e) => e.hp > 0 && !e.hidden);
      const islets = r.tricks.things.filter((t) => t.kind === 'islet');
      const cap = r.tricks.things.find((t) => t.kind === 'cap' && t.stirs);
      // The nests first, unless something is upon them.
      const far = (e: CaveEnemy) => Math.hypot(e.x - p.x, e.y - p.y) * (e.kind === 'nest' ? 0.5 : 1);
      const foe = foes.sort((a, b) => far(a) - far(b))[0];
      const whole = foes.reduce((n, e) => n + e.hp, 0);
      if (whole !== health) [health, hitAt] = [whole, now];
      else if (now - hitAt > 4000) {
        // Striking at a rock: goes somewhere else.
        [round, hitAt, swing] = [now + 900, now, now];
        turn = -turn;
      }
      const { view } = r.wrath;
      if (view && view.from !== seenWrath) {
        seenWrath = view.from;
        // One time in six it does not see where to go.
        const all: { x: number; y: number }[] = [];
        if (view.mode === 'slabs') all.push(...view.safe);
        else
          for (let x = 90; x < 1200; x += 30)
            for (let y = 120; y < 710; y += 30)
              if (isWalkable(x, y, r.layout.blockers) && r.wrath.sheltered({ x, y })) all.push({ x, y });
        const far = (a: { x: number; y: number }) => Math.hypot(a.x - p.x, a.y - p.y);
        haven = luck() < 0.17 ? null : (all.sort((a, b) => far(a) - far(b))[0] ?? null);
      }
      if (view && now > view.from + 500) {
        if (haven && !near(haven, 16)) walk(haven, 50);
      } else if (r.tricks.tide && islets.length) {
        const to = islets.sort(
          (a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y),
        )[0]!;
        if (!near(to, 24)) walk(to, 50);
        if (r.hp < r.maxHp * 0.4 && account.potions > 0 && now - sipped > COOL) {
          sipped = now;
          act('potion', { requestId: `sip-${now}-${seed}` });
          await new Promise(setImmediate);
        }
      } else if (cap && now >= swing) {
        // Takes a while to see which one it is.
        if (!near(cap, 60)) walk(cap, 30);
        else {
          p.dir = Math.abs(cap.x - p.x) > Math.abs(cap.y - p.y) ? (cap.x < p.x ? 1 : 2) : cap.y < p.y ? 3 : 0;
          act('attack', { act: chain[0], dir: p.dir });
          swing = now + 500;
        }
      } else if (!r.open && foe) {
        const threat = foes.find((e) => e.windup > now && e.windup - now < 420 && near(e, 210));
        if (r.hp < r.maxHp * 0.4 && account.potions > 0 && now - sipped > COOL) {
          sipped = now;
          act('potion', { requestId: `sip-${now}-${seed}` });
          await new Promise(setImmediate);
        }
        // Sees four of five blows coming.
        if (threat && now >= r.dodgeCooldownUntil && e260(threat) && luck() < 0.35) {
          const a = Math.atan2(p.y - threat.y, p.x - threat.x) + (luck() - 0.5);
          act('dodge', { dx: Math.cos(a), dy: Math.sin(a) });
        } else if (r.who.changed && !r.who.changed.spent && now >= swing && near(foe, 200)) {
          act('attack', { act: style.secret!.act, dir: p.dir });
          swing = now + swordHit(held, style.secret!.act)!.pace;
        } else if (r.who.changed && !r.who.changed.grand && now >= swing && foes.length > 2) {
          const grand = SOUL_STYLES[SOULS[r.who.changed.id].weapon].grand!;
          act('attack', { act: grand.act, dir: p.dir });
          swing = now + swordHit(held, grand.act)!.pace;
        } else if (SOUL && !r.who.changed && r.combat.energy >= 100 && now >= r.who.soulReadyAt) {
          act('soul');
          swing = now + SOUL_TIME.rises;
        } else if (!r.who.changed && r.combat.energy >= 100 && style.secret && near(foe, 100)) {
          act('attack', { act: style.secret.act, dir: p.dir });
          swing = now + swordHit(held, style.secret.act)!.pace;
        } else if (USES_ARTS && now >= swing && near(foe, 190) && luck() < 0.12) {
          // Whatever is ready, but health only when it is wanted and the shell only against a blow.
          const can = account.arts!.set.filter(
            (id) =>
              (r.combat.cooldowns[id] ?? 0) <= now &&
              r.combat.energy >= ART_SKILLS.find((s) => s.id === id)!.energy &&
              (id !== 'heal' || r.hp < r.maxHp * 0.6) &&
              (id !== 'guard' || threat) &&
              (id !== 'spin' || near(foe, 110)) &&
              id !== 'step',
          );
          if (can[0]) {
            act('cast', { skill: can[Math.floor(luck() * can.length)] });
            swing = now + 300;
          }
        } else if (r.task.altar && !near(r.task.altar, 55) && !(threat && luck() < 0.5)) {
          // Back into the ring; whoever wants something comes there.
          walk(r.task.altar, 50);
        } else if (threat && now >= swing && luck() < 0.6) {
          // Out of the circle on foot, when leaping is not to be had.
          walk(threat, 50, true);
        } else if (now >= swing) {
          if (now >= round && near(foe, close + (foe.isBoss ? 14 : 0))) {
            const heavy = step % 7 === 6;
            const name = heavy ? style.heavy : chain[step % chain.length]!;
            step++;
            const hit = swordHit(held, name)!;
            if (isDrawnShot(held, name)) {
              // An archer pulls the string nearly all the way.
              act('attack', { act: name, dir: undefined, draw: true });
              letGoAt = now + 900 + luck() * 150;
              swing = letGoAt + hit.pace - hit.lands[0]! + luck() * 80;
            } else {
              act('attack', { act: name, dir: undefined });
              swing = now + hit.pace + luck() * 120;
            }
          } else walk(foe, 50);
        }
      } else if (r.task.altar && !r.open) {
        if (!near(r.task.altar, 40)) walk(r.task.altar, 50);
      } else if (r.open) {
        if (!r.chest.opened && r.chest.unlocked) {
          if (near(r.chest, 60)) act('interact');
          else walk(r.chest, 50);
        } else if (
          r.task.uses > r.who.used &&
          r.layout.shrinePos &&
          still < 160 &&
          r.task.kind !== 'trader'
        ) {
          if (near(r.layout.shrinePos, 60)) act('interact');
          else walk(r.layout.shrinePos, 50);
          still++;
        } else {
          const seconds = (now - since) / 1000;
          const door =
            r.doors.find((d) => d.kind === 'rest' && r.hp < r.maxHp * 0.7) ??
            r.doors.find((d) => d.kind === 'elite' && r.hp > r.maxHp * 0.6) ??
            r.doors.find((d) => d.kind === 'hunt') ??
            r.doors[0]!;
          if (near(door, 50)) {
            const what = `${state.door.kind}${state.door.goal ? `-${state.door.goal}` : ''}`;
            act('interact');
            if (!r.journey || `${r.journey.state.room}` !== at || r.journey.offer)
              rooms.push({ what, seconds, hurt: hp - r.hp });
          } else walk(door, 50);
        }
      }
    }
    r.tick(50);
  }
  if (!ended && r.journey)
    console.log(
      `KET ${region} ${weapon} seed ${seed}: phong ${r.journey.state.room} ${r.task.kind} ${r.task.goal ?? ''} open ${r.open} o ${p.x.toFixed(0)},${p.y.toFixed(0)} rocks ${r.journey.state.layoutFloor}`,
      r.enemies
        .filter((e) => e.hp > 0)
        .map((e) => `${e.kind}@${e.x.toFixed(0)},${e.y.toFixed(0)}:${e.hp}`)
        .join(' '),
      r.open ? JSON.stringify([r.chest, r.doors]) : '',
    );
  return { ended: ended || 'lost', rooms, potions: 4 - account.potions };
}

const [runs = '6', ...pairs] = process.argv.slice(2);
const fit = ['training', 'iron', 'crystal', 'ancient', 'flame', 'frost'];
async function main() {
  const wanted = pairs.length
    ? pairs.map((x) => x.split(':') as [string, string])
    : CAVE_REGIONS.map((r, i) => [String(r.region), fit[i]!]);
  for (const [region, weapon] of wanted) {
    const all = [];
    for (let i = 1; i <= Number(runs); i++)
      all.push(await expedition(Number(region), weapon!, i + Number(process.env.FROM ?? 0)));
    const by = new Map<string, Room[]>();
    for (const room of all.flatMap((a) => a.rooms)) by.set(room.what, [...(by.get(room.what) ?? []), room]);
    const mean = (list: number[]) => (list.reduce((a, b) => a + b, 0) / Math.max(1, list.length)).toFixed(0);
    const home = all.filter((a) => a.ended === 'home').length;
    console.log(
      `vung ${region} ${weapon!.padEnd(14)} ve ${home}/${all.length}, phong ${mean(all.map((a) => a.rooms.length))}, binh ${mean(all.map((a) => a.potions))}, phut ${(Number(mean(all.map((a) => a.rooms.reduce((x, y) => x + y.seconds, 0)))) / 60).toFixed(1)} |`,
      process.env.SHORT
        ? `giay ${mean(all.map((a) => a.rooms.reduce((x, y) => x + y.seconds, 0) / Math.max(1, a.rooms.length)))} trum ${mean((by.get('boss') ?? []).map((x) => x.seconds))} mat ${mean(all.map((a) => a.rooms.reduce((x, y) => x + Math.max(0, y.hurt), 0) + 45 * a.potions))}`
        : [...by]
            .map(([k, v]) => `${k} ${mean(v.map((x) => x.seconds))}s -${mean(v.map((x) => x.hurt))}`)
            .join(', '),
    );
  }
  if (process.env.WHY) {
    const all = [...wounds].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const sum = all.reduce((n, [, x]) => n + x, 0);
    console.log(
      all
        .slice(0, 12)
        .map(([k, n]) => `${k} ${Math.round((n / sum) * 100)}%`)
        .join(', '),
    );
    console.log(`goi trang thai: ${Math.round(sent.bytes / sent.times)} byte moi lan`);
  }
  process.exit(0);
}
void main();
