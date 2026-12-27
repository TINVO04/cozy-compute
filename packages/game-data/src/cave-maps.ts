import type { CaveDecorProp, CaveHazard, CaveObstacle, CaveObstacleKind } from './cave.js';

/**
 * How the rooms below are laid out. Floors 1 to 18 are for fighting, three to a region; beside them every region has a
 * hall for its guardian, a quiet court, and a vault with something to puzzle out.
 */
export const caveArena = (region: number): number => 100 + region;
export const caveCourt = (region: number): number => 200 + region;
export const caveVault = (region: number): number => 300 + region;
/** The region a special room belongs to, or null for one of the eighteen floors. */
export function specialRoom(floor: number): { region: number; kind: 'arena' | 'court' | 'vault' } | null {
  const region = floor % 100;
  const kind = (['arena', 'court', 'vault'] as const)[Math.floor(floor / 100) - 1];
  return kind && region >= 1 && region <= 6 ? { region, kind } : null;
}

export interface CavePlan {
  obstacles: CaveObstacle[];
  hazards: CaveHazard[];
  decorProps: CaveDecorProp[];
}

/** Footprint and height of what stands in the way. */
const SIZE: Partial<Record<CaveObstacleKind, readonly [number, number, number]>> = {
  pillar: [64, 40, 78],
  crystal_spire: [64, 42, 88],
  mushroom_trunk: [56, 36, 96],
  void_obelisk: [66, 44, 106],
  ruin_wall: [140, 28, 44],
  statue: [56, 34, 100],
  stalagmite: [48, 30, 62],
  lava_pit: [150, 92, 16],
};
type Rock = readonly [CaveObstacleKind, number, number, number?, number?];
const rocks = (list: readonly Rock[]): CaveObstacle[] =>
  list.map(([kind, x, y, w, h], i) => {
    const [ow, oh, visualHeight] = SIZE[kind]!;
    return { id: `rock-${i}`, kind, rect: { x, y, w: w ?? ow, h: h ?? oh }, visualHeight };
  });

let seq = 0;
const ground =
  (
    kind: CaveHazard['kind'],
    label: string,
    damagePerTick: number,
    healPerTick: number,
    tickMs: number,
    slowFactor?: number,
  ) =>
  (x: number, y: number, radius = 52): CaveHazard => ({
    id: `ground-${seq++}`,
    kind,
    x,
    y,
    radius,
    damagePerTick,
    healPerTick,
    tickMs,
    label,
    ...(slowFactor ? { slowFactor } : {}),
  });
const spring = ground('healing_spring', 'Suối Ngầm', 0, 6, 1400);
const gas = ground('poison_spore', 'Khí Mỏ Độc', 4, 0, 1300);
const spore = ground('poison_spore', 'Bào Tử Độc', 5, 0, 1200);
const frost = ground('frost_patch', 'Sàn Băng Giá', 4, 0, 1300, 0.72);
const lava = ground('lava_pool', 'Vũng Dung Nham', 7, 0, 1100);
const rift = ground('void_rift', 'Khe Nứt Hư Không', 9, 0, 1100);

const RAIL: CaveDecorProp = { kind: 'rail', x: 140, y: 416, w: 940, h: 52 };
const plan = (list: readonly Rock[], hazards: CaveHazard[], decorProps: CaveDecorProp[]): CavePlan => ({
  obstacles: rocks(list),
  hazards,
  decorProps,
});

