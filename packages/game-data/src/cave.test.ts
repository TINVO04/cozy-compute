import { describe, expect, it } from 'vitest';
import {
  CAVE_BIOMES,
  CAVE_BLESSINGS,
  CAVE_BLOCKERS,
  CAVE_CHECKPOINTS,
  CAVE_COMBO,
  CAVE_DIFFICULTY_TIERS,
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_HEIGHT,
  CAVE_MAX_FLOOR,
  CAVE_POTION,
  CAVE_RESOURCES,
  CAVE_SHOP,
  CAVE_SPAWN,
  CAVE_STAIRS,
  CAVE_SWORD_LADDER,
  CAVE_WEAPONS,
  CAVE_WIDTH,
  canSelectCaveFloor,
  caveActiveBoss,
  caveAttackGeometry,
  caveAttackShape,
  caveBiomeForFloor,
  caveComboTier,
  caveDifficultyTierForFloor,
  caveDodgeDestination,
  caveEliteAffixForFloor,
  caveEnemyLoot,
  caveFloor,
  caveFloorChest,
  caveFloorLayout,
  caveOreLoot,
  caveSaleValue,
  emptyCaveResources,
  getBienHoaDateKey,
  rollCaveBlessingChoices,
  unlockedCaveCheckpoints,
  type CaveEnemyKind,
} from './cave.js';
import { SWORDS } from './items.js';
import { getTownReturnSpawn, MAP_HEIGHT, MAP_WIDTH, SPAWN, type Rect } from './map.js';
import { martialDamage } from './martial.js';
import { isWalkable } from './movement.js';

