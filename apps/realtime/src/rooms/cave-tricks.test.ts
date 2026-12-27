import {
  caveFloorLayout,
  roomFoes,
  SPIKES_MS,
  TIDE,
  type CaveEnemy,
  type CaveRoomKind,
  type CaveThing,
} from '@cozy/game-data';
import { describe, expect, it, vi } from 'vitest';
import { CaveTricks, type Spot, type TricksHost } from './cave-tricks.js';

function scene(region: number, kind: CaveRoomKind = 'boss') {
  const enemies: CaveEnemy[] = [];
  const player: Spot = { x: 300, y: 408 };
  const host = {
    layout: caveFloorLayout(region * 3),
    enemies,
    region,
    weaponDamage: 10,
    crowd: 1,
    player,
    everyone: [player],
    rng: () => 0.4,
    effect: vi.fn(),
    tell: vi.fn(),
    hurtFoe: vi.fn((foe: CaveEnemy, damage: number) => {
      foe.hp = Math.max(0, foe.hp - damage);
    }),
    hurtPlayer: vi.fn(),
    topOf: (foe: CaveEnemy) => foe.maxHp,
    stun: vi.fn((foe: CaveEnemy, until: number) => {
      foe.recoverUntil = until;
    }),
    shoot: vi.fn(),
    freeNear: (x: number, y: number) => ({ x, y }),
    heal: vi.fn(),
    energy: vi.fn(),
    essence: vi.fn(),
    touch: vi.fn(),
  } satisfies TricksHost;
  const tricks = new CaveTricks(host);
  tricks.enter(kind, [], 0);
  const foes = roomFoes(region, 5, { kind: 'boss' }, () => 0.3).flat();
  const boss = foes[0]!;
  Object.assign(boss, { x: 640, y: 408 });
  enemies.push(boss);
  return { host, tricks, boss, player, enemies };
}

describe('the guardians', () => {
  it('are six, each with a variant of its own, and stand firm', () => {
    const all = [1, 2, 3, 4, 5, 6].map((r) => scene(r).boss);
    expect(all.map((b) => b.bossVariant)).toEqual(['moss', 'amber', 'spore', 'frost', 'magma', 'void']);
    for (const b of all) expect([b.isBoss, b.keeper, b.poise]).toEqual([true, true, 100]);
  });

  it('go down when their stand is worn away, and take more until they are up', () => {
    const { tricks, boss, host } = scene(2);
    tricks.wear(boss, 60, 0);
    expect(boss.downUntil).toBeUndefined();
    tricks.wear(boss, 60, 0);
    expect(host.stun).toHaveBeenCalledOnce();
    expect(tricks.weakness(boss, 100)).toBeGreaterThan(1);
    // Nobody is kept down for ever.
    tricks.wear(boss, 500, 100);
    expect(host.stun).toHaveBeenCalledOnce();
    tricks.update(boss.downUntil! + 1, 50);
    expect(tricks.weakness(boss, 9999)).toBe(1);
  });

  it('the slime loses pieces that heal it when they get back, and weaken it when they do not', () => {
    const { tricks, boss, enemies } = scene(1);
    boss.hp = boss.maxHp * 0.55;
    tricks.wounded(boss, 0);
    const young = enemies.filter((e) => e !== boss);
    expect(young).toHaveLength(4);
    Object.assign(young[0]!, { x: boss.x, y: boss.y });
    const before = boss.hp;
    tricks.lead(young[0]!, vi.fn(), 5000);
    expect(boss.hp).toBeGreaterThan(before);
    expect(young[0]!.hp).toBe(0);
    tricks.fell(young[1]!, 5000);
    expect(boss.poise).toBeLessThan(100);
  });

  it('whoever runs into a pillar is stunned, but not whoever is stopped by the wall or by nothing', () => {
    const { tricks, boss, host } = scene(2);
    const rock = host.layout.obstacles.find((o) => o.kind === 'pillar' || o.kind === 'crystal_spire')!.rect;
    Object.assign(boss, { x: rock.x - 6, y: rock.y + rock.h / 2 });
    tricks.rammed(boss, { x: rock.x - 120, y: boss.y }, 0, 250, 0);
    expect(boss.downUntil).toBe(4000);
    const free = scene(2);
    Object.assign(free.boss, { x: 74, y: 420 });
    free.tricks.rammed(free.boss, { x: 200, y: 420 }, Math.PI, 250, 0);
    expect(free.boss.downUntil).toBeUndefined();
  });

  it('the serpent hides under one mushroom, and striking that one brings her out', () => {
    const { tricks, boss, host } = scene(3);
    expect(tricks.lead(boss, vi.fn(), 10_000)).toBe(true);
    expect(boss.hidden).toBe(true);
    const cap = tricks.things.find((t) => t.stirs)!;
    expect([boss.x, boss.y]).toEqual([cap.x, cap.y]);
    tricks.lead(boss, vi.fn(), 12_000);
    expect(host.shoot).toHaveBeenCalled();
    tricks.struck(cap, (at) => at === cap, 12_100);
    expect(boss.hidden).toBe(false);
    expect(boss.downUntil).toBeGreaterThan(12_100);
  });

  it('nobody finds her: she comes out by herself', () => {
    const { tricks, boss } = scene(3);
    tricks.lead(boss, vi.fn(), 10_000);
    expect(tricks.lead(boss, vi.fn(), 19_000)).toBe(false);
    expect(boss.hidden).toBe(false);
    expect(tricks.things.some((t) => t.stirs)).toBe(false);
  });

  it('a mirror between the two throws the beam back; one that is not does nothing', () => {
    const { tricks, boss, host, player } = scene(4);
    tricks.things = [{ id: 'm', kind: 'mirror', x: 420, y: 408, hp: 2 }];
    expect(tricks.mirrored(boss, player, 0)).toEqual({ x: 420, y: 408 });
    expect(host.hurtFoe).toHaveBeenCalled();
    expect(boss.downUntil).toBeGreaterThan(0);
    tricks.things = [{ id: 'm', kind: 'mirror', x: 420, y: 600, hp: 2 }];
    expect(tricks.mirrored(boss, player, 0)).toBeNull();
  });

  it('the flood burns whoever is not on an islet, and leaves the core open', () => {
    const { tricks, boss, host, player } = scene(5);
    tricks.update(11_001, 50);
    const tide = tricks.tide!;
    expect(tide.from - 11_001).toBe(TIDE.warnMs);
    Object.assign(player, { x: 480, y: 408 });
    tricks.update(tide.from - 10, 50);
    expect(host.hurtPlayer).not.toHaveBeenCalled();
    tricks.update(tide.from + 1, 50);
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
    const islet = tricks.things.find((t) => t.kind === 'islet')!;
    Object.assign(player, { x: islet.x, y: islet.y });
    tricks.update(tide.from + 1000, 50);
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
    tricks.update(tide.until, 50);
    expect(tricks.tide).toBeNull();
    expect(boss.openUntil).toBeGreaterThan(tide.until);
  });

  it('the void only floods at the last', () => {
    const { tricks, boss } = scene(6);
    tricks.update(11_001, 50);
    expect(tricks.tide).toBeNull();
    boss.phase = 3;
    tricks.update(11_050, 50);
    expect(tricks.tide).not.toBeNull();
  });
});