const FLOORS: Record<number, () => CavePlan> = {
  // Hang Rêu: an old railway through the moss, a pool, a ring of stones.
  1: () =>
    plan(
      [
        ['pillar', 396, 236],
        ['stalagmite', 404, 560],
        ['crystal_spire', 744, 394],
        ['ruin_wall', 560, 588],
        ['stalagmite', 640, 236],
      ],
      [],
      [
        RAIL,
        { kind: 'moss_patch', x: 320, y: 310, scale: 1.4 },
        { kind: 'moss_patch', x: 650, y: 520, scale: 1.5 },
        { kind: 'bones', x: 520, y: 300 },
        { kind: 'crystal_cluster', x: 860, y: 600, color: 0x5eead4 },
      ],
    ),
  2: () =>
    plan(
      [
        ['ruin_wall', 330, 262],
        ['stalagmite', 388, 566],
        ['crystal_spire', 604, 200],
        ['crystal_spire', 576, 560],
        ['ruin_wall', 730, 470],
      ],
      [spring(224, 610, 46)],
      [
        { kind: 'puddle', x: 560, y: 400, scale: 2.4 },
        { kind: 'puddle', x: 640, y: 430, scale: 1.6 },
        { kind: 'moss_patch', x: 480, y: 360, scale: 1.5 },
        { kind: 'moss_patch', x: 850, y: 330, scale: 1.4 },
        { kind: 'bones', x: 770, y: 600 },
      ],
    ),
  3: () =>
    plan(
      [
        ['statue', 440, 236],
        ['statue', 440, 540],
        ['pillar', 760, 236],
        ['pillar', 760, 540],
      ],
      [spring(224, 220, 46)],
      [
        RAIL,
        { kind: 'seal', x: 610, y: 408, w: 230, h: 138, color: 0x5eead4 },
        { kind: 'moss_patch', x: 540, y: 560, scale: 1.5 },
        { kind: 'moss_patch', x: 330, y: 620, scale: 1.2 },
      ],
    ),
  // Hầm Mỏ: shored tunnels, crates, gas in the dead ends.
  4: () =>
    plan(
      [
        ['ruin_wall', 350, 244],
        ['pillar', 640, 216],
        ['pillar', 380, 560],
        ['ruin_wall', 620, 566],
        ['stalagmite', 820, 400],
      ],
      [gas(520, 640, 46)],
      [
        { kind: 'rail', x: 150, y: 416, w: 920, h: 56 },
        { kind: 'crate', x: 300, y: 620 },
        { kind: 'crate', x: 790, y: 620 },
        { kind: 'barrel', x: 320, y: 196 },
        { kind: 'minecart', x: 860, y: 296 },
      ],
    ),
  5: () =>
    plan(
      [
        ['pillar', 330, 212],
        ['pillar', 330, 566],
        ['pillar', 810, 212],
        ['pillar', 810, 566],
        ['stalagmite', 580, 180],
      ],
      [spring(216, 604, 44)],
      [
        { kind: 'seal', x: 604, y: 408, w: 280, h: 168, color: 0xf59e0b },
        { kind: 'crate', x: 470, y: 640 },
        { kind: 'crystal_cluster', x: 720, y: 640, color: 0xfbbf24 },
      ],
    ),
  6: () =>
    plan(
      [
        ['crystal_spire', 566, 388, 76, 48],
        ['ruin_wall', 330, 236],
        ['ruin_wall', 720, 560],
        ['stalagmite', 400, 580],
        ['stalagmite', 760, 230],
      ],
      [gas(600, 220, 48)],
      [
        { kind: 'rail', x: 150, y: 306, w: 860, h: 44 },
        { kind: 'crate', x: 300, y: 560 },
        { kind: 'barrel', x: 870, y: 480 },
        { kind: 'bones', x: 520, y: 620 },
      ],
    ),
  // Rừng Nấm: a grove, a path between trunks, a clearing.
  7: () =>
    plan(
      [
        ['mushroom_trunk', 340, 210],
        ['mushroom_trunk', 470, 320],
        ['mushroom_trunk', 340, 570],
        ['mushroom_trunk', 620, 510],
        ['mushroom_trunk', 770, 250],
      ],
      [spore(620, 220, 50), spore(480, 620, 50)],
      [
        { kind: 'mushroom_cluster', x: 260, y: 300, color: 0x4ade80 },
        { kind: 'mushroom_cluster', x: 840, y: 470, color: 0x2dd4bf },
        { kind: 'puddle', x: 700, y: 400, scale: 1.8 },
        { kind: 'moss_patch', x: 540, y: 420, scale: 1.4 },
      ],
    ),
  8: () =>
    plan(
      [
        ['mushroom_trunk', 400, 190],
        ['mushroom_trunk', 400, 590],
        ['mushroom_trunk', 610, 290],
        ['mushroom_trunk', 610, 490],
        ['mushroom_trunk', 820, 396],
      ],
      [spore(500, 408, 50), spring(224, 604, 46)],
      [
        { kind: 'mushroom_cluster', x: 524, y: 200, color: 0x4ade80 },
        { kind: 'mushroom_cluster', x: 760, y: 600, color: 0x34d399 },
        { kind: 'bones', x: 720, y: 300 },
      ],
    ),
  9: () =>
    plan(
      [
        ['mushroom_trunk', 420, 220],
        ['mushroom_trunk', 740, 220],
        ['mushroom_trunk', 420, 560],
        ['mushroom_trunk', 740, 560],
        ['ruin_wall', 536, 636],
      ],
      [spore(604, 240, 54)],
      [
        { kind: 'mushroom_cluster', x: 300, y: 250, color: 0x4ade80 },
        { kind: 'mushroom_cluster', x: 300, y: 580, color: 0x2dd4bf },
        { kind: 'puddle', x: 604, y: 408, scale: 2.2 },
      ],
    ),
  // Động Băng: a frozen lake, a bridge, a forest of ice.
  10: () =>
    plan(
      [
        ['crystal_spire', 330, 210],
        ['crystal_spire', 330, 566],
        ['crystal_spire', 812, 210],
        ['crystal_spire', 812, 566],
      ],
      [frost(604, 230, 56), frost(604, 600, 56), spring(216, 604, 44)],
      [
        { kind: 'seal', x: 604, y: 408, w: 290, h: 176, color: 0x38bdf8 },
        { kind: 'ice_shard', x: 460, y: 620, scale: 1.2 },
        { kind: 'ice_shard', x: 740, y: 620, scale: 1.2 },
      ],
    ),
  11: () =>
    plan(
      [
        ['crystal_spire', 488, 224, 184, 88],
        ['crystal_spire', 488, 512, 184, 88],
        ['stalagmite', 330, 200],
        ['stalagmite', 800, 600],
      ],
      [frost(350, 470, 52), frost(804, 350, 52)],
      [
        { kind: 'crystal_bridge', x: 464, y: 332, w: 232, h: 160, color: 0x7dd3fc },
        { kind: 'ice_shard', x: 280, y: 260, scale: 1.1 },
        { kind: 'ice_shard', x: 850, y: 520, scale: 1.1 },
      ],
    ),
  12: () =>
    plan(
      [
        ['crystal_spire', 360, 216],
        ['crystal_spire', 360, 562],
        ['statue', 576, 390],
        ['crystal_spire', 770, 216],
        ['crystal_spire', 770, 562],
      ],
      [frost(604, 240, 56), frost(604, 590, 56)],
      [
        { kind: 'ice_shard', x: 470, y: 330, scale: 1.3 },
        { kind: 'ice_shard', x: 720, y: 500, scale: 1.3 },
        { kind: 'crystal_cluster', x: 860, y: 400, color: 0x38bdf8 },
      ],
    ),
  // Lò Rèn Cổ: pits of fire with a causeway between them.
  13: () =>
    plan(
      [
        ['lava_pit', 420, 206],
        ['lava_pit', 620, 520],
        ['pillar', 340, 556],
        ['pillar', 800, 236],
      ],
      [lava(690, 330, 46), lava(500, 600, 46)],
      [
        { kind: 'magma_crack', x: 300, y: 250, w: 92 },
        { kind: 'magma_crack', x: 820, y: 420, w: 88 },
        { kind: 'magma_crack', x: 520, y: 408, w: 120 },
      ],
    ),
  14: () =>
    plan(
      [
        ['lava_pit', 540, 356, 136, 108],
        ['statue', 340, 230],
        ['statue', 340, 546],
        ['pillar', 796, 230],
        ['pillar', 796, 546],
      ],
      [lava(608, 212, 48), lava(608, 612, 48)],
      [
        { kind: 'magma_crack', x: 420, y: 408, w: 86 },
        { kind: 'magma_crack', x: 720, y: 408, w: 86 },
        { kind: 'bones', x: 460, y: 620 },
      ],
    ),
  15: () =>
    plan(
      [
        ['pillar', 326, 204],
        ['pillar', 326, 572],
        ['pillar', 816, 204],
        ['pillar', 816, 572],
        ['ruin_wall', 534, 600],
      ],
      [lava(604, 220, 50), spring(216, 224, 44)],
      [
        { kind: 'seal', x: 604, y: 408, w: 300, h: 180, color: 0xf97316 },
        { kind: 'magma_crack', x: 420, y: 330, w: 72 },
        { kind: 'magma_crack', x: 740, y: 500, w: 72 },
      ],
    ),
  // Thánh Địa: rows of obelisks, broken walls between worlds.
  16: () =>
    plan(
      [
        ['void_obelisk', 360, 214],
        ['ruin_wall', 500, 560],
        ['void_obelisk', 610, 226],
        ['void_obelisk', 360, 566],
        ['void_obelisk', 810, 420],
      ],
      [rift(500, 300, 48), rift(720, 600, 48)],
      [
        { kind: 'void_rune_ring', x: 600, y: 420, w: 260, h: 156, color: 0xc084fc },
        { kind: 'bones', x: 300, y: 330 },
      ],
    ),
  17: () =>
    plan(
      [
        ['void_obelisk', 350, 300],
        ['void_obelisk', 588, 190],
        ['void_obelisk', 588, 580],
        ['void_obelisk', 824, 480],
        ['statue', 590, 390],
      ],
      [rift(460, 560, 50), rift(740, 280, 50)],
      [{ kind: 'void_rune_ring', x: 616, y: 408, w: 300, h: 180, color: 0xa855f7 }],
    ),
  18: () =>
    plan(
      [
        ['void_obelisk', 306, 200],
        ['void_obelisk', 306, 576],
        ['void_obelisk', 836, 200],
        ['void_obelisk', 836, 576],
      ],
      [rift(604, 196, 50), spring(216, 604, 46)],
      [
        { kind: 'void_rune_ring', x: 604, y: 408, w: 360, h: 216, color: 0xc084fc },
        { kind: 'crystal_cluster', x: 470, y: 640, color: 0xe879f9 },
        { kind: 'crystal_cluster', x: 740, y: 640, color: 0x38bdf8 },
      ],
    ),
};

