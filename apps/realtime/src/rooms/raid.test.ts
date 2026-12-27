import {
  gatherHurts,
  gatherNeeds,
  getCaveWeapon,
  WEAPON_WEIGHS,
  weaponFamily,
  pillarCount,
  RAID,
  WORLD_BOSS,
  worldBossComes,
  worldBossOf,
  worldBossTurn,
  worldDamage,
  weaponPace,
} from '@cozy/game-data';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Raid, type RaidBoss, type RaidFighter, type RaidHost } from './raid.js';

const evening = worldBossComes(Date.parse('2026-12-26T05:00:00Z'));

describe('the guardian of the world', () => {
  let here: RaidFighter[], boss: RaidBoss, pillars: { id: string; x: number; y: number }[], now: number;
  let raid: Raid, busy: boolean;
  const host = {
    hurt: vi.fn(),
    say: vi.fn(),
    burst: vi.fn(),
    stagger: vi.fn(),
    servants: vi.fn(),
    enrage: vi.fn(),
    reward: vi.fn(),
  };
  const pass = (ms: number) => {
    for (const end = now + ms; now < end;) raid.update((now += 50), boss?.hp <= 0);
  };
  const come = (...ids: string[]) => {
    here = ids.map((id, i) => ({ sid: id, userId: id, name: id, x: 300 + i * 200, y: 400 }));
  };
  beforeEach(() => {
    vi.clearAllMocks();
    busy = false;
    pillars = [];
    come('an');
    let seed = 7;
    raid = new Raid(
      {
        ...host,
        rng: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
        come: (hp) => (boss = { x: 600, y: 400, hp, maxHp: hp }),
        standing: () => here,
        busy: () => busy,
        raisePillars: (count) =>
          void (pillars = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, x: 0, y: 0 }))),
        pillars: () => pillars,
        dropPillars: () => void (pillars = []),
        healBoss: (much) => void (boss.hp = Math.min(boss.maxHp, boss.hp + much)),
      } satisfies RaidHost,
      worldBossTurn(evening),
      'Trùm',
    );
    now = evening - 60_000;
  });
  const wake = (...ids: string[]) => {
    come(...ids);
    now = evening;
    pass(100);
  };

  it('comes at eight in the evening, another one each day', () => {
    expect(new Date(evening).toISOString()).toBe('2026-12-26T13:00:00.000Z');
    const six = Array.from({ length: 6 }, (_, i) => worldBossOf(`2026-12-2${i}`).region);
    expect(new Set(six).size).toBe(6);
    now = evening - WORLD_BOSS.warnMs - 5000;
    pass(1000);
    expect(raid.phase).toBe('closed');
    pass(5000);
    expect(raid.view('an')).toMatchObject({ phase: 'soon', until: evening });
    now = evening;
    pass(100);
    expect(raid.phase).toBe('fight');
  });

  it('is hurt as much by every weapon in the same time, and more by one that was tempered', () => {
    const second = (weapon: string, temper = 0) => worldDamage(weapon, temper) * weaponPace(weapon);
    // Beside what its kind pays or gets for the way it is fought with.
    for (const weapon of ['training', 'mace_iron', 'shield_turtle', 'bow_light', 'dagger_night'])
      expect(second(weapon) / second('frost'), weapon).toBeCloseTo(
        WEAPON_WEIGHS[weaponFamily(getCaveWeapon(weapon).swordItemId)].might,
        1,
      );
    expect(second('frost', 5) / second('frost')).toBeCloseTo(1.2, 1);
  });

  it('grows with those who fight it, and keeps what was struck off', () => {
    wake('an', 'binh');
    raid.dealt(here[0]!, 10);
    boss.hp = boss.maxHp / 2;
    const alone = boss.maxHp;
    raid.dealt(here[1]!, 10);
    expect(boss.maxHp).toBeCloseTo(alone * (1 + WORLD_BOSS.perFriend), -1);
    expect(boss.hp / boss.maxHp).toBeCloseTo(0.5, 3);
  });

  it('asks for several to bear one blow together, and hurts them badly when too few come', () => {
    expect([1, 2, 5, 8, 30].map(gatherNeeds)).toEqual([1, 2, 3, 4, 6]);
    expect(gatherHurts(3, 3)).toBe(RAID.gather.shared);
    expect(gatherHurts(1, 3)).toBe(RAID.gather.alone);
    expect(gatherHurts(2, 3)).toBeGreaterThan(gatherHurts(3, 3));
    wake('an', 'binh', 'chi');
    pass(11_000);
    const [mark] = raid.marks;
    expect(mark).toMatchObject({ kind: 'gather', needs: 2, inside: 1 });
    for (const f of here) [f.x, f.y] = [700, 300];
    pass(RAID.gather.warnMs + 100);
    expect(host.hurt).toHaveBeenCalledTimes(3);
    expect(host.hurt).toHaveBeenCalledWith(mark!.sid, RAID.gather.shared, 'Tụ Lực', true);
  });

  it('then hangs something over them that hurts whoever stands near', () => {
    wake('an', 'binh', 'chi');
    pass(11_000 + RAID.gather.warnMs);
    host.hurt.mockClear();
    pass(RAID.marksEveryMs - RAID.gather.warnMs + 200);
    expect(raid.marks.map((m) => m.kind)).toEqual(['scatter', 'scatter']);
    const [first] = raid.marks;
    // It goes where they go.
    const who = here.find((f) => f.sid === first!.sid)!;
    who.x += 40;
    pass(50);
    expect(first!.x).toBe(who.x);
    pass(RAID.scatter.warnMs);
    expect(host.hurt).toHaveBeenCalledTimes(2);
    expect(host.hurt).toHaveBeenCalledWith(first!.sid, RAID.scatter.own, 'Tản Lực', false);
  });

  it('never asks somebody who is alone to share', () => {
    wake('an');
    pass(60_000);
    expect(host.burst.mock.calls.every(([, , label]) => label === '')).toBe(true);
    expect(host.burst).toHaveBeenCalled();
  });

  it('hides behind a ward until its pillars are down, and lies there afterwards', () => {
    wake('an', 'binh');
    raid.dealt(here[0]!, 1);
    boss.hp = boss.maxHp * 0.59;
    busy = true;
    pass(200);
    expect(raid.ward).toBeNull();
    busy = false;
    pass(200);
    expect(pillars).toHaveLength(pillarCount(1));
    expect(raid.takes).toBe(RAID.ward.takes);
    const before = boss.hp;
    pass(3000);
    expect(boss.hp).toBeGreaterThan(before);
    pillars = [];
    pass(50);
    expect(raid.takes).toBe(1);
    expect(host.stagger).toHaveBeenCalledWith(RAID.ward.downMs, now);
  });

  it('bursts over everybody when the pillars are left standing', () => {
    wake('an', 'binh');
    raid.dealt(here[0]!, 1);
    boss.hp = boss.maxHp * 0.5;
    pass(RAID.ward.ms + 300);
    expect(host.hurt).toHaveBeenCalledWith('an', RAID.ward.bursts, 'Kết Giới', true);
    expect(host.hurt).toHaveBeenCalledWith('binh', RAID.ward.bursts, 'Kết Giới', true);
    expect(pillars).toEqual([]);
    expect(host.stagger).not.toHaveBeenCalled();
  });

  it('gets health back when nobody stands any more', () => {
    wake('an');
    raid.dealt(here[0]!, 1);
    boss.hp = boss.maxHp * 0.7;
    raid.allDown();
    expect(boss.hp / boss.maxHp).toBeCloseTo(0.7 + RAID.allDownHeals);
  });

  it('never gets back what was won by breaking a ward', () => {
    wake('an', 'binh');
    raid.dealt(here[0]!, 1);
    expect(raid.top).toBe(boss.maxHp);
    boss.hp = boss.maxHp * 0.59;
    pass(200);
    pillars = [];
    pass(100);
    expect(raid.top / boss.maxHp).toBeCloseTo(RAID.wardAt[0] + RAID.wardKeeps, 3);
    boss.hp = boss.maxHp * 0.29;
    pass(200);
    expect(pillars.length).toBeGreaterThan(0);
    pillars = [];
    pass(100);
    expect(raid.top / boss.maxHp).toBeCloseTo(RAID.wardAt[1] + RAID.wardKeeps, 3);
  });

  it('is as strong as ever for whoever comes after everybody has gone', () => {
    wake('an', 'binh');
    here.forEach((f) => raid.dealt(f, 5));
    boss.hp = 100;
    raid.startOver(now);
    expect(boss.hp).toBe(boss.maxHp);
    expect(raid.fighters).toBe(0);
  });

  it('thanks everybody who took a real part, once', () => {
    wake('an', 'binh', 'chi');
    raid.dealt(here[0]!, 90_000);
    raid.dealt(here[1]!, 60_000);
    raid.dealt(here[2]!, 50);
    boss.hp = 0;
    pass(200);
    expect(raid.phase).toBe('fallen');
    expect(host.reward).toHaveBeenCalledTimes(1);
    expect(host.reward).toHaveBeenCalledWith('2026-12-26', ['an', 'binh']);
    pass(20_000);
    expect(host.reward).toHaveBeenCalledTimes(1);
    expect(raid.over).toBe(true);
  });

  it('rages for the last two minutes and then goes back to sleep', () => {
    wake('an');
    now = evening + WORLD_BOSS.staysMs - WORLD_BOSS.lastMs;
    pass(100);
    expect(host.enrage).toHaveBeenCalledTimes(1);
    now = evening + WORLD_BOSS.staysMs;
    pass(100);
    expect(raid.phase).toBe('gone');
    expect(host.reward).not.toHaveBeenCalled();
    pass(20_000);
    expect(raid.over).toBe(true);
  });

  it('is awaited tonight, and tomorrow once tonight is over', () => {
    const tonight = worldBossTurn(evening - 6 * 3_600_000);
    expect(tonight).toMatchObject({ day: '2026-12-26', comes: evening, opens: evening - WORLD_BOSS.warnMs });
    expect(worldBossTurn(tonight.ends - 1)).toEqual(tonight);
    expect(worldBossTurn(tonight.ends).day).toBe('2026-12-27');
  });

  it('may come every few minutes to be tried out, each time another one', () => {
    const turns = Array.from({ length: 6 }, (_, i) => worldBossTurn(evening + i * 20 * 60_000, 20));
    expect(new Set(turns.map((t) => t.region)).size).toBe(6);
    expect(new Set(turns.map((t) => t.day)).size).toBe(6);
  });
});