describe('what stands about', () => {
  it('a keg gives warning, then hurts everybody near, and sets off the next', () => {
    const { tricks, boss, host, player } = scene(2);
    tricks.things = [
      { id: 'a', kind: 'keg', x: 620, y: 408, hp: 1 },
      { id: 'b', kind: 'keg', x: 700, y: 408, hp: 1 },
    ];
    tricks.struck(player, (at) => at.x === 620, 0);
    tricks.update(500, 50);
    expect(host.hurtFoe).not.toHaveBeenCalled();
    Object.assign(player, { x: 560, y: 408 });
    tricks.update(1001, 50);
    expect(host.hurtFoe).toHaveBeenCalledWith(boss, 50, expect.any(Number));
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
    expect(tricks.things[1]!.fuse).toBeGreaterThan(1001);
  });

  it('a cart rolls away from the blow, runs over each once, and stops at rock', () => {
    const { tricks, boss, host, player } = scene(1);
    tricks.things = [{ id: 'c', kind: 'cart', x: 560, y: 408, hp: 1 }];
    tricks.struck(player, () => true, 0);
    for (let t = 50; t < 4000; t += 50) tricks.update(t, 50);
    expect(host.hurtFoe.mock.calls.filter(([e]) => e === boss)).toHaveLength(1);
    expect(tricks.things[0]!.roll).toBeUndefined();
    expect(tricks.things[0]!.x).toBeGreaterThan(560);
  });

  it('a rift leads to the other one, and not again at once', () => {
    const { tricks, player } = scene(6, 'hunt');
    const [a, b] = tricks.things.filter((t) => t.kind === 'gate');
    Object.assign(player, { x: a!.x, y: a!.y });
    expect(tricks.through(player, 0)).toEqual({ x: b!.x - 40, y: b!.y + 10 });
    expect(tricks.through(player, 100)).toBeNull();
  });

  it('fire sets kegs off, bursts caps and wakes stones of thunder, but leaves jars alone', () => {
    const { tricks, host } = scene(2, 'rest');
    const thing = (kind: CaveThing['kind'], x: number): CaveThing => ({ id: kind, kind, x, y: 400, hp: 1 });
    const [keg, cap, spark, urn, far] = [
      thing('keg', 300),
      thing('cap', 330),
      thing('spark', 360),
      thing('urn', 320),
      { ...thing('keg', 900), id: 'far' },
    ];
    tricks.things = [keg!, cap!, spark!, urn!, far!];
    expect(tricks.flare({ x: 320, y: 400 }, 60, 0)).toBe(true);
    expect(keg!.fuse).toBeGreaterThan(0);
    expect([cap!.hp, spark!.hp, urn!.hp, far!.fuse]).toEqual([0, 0, 1, undefined]);
    expect(host.energy).toHaveBeenCalled();
  });

  it('small things give what they hold, and a trap springs on whoever stands there by then', () => {
    const { tricks, host, player, enemies } = scene(2, 'rest');
    enemies.length = 0;
    const all = (): boolean => true;
    tricks.things = [{ id: 'b', kind: 'bloom', x: 300, y: 400, hp: 1 }];
    tricks.struck(player, all, 0);
    expect(host.heal).toHaveBeenCalledOnce();
    tricks.struck(player, all, 10);
    expect(host.heal).toHaveBeenCalledOnce();
    const trap: CaveThing = { id: 's', kind: 'spikes', x: player.x, y: player.y, hp: 1 };
    tricks.things = [trap];
    tricks.update(0, 50);
    expect(trap.stirs).toBe(true);
    expect(host.hurtPlayer).not.toHaveBeenCalled();
    tricks.update(SPIKES_MS.warn, 50);
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
    // It has to be set again first.
    tricks.update(SPIKES_MS.warn + 100, 50);
    tricks.update(SPIKES_MS.warn + 900, 50);
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
    // Whoever steps off in time is not hurt.
    tricks.update(SPIKES_MS.warn + SPIKES_MS.back, 50);
    player.x += 200;
    tricks.update(SPIKES_MS.warn * 2 + SPIKES_MS.back, 50);
    expect(host.hurtPlayer).toHaveBeenCalledOnce();
  });
});