/** What stands in the corners of a guardian's hall: something to hide behind, and to run it into. */
const HALL_ROCK: readonly CaveObstacleKind[] = [
  'pillar',
  'pillar',
  'mushroom_trunk',
  'crystal_spire',
  'pillar',
  'void_obelisk',
];

function arena(region: number, color: number): CavePlan {
  const rock = HALL_ROCK[region - 1]!;
  return plan(
    [
      [rock, 336, 210],
      [rock, 336, 566],
      [rock, 806, 210],
      [rock, 806, 566],
      // Two old guards on either side of the way in.
      ['statue', 226, 250],
      ['statue', 226, 540],
    ],
    region === 5 ? [lava(604, 176, 44), lava(604, 650, 44)] : [],
    [
      { kind: 'carpet', x: 120, y: 416, w: 250, color },
      { kind: 'seal', x: 604, y: 408, w: 420, h: 252, color },
      { kind: 'bones', x: 440, y: 640 },
      { kind: 'bones', x: 760, y: 176 },
    ],
  );
}
/** Somewhere to breathe: a garden among old walls. */
function court(color: number): CavePlan {
  return plan(
    [
      ['ruin_wall', 380, 220],
      ['ruin_wall', 640, 220],
      ['ruin_wall', 380, 586],
      ['ruin_wall', 640, 586],
      ['statue', 300, 214],
      ['statue', 300, 580],
    ],
    [],
    [
      { kind: 'carpet', x: 120, y: 416, w: 900, color },
      { kind: 'moss_patch', x: 470, y: 320, scale: 1.8 },
      { kind: 'moss_patch', x: 700, y: 520, scale: 1.8 },
      { kind: 'puddle', x: 560, y: 510, scale: 1.8 },
      { kind: 'bench', x: 520, y: 290 },
      { kind: 'bench', x: 700, y: 290 },
      { kind: 'crystal_cluster', x: 840, y: 300, color, scale: 1.4 },
      { kind: 'crystal_cluster', x: 840, y: 560, color, scale: 1.4 },
      { kind: 'crate', x: 1020, y: 660 },
      { kind: 'barrel', x: 1050, y: 676 },
    ],
  );
}
/** Swept clean: nothing but the floor, its guards, and the riddle. */
function vault(color: number): CavePlan {
  return plan(
    [
      ['statue', 250, 200],
      ['statue', 250, 594],
      ['statue', 770, 140],
      ['statue', 770, 640],
    ],
    [],
    [
      { kind: 'tiles', x: 560, y: 412, w: 660, h: 440, color },
      { kind: 'carpet', x: 120, y: 416, w: 110, color },
    ],
  );
}

/** Where everything stands on a floor or in a special room. `color` is the region's own. */
export function cavePlan(floor: number, color: number): CavePlan {
  const special = specialRoom(floor);
  seq = 0;
  if (!special) return FLOORS[floor]!();
  return special.kind === 'arena'
    ? arena(special.region, color)
    : special.kind === 'court'
      ? court(color)
      : vault(color);
}