/** Grid BFS helper verifying walkability connectivity from `start` on a 16px grid. */
function reachableGrid(
  start: { x: number; y: number },
  width: number,
  height: number,
  blockers: Rect[],
  step = 16,
): Set<string> {
  const sx = Math.round(start.x / step);
  const sy = Math.round(start.y / step);
  const queue: { x: number; y: number }[] = [{ x: sx, y: sy }];
  const seen = new Set<string>([`${sx},${sy}`]);

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.x + dx!;
      const ny = cur.y + dy!;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      const wx = nx * step;
      const wy = ny * step;
      if (wx <= 0 || wy <= 0 || wx >= width || wy >= height) continue;
      if (!isWalkable(wx, wy, blockers)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function isReachablePoint(
  seen: Set<string>,
  target: { x: number; y: number },
  step = 16,
  radiusSteps = 2,
): boolean {
  const tx = Math.round(target.x / step);
  const ty = Math.round(target.y / step);
  for (let dx = -radiusSteps; dx <= radiusSteps; dx++) {
    for (let dy = -radiusSteps; dy <= radiusSteps; dy++) {
      if (seen.has(`${tx + dx},${ty + dy}`)) return true;
    }
  }
  return false;
}

describe('cave maps, 6 biomes, roguelite systems and economy', () => {
  it('connects town spawn to the east road exit and returns outside its trigger', () => {
    const seen = reachableGrid(SPAWN, MAP_WIDTH, MAP_HEIGHT, undefined as unknown as Rect[], 16);
    let found = false;
    for (const key of seen) {
      const [x, y] = key.split(',').map(Number);
      if (x! * 16 >= 1488 && y! * 16 >= 330 && y! * 16 <= 374) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
    const back = getTownReturnSpawn('cave');
    expect(isWalkable(back.x, back.y)).toBe(true);
    expect(back.x).toBeLessThan(1488);
  });

  it('validates Floor 0 camp layout, walkability, connectivity and non-overlapping POIs', () => {
    const camp = caveFloorLayout(0);
    expect(camp.isCamp).toBe(true);
    expect(camp.width).toBe(CAVE_WIDTH);
    expect(camp.height).toBe(CAVE_HEIGHT);
    expect(camp.chestPos).toBeNull();
    expect(camp.shrinePos).toBeNull();

    for (const pt of [CAVE_SPAWN, CAVE_EXIT, CAVE_SHOP, CAVE_GATE]) {
      expect(isWalkable(pt.x, pt.y, camp.blockers)).toBe(true);
    }
    // Non-overlapping trigger zones
    expect(Math.hypot(CAVE_SHOP.x - CAVE_GATE.x, CAVE_SHOP.y - CAVE_GATE.y)).toBeGreaterThanOrEqual(220);
    expect(Math.hypot(CAVE_SHOP.x - CAVE_SPAWN.x, CAVE_SHOP.y - CAVE_SPAWN.y)).toBeGreaterThanOrEqual(220);

    const seen = reachableGrid(CAVE_SPAWN, CAVE_WIDTH, CAVE_HEIGHT, camp.blockers);
    expect(isReachablePoint(seen, CAVE_SHOP)).toBe(true);
    expect(isReachablePoint(seen, CAVE_GATE)).toBe(true);
    expect(isReachablePoint(seen, CAVE_EXIT)).toBe(true);
  });

  it('keeps all 18 floors walkable, BFS-reachable, hazard-fair, and properly populated', () => {
    const seenEnemyKinds = new Set<CaveEnemyKind>();

    for (let floor = 1; floor <= CAVE_MAX_FLOOR; floor++) {
      const layout = caveFloorLayout(floor);
      expect(layout.isCamp).toBe(false);
      expect(layout.blockers.length).toBe(CAVE_BLOCKERS.length + layout.obstacles.length);
      expect(layout.chestPos).not.toBeNull();
      expect(layout.shrinePos).not.toBeNull();

      // Core anchors must be walkable against floor-specific blockers
      expect(isWalkable(CAVE_SPAWN.x, CAVE_SPAWN.y, layout.blockers)).toBe(true);
      expect(isWalkable(CAVE_STAIRS.x, CAVE_STAIRS.y, layout.blockers)).toBe(true);
      expect(isWalkable(layout.chestPos!.x, layout.chestPos!.y, layout.blockers)).toBe(true);
      expect(isWalkable(layout.shrinePos!.x, layout.shrinePos!.y, layout.blockers)).toBe(true);

      // No overlapping POI trigger polygons
      expect(
        Math.hypot(layout.chestPos!.x - layout.shrinePos!.x, layout.chestPos!.y - layout.shrinePos!.y),
      ).toBeGreaterThanOrEqual(200);
      expect(
        Math.hypot(layout.chestPos!.x - CAVE_STAIRS.x, layout.chestPos!.y - CAVE_STAIRS.y),
      ).toBeGreaterThanOrEqual(200);
      expect(
        Math.hypot(layout.shrinePos!.x - CAVE_STAIRS.x, layout.shrinePos!.y - CAVE_STAIRS.y),
      ).toBeGreaterThanOrEqual(200);

      // Spawn and Stairs must stay clear of damaging hazards
      for (const h of layout.hazards) {
        if (h.damagePerTick > 0) {
          expect(Math.hypot(h.x - CAVE_SPAWN.x, h.y - CAVE_SPAWN.y)).toBeGreaterThan(h.radius + 32);
          expect(Math.hypot(h.x - CAVE_STAIRS.x, h.y - CAVE_STAIRS.y)).toBeGreaterThan(h.radius + 32);
        }
      }

      const contents = caveFloor(floor);
      if (floor <= 5) expect(contents.enemies.length).toBe(3 + floor);
      else expect(contents.enemies.length).toBeGreaterThanOrEqual(7);
      expect(contents.ores.length).toBe(5);

      const seen = reachableGrid(CAVE_SPAWN, CAVE_WIDTH, CAVE_HEIGHT, layout.blockers);
      expect(isReachablePoint(seen, CAVE_STAIRS)).toBe(true);
      expect(isReachablePoint(seen, layout.chestPos!)).toBe(true);
      expect(isReachablePoint(seen, layout.shrinePos!)).toBe(true);

      for (const entity of [...contents.enemies, ...contents.ores]) {
        expect(isWalkable(entity.x, entity.y, layout.blockers)).toBe(true);
        expect(isReachablePoint(seen, entity)).toBe(true);
      }
      for (const e of contents.enemies) seenEnemyKinds.add(e.kind);
    }

    // All 9 creature archetypes appear across the 18 floors
    expect(seenEnemyKinds).toEqual(
      new Set(['slime', 'bat', 'scorpion', 'serpent', 'golem', 'colossus', 'mimic', 'wraith', 'hound']),
    );
  });

  it('defines 6 contiguous biomes with Mini-Bosses (T5, T10, T15) and Final Boss (T18)', () => {
    expect(CAVE_BIOMES).toHaveLength(6);
    for (let i = 0; i < CAVE_BIOMES.length; i++) {
      const b = CAVE_BIOMES[i]!;
      expect(b.index).toBe(i + 1);
      expect(b.floorStart).toBe(i * 3 + 1);
      expect(b.floorEnd).toBe(i * 3 + 3);
      expect(b.checkpointFloor).toBe(CAVE_CHECKPOINTS[i]);
      for (let f = b.floorStart; f <= b.floorEnd; f++) {
        expect(caveBiomeForFloor(f).id).toBe(b.id);
      }
    }

    for (const bossFloor of [5, 10, 15, 18]) {
      const enemies = caveFloor(bossFloor).enemies;
      const boss = caveActiveBoss(bossFloor, enemies);
      expect(boss).not.toBeNull();
      expect(boss!.maxPhases).toBe(bossFloor === 18 ? 3 : 2);
      if (bossFloor === 5) expect(boss!.kind).toBe('golem');
      if (bossFloor === 18) expect(boss!.kind).toBe('colossus');

      // Defeating the boss clears the active boss summary
      const defeated = enemies.map((e) => (e.isBoss ? { ...e, hp: 0 } : e));
      expect(caveActiveBoss(bossFloor, defeated)).toBeNull();
    }
    expect(caveActiveBoss(1, caveFloor(1).enemies)).toBeNull();
  });

  it('takes every weapon from the item list, the six swords as a ladder', () => {
    expect(CAVE_WEAPONS.map((w) => w.swordItemId).sort()).toEqual(Object.keys(SWORDS).sort());
    expect(new Set(CAVE_WEAPONS.map((w) => w.id)).size).toBe(CAVE_WEAPONS.length);
    for (const w of CAVE_WEAPONS) {
      const item = SWORDS[w.swordItemId]!;
      expect(item.name).toBe(w.name);
      expect(item.damage).toBe(w.damage);
      expect(w.id).toMatch(/^[a-z][a-z_]{1,31}$/);
      expect(w.color).toBeGreaterThan(0);
      expect(martialDamage(w.id, 'slash', false)).toBeGreaterThan(0);
      // In the ring no weapon is worth more than three times another.
      expect(martialDamage(w.id, 'slash', false)).toBeLessThanOrEqual(
        3 * martialDamage('training', 'slash', false),
      );
    }
    const ladder = CAVE_WEAPONS.slice(0, CAVE_SWORD_LADDER);
    expect(ladder).toHaveLength(6);
    expect(ladder.every((w) => w.swordItemId.startsWith('sword_'))).toBe(true);
    for (const [i, w] of ladder.entries()) {
      const below = ladder[i - 1];
      if (!below) continue;
      expect(w.damage).toBeGreaterThan(below.damage);
      expect(w.price).toBeGreaterThan(below.price);
      expect(w.critChance).toBeGreaterThan(below.critChance);
    }
  });

  it('balances 5-resource Faucet/Sink economy, loot bounds, and backward-compatible caveSaleValue', () => {
    expect(CAVE_RESOURCES).toHaveLength(5);
    for (let i = 1; i < CAVE_RESOURCES.length; i++) {
      expect(CAVE_RESOURCES[i]!.price).toBeGreaterThan(CAVE_RESOURCES[i - 1]!.price);
    }

    // Legacy 3-resource compatibility + full 5-resource calculation
    expect(caveSaleValue({ stone: 3, iron: 2, crystal: 4 })).toBe(123);
    expect(caveSaleValue({ stone: 3, iron: 2, crystal: 4, obsidian: 2, void_shard: 1 })).toBe(285);
    expect(caveSaleValue(emptyCaveResources())).toBe(0);

    // Compute total maximum daily faucet across all 18 floors (enemies + ores + chests)
    const bag = emptyCaveResources();
    for (let floor = 1; floor <= CAVE_MAX_FLOOR; floor++) {
      const { enemies, ores } = caveFloor(floor);
      for (const e of enemies) {
        const drop = caveEnemyLoot(e, floor);
        expect(drop.quantity).toBeGreaterThanOrEqual(1);
        expect(drop.quantity).toBeLessThanOrEqual(20);
        bag[drop.resource] += drop.quantity;
      }
      for (const o of ores) {
        const qty = caveOreLoot(floor, false, o.resource);
        const doubled = caveOreLoot(floor, true, o.resource);
        expect(qty).toBeGreaterThanOrEqual(1);
        expect(doubled).toBeLessThanOrEqual(20);
        bag[o.resource] += qty;
      }
      const chest = caveFloorChest(floor, false, true);
      expect(chest.rewardQuantity).toBeGreaterThanOrEqual(1);
      expect(chest.rewardQuantity).toBeLessThanOrEqual(20);
      bag[chest.rewardResource] += chest.rewardQuantity;
    }

    const totalDailyCoin = caveSaleValue(bag);
    const totalWeaponSink = CAVE_WEAPONS.slice(0, CAVE_SWORD_LADDER).reduce((sum, w) => sum + w.price, 0);
    expect(Number.isSafeInteger(totalDailyCoin)).toBe(true);
    // Healthy progression: 1 full daily clear yields meaningful income (~30%-70% of total 6-sword sink), never hyper-inflating!
    expect(totalDailyCoin).toBeGreaterThan(totalWeaponSink * 0.25);
    expect(totalDailyCoin).toBeLessThan(totalWeaponSink * 0.85);
    expect(CAVE_POTION.price).toBeGreaterThan(0);
    expect(CAVE_POTION.maxStack).toBe(10);
  });

  it('enforces checkpoints, roguelite blessings, combo tiers, dodge bounds, and daily lockout', () => {
    expect(unlockedCaveCheckpoints(0)).toEqual([1]);
    expect(unlockedCaveCheckpoints(3)).toEqual([1, 4]);
    expect(unlockedCaveCheckpoints(9)).toEqual([1, 4, 7, 10]);
    expect(unlockedCaveCheckpoints(15)).toEqual([1, 4, 7, 10, 13, 16]);

    expect(canSelectCaveFloor(1, 0)).toBe(true);
    expect(canSelectCaveFloor(2, 0)).toBe(false);
    expect(canSelectCaveFloor(4, 3)).toBe(true);
    expect(canSelectCaveFloor(5, 3)).toBe(false);
    expect(canSelectCaveFloor(0, 18)).toBe(false);
    expect(canSelectCaveFloor(19, 18)).toBe(false);

    expect(CAVE_BLESSINGS).toHaveLength(6);
    const choices = rollCaveBlessingChoices(['lifesteal', 'crit_fury'], 42, 3);
    expect(choices).toHaveLength(3);
    expect(new Set(choices).size).toBe(3);
    expect(choices).not.toContain('lifesteal');
    expect(choices).not.toContain('crit_fury');
    expect(rollCaveBlessingChoices(['lifesteal', 'crit_fury'], 42, 3)).toEqual(choices);

    expect(caveComboTier(0).multiplier).toBe(1);
    expect(caveComboTier(6).multiplier).toBe(1.2);
    expect(caveComboTier(20).multiplier).toBe(1.5);
    expect(CAVE_COMBO.windowMs).toBeGreaterThan(0);

    // Dodge roll never clips walls or interior obstacles
    const floor1 = caveFloorLayout(1);
    const wallDodge = caveDodgeDestination({ x: 96, y: 416 }, Math.PI, floor1.blockers, CAVE_DODGE.distance);
    expect(isWalkable(wallDodge.x, wallDodge.y, floor1.blockers)).toBe(true);
    expect(wallDodge.x).toBeGreaterThanOrEqual(74);

    const pillarDodge = caveDodgeDestination({ x: 368, y: 256 }, 0, floor1.blockers, CAVE_DODGE.distance);
    expect(isWalkable(pillarDodge.x, pillarDodge.y, floor1.blockers)).toBe(true);
    expect(pillarDodge.x).toBeLessThan(396);

    // Daily lockout & partial clears
    const lockedToday = caveFloor(10, true);
    expect(lockedToday.enemies).toHaveLength(0);
    expect(lockedToday.ores).toHaveLength(0);

    const partial = caveFloor(1, false, new Set(['enemy-0', 'enemy-2']), new Set(['ore-1']));
    expect(partial.enemies.some((e) => e.id === 'enemy-0')).toBe(false);
    expect(partial.enemies.some((e) => e.id === 'enemy-2')).toBe(false);
    expect(partial.enemies.some((e) => e.id === 'enemy-1')).toBe(true);
    expect(partial.ores.some((o) => o.id === 'ore-1')).toBe(false);
    expect(partial.ores.some((o) => o.id === 'ore-0')).toBe(true);

    expect(() => caveFloor(0)).toThrow();
    expect(() => caveFloor(19)).toThrow();
    expect(() => caveFloorLayout(-1)).toThrow();
    expect(() => caveFloorLayout(19)).toThrow();
    expect(getBienHoaDateKey(Date.UTC(2026, 4, 1, 18, 0, 0))).toBe('2026-05-02');
  });

  it('enforces fair combat geometry (laser halfWidth = 26), dodge cooldown (1550ms), and balanced damage scaling', () => {
    expect(CAVE_DODGE.cooldownMs).toBe(1550);

    const wraithLaser = caveAttackGeometry({ kind: 'wraith', attackKind: 'laser', isBoss: false });
    expect(wraithLaser).toEqual({ kind: 'laser', length: 300, halfWidth: 26 });

    const bossLaser = caveAttackGeometry({ kind: 'colossus', attackKind: 'laser', isBoss: true });
    expect(bossLaser).toEqual({ kind: 'laser', length: 420, halfWidth: 26 });

    // Even Floor 18 Final Boss base damage is balanced against 100 base HP (never an unfair 1-shot trap)
    const f18Boss = caveFloor(18).enemies.find((e) => e.isBoss)!;
    expect(f18Boss.damage).toBeLessThanOrEqual(45);
    const f5Boss = caveFloor(5).enemies.find((e) => e.isBoss)!;
    expect(f5Boss.damage).toBeLessThanOrEqual(20);
  });

  it('defines 4 new attack geometries, 4 boss variants, 6 difficulty tiers, and deterministic T7-18 elite affixes', () => {
    // 1. All 4 new attack geometries (boss vs non-boss) + all 5 attack shapes
    expect(caveAttackGeometry({ kind: 'hound', attackKind: 'dash_strike', isBoss: false })).toEqual({
      kind: 'dash_strike',
      shape: 'line',
      length: 175,
      halfWidth: 24,
    });
    expect(caveAttackGeometry({ kind: 'golem', attackKind: 'dash_strike', isBoss: false })).toEqual({
      kind: 'dash_strike',
      shape: 'line',
      length: 210,
      halfWidth: 24,
    });
    expect(caveAttackGeometry({ kind: 'golem', attackKind: 'dash_strike', isBoss: true })).toEqual({
      kind: 'dash_strike',
      shape: 'line',
      length: 250,
      halfWidth: 30,
    });

    expect(caveAttackGeometry({ kind: 'scorpion', attackKind: 'orb_fan', isBoss: false })).toEqual({
      kind: 'orb_fan',
      shape: 'cone',
      radius: 190,
      halfAngle: 0.45,
    });
    expect(caveAttackGeometry({ kind: 'colossus', attackKind: 'orb_fan', isBoss: true })).toEqual({
      kind: 'orb_fan',
      shape: 'cone',
      radius: 240,
      halfAngle: 0.65,
    });

    expect(caveAttackGeometry({ kind: 'golem', attackKind: 'ring_nova', isBoss: false })).toEqual({
      kind: 'ring_nova',
      shape: 'ring',
      innerRadius: 68,
      outerRadius: 156,
    });
    expect(caveAttackGeometry({ kind: 'colossus', attackKind: 'ring_nova', isBoss: true })).toEqual({
      kind: 'ring_nova',
      shape: 'ring',
      innerRadius: 68,
      outerRadius: 188,
    });

    expect(caveAttackGeometry({ kind: 'wraith', attackKind: 'cross_laser', isBoss: false })).toEqual({
      kind: 'cross_laser',
      shape: 'cross',
      length: 280,
      halfWidth: 24,
    });
    expect(caveAttackGeometry({ kind: 'colossus', attackKind: 'cross_laser', isBoss: true })).toEqual({
      kind: 'cross_laser',
      shape: 'cross',
      length: 360,
      halfWidth: 24,
    });

    expect(
      caveAttackShape(caveAttackGeometry({ kind: 'slime', attackKind: 'radial_burst', isBoss: false })),
    ).toBe('circle');
    expect(
      caveAttackShape(caveAttackGeometry({ kind: 'scorpion', attackKind: 'orb_fan', isBoss: false })),
    ).toBe('cone');
    expect(
      caveAttackShape(caveAttackGeometry({ kind: 'hound', attackKind: 'dash_strike', isBoss: false })),
    ).toBe('line');
    expect(
      caveAttackShape(caveAttackGeometry({ kind: 'golem', attackKind: 'ring_nova', isBoss: true })),
    ).toBe('ring');
    expect(
      caveAttackShape(caveAttackGeometry({ kind: 'colossus', attackKind: 'cross_laser', isBoss: true })),
    ).toBe('cross');

    // 2. All 4 bossVariant tags on T5, T10, T15, T18
    const expectedVariants = [
      [5, 'amber'],
      [10, 'frost'],
      [15, 'magma'],
      [18, 'void'],
    ] as const;
    for (const [floor, variant] of expectedVariants) {
      const enemies = caveFloor(floor).enemies;
      const boss = enemies.find((e) => e.isBoss)!;
      expect(boss.bossVariant).toBe(variant);
      expect(caveActiveBoss(floor, enemies)?.bossVariant).toBe(variant);
    }

    // 3. All 6 difficulty tiers across floors 1..18
    expect(CAVE_DIFFICULTY_TIERS).toHaveLength(6);
    expect(caveDifficultyTierForFloor(1).label).toBe('Cấp 1 · Nhập Môn');
    expect(caveDifficultyTierForFloor(5).label).toBe('Cấp 2 · Trung Cấp');
    expect(caveDifficultyTierForFloor(8).label).toBe('Cấp 3 · Khá Khó');
    expect(caveDifficultyTierForFloor(11).label).toBe('Cấp 4 · Khó');
    expect(caveDifficultyTierForFloor(14).label).toBe('Cấp 5 · Rất Khó');
    expect(caveDifficultyTierForFloor(18).label).toBe('Cấp 6 · Cực Khó');

    // 4. Deterministic Elite Affixes on T7..18 (and none on T1..6)
    expect(caveEliteAffixForFloor(3)).toBeUndefined();
    expect(caveEliteAffixForFloor(6)).toBeUndefined();
    expect(caveFloor(7).enemies.find((e) => e.isElite)?.affix).toBe('swift');
    expect(caveFloor(8).enemies.find((e) => e.isElite)?.affix).toBe('swift');
    expect(caveFloor(9).enemies.find((e) => e.isElite)?.affix).toBe('volatile');
    expect(caveFloor(11).enemies.find((e) => e.isElite)?.affix).toBe('volatile');
    expect(caveFloor(13).enemies.find((e) => e.isElite)?.affix).toBe('shielded');
    expect(caveFloor(14).enemies.find((e) => e.isElite)?.affix).toBe('shielded');
    expect(caveFloor(16).enemies.find((e) => e.isElite)?.affix).toBe('blink');
    expect(caveFloor(17).enemies.find((e) => e.isElite)?.affix).toBe('blink');
  });
});
