import type {
  ValBoxRayHit,
  ValFireZone,
  ValGameMode,
  ValHitZone,
  ValIceWallSegment,
  ValMapBox,
  ValMapRamp,
  ValPlayerRayHit,
  ValSiteZone,
  ValSmokeZone,
  ValSpawnPoint,
  ValVec3,
} from './types.js';

export const ASCENT_WIDTH = 48;
export const ASCENT_DEPTH = 40;
export const ASCENT_WALL_HEIGHT = 6.5;

export const VAL_PLAYER_RADIUS = 0.36;
export const VAL_PLAYER_HEIGHT_STAND = 1.8;
export const VAL_PLAYER_HEIGHT_CROUCH = 1.25;
export const VAL_PLAYER_EYE_STAND = 1.62;
export const VAL_PLAYER_EYE_CROUCH = 1.08;
export const VAL_PLAYER_GRAVITY = -18;
export const VAL_PLAYER_JUMP_VEL = 6.4;
export const VAL_PLAYER_STEP_HEIGHT = 0.35;

export const ASCENT_SITES: readonly ValSiteZone[] = [
  {
    id: 'A',
    name: 'A · Site A',
    x1: 3.0,
    z1: 11.0,
    x2: 17.0,
    z2: 21.5,
    y: 0,
    centerX: 11.8,
    centerZ: 18.2,
  },
  {
    id: 'B',
    name: 'B · Site B',
    x1: 31.0,
    z1: 9.5,
    x2: 45.0,
    z2: 21.5,
    y: 0,
    centerX: 38.2,
    centerZ: 15.2,
  },
];

export const ASCENT_ATTACK_SPAWNS: readonly ValSpawnPoint[] = [
  { x: 10.0, y: 0, z: 35.5, yaw: 0 },
  { x: 22.0, y: 0, z: 35.5, yaw: 0 },
  { x: 16.0, y: 0, z: 36.8, yaw: 0 },
  { x: 26.0, y: 0, z: 36.8, yaw: 0 },
  { x: 37.5, y: 0, z: 35.5, yaw: 0 },
];

export const ASCENT_DEFENSE_SPAWNS: readonly ValSpawnPoint[] = [
  { x: 14.5, y: 0, z: 2.8, yaw: Math.PI },
  { x: 23.8, y: 0, z: 2.8, yaw: Math.PI },
  { x: 7.0, y: 0, z: 2.6, yaw: Math.PI },
  { x: 19.5, y: 0, z: 2.6, yaw: Math.PI },
  { x: 35.5, y: 0, z: 2.8, yaw: Math.PI },
];

export const ASCENT_RANGE_PLAYER_SPAWN: ValSpawnPoint = {
  x: 25.6,
  y: 0,
  z: 29.8,
  yaw: 0,
};

export const ASCENT_RANGE_BOT_SPAWNS: readonly ValSpawnPoint[] = [
  { x: 24.0, y: 0, z: 13.0, yaw: Math.PI },
  { x: 26.8, y: 0, z: 17.5, yaw: Math.PI },
  { x: 24.0, y: 0, z: 22.0, yaw: Math.PI },
  { x: 14.5, y: 0, z: 18.5, yaw: Math.PI },
  { x: 7.0, y: 0, z: 18.5, yaw: Math.PI },
];

export interface ValBotRoute {
  id: string;
  team: 'attack' | 'defense';
  site: 'A' | 'B' | 'Mid';
  points: readonly { x: number; z: number }[];
}

export const ASCENT_BOT_ROUTES: readonly ValBotRoute[] = [
  {
    id: 'atk_a_main',
    team: 'attack',
    site: 'A',
    points: [
      { x: 8.5, z: 30.0 },
      { x: 7.0, z: 25.0 },
      { x: 7.0, z: 22.2 },
      { x: 7.5, z: 18.8 },
      { x: 11.8, z: 18.2 },
    ],
  },
  {
    id: 'atk_mid_to_a',
    team: 'attack',
    site: 'A',
    points: [
      { x: 25.5, z: 29.5 },
      { x: 24.0, z: 23.0 },
      { x: 20.4, z: 18.5 },
      { x: 20.2, z: 14.5 },
      { x: 17.6, z: 14.5 },
      { x: 12.6, z: 17.8 },
    ],
  },
  {
    id: 'atk_b_main',
    team: 'attack',
    site: 'B',
    points: [
      { x: 39.5, z: 30.0 },
      { x: 40.5, z: 25.0 },
      { x: 40.6, z: 22.2 },
      { x: 38.6, z: 18.2 },
      { x: 38.2, z: 15.2 },
    ],
  },
  {
    id: 'atk_mid_to_b',
    team: 'attack',
    site: 'B',
    points: [
      { x: 25.6, z: 29 },
      { x: 25.9, z: 21 },
      { x: 26, z: 14.7 },
      { x: 31.6, z: 14.4 },
      { x: 34, z: 17.6 },
      { x: 38.2, z: 16.9 },
    ],
  },
  {
    id: 'def_a_heaven',
    team: 'defense',
    site: 'A',
    points: [
      { x: 7.0, z: 4.5 },
      { x: 7.0, z: 6.6 },
      { x: 7.8, z: 9.2 },
    ],
  },
  {
    id: 'def_a_site',
    team: 'defense',
    site: 'A',
    points: [
      { x: 15.0, z: 6.5 },
      { x: 15.0, z: 10.5 },
      { x: 12.6, z: 13.0 },
      { x: 12.5, z: 17.2 },
    ],
  },
  {
    id: 'def_mid',
    team: 'defense',
    site: 'Mid',
    points: [
      { x: 24.0, z: 6.5 },
      { x: 24.0, z: 11.0 },
      { x: 24.5, z: 15.8 },
    ],
  },
  {
    id: 'def_b_site',
    team: 'defense',
    site: 'B',
    points: [
      { x: 35.5, z: 6.5 },
      { x: 35.5, z: 10.5 },
      { x: 38.0, z: 13.4 },
      { x: 39.0, z: 16.5 },
    ],
  },
];

export const ASCENT_MAP_RAMPS: readonly ValMapRamp[] = [
  {
    id: 'ramp_a_heaven',
    x1: 5.0,
    z1: 4.0,
    x2: 9.0,
    z2: 7.0,
    yLow: 0,
    yHigh: 2.4,
    axis: 'z',
    dir: 1,
    material: 'slate',
  },
  {
    id: 'ramp_mid_catwalk',
    x1: 19.0,
    z1: 16.5,
    x2: 21.5,
    z2: 20.0,
    yLow: 0,
    yHigh: 1.2,
    axis: 'z',
    dir: -1,
    material: 'slate',
  },
  {
    id: 'ramp_a_tree_step',
    x1: 17.0,
    z1: 12.4,
    x2: 18.8,
    z2: 16.2,
    yLow: 0,
    yHigh: 1.2,
    axis: 'x',
    dir: 1,
    material: 'slate',
  },
];

export const ASCENT_MAP_BOXES: readonly ValMapBox[] = [
  // Staggered ceramic stalls leave an outer path and a second entrance from mid.
  { id: 'kiln', x1: 3.6, x2: 5.9, z1: 24.8, z2: 26.6, y1: 0, y2: 2.5, material: 'brick', walkableTop: true },
  {
    id: 'wharf',
    x1: 41.9,
    x2: 44.8,
    z1: 26.8,
    z2: 28.5,
    y1: 0,
    y2: 2.1,
    material: 'metal',
    walkableTop: true,
  },
  {
    id: 'market',
    x1: 26.6,
    x2: 28.7,
    z1: 11.9,
    z2: 13.6,
    y1: 0,
    y2: 1.85,
    material: 'wood',
    walkableTop: true,
  },
  // Outer perimeter walls (48m x 40m, height 6.5m)
  {
    id: 'wall_north',
    x1: 0,
    y1: 0,
    z1: 0,
    x2: 48,
    y2: 6.5,
    z2: 1,
    material: 'sandstone',
    label: 'Tường Bắc',
  },
  {
    id: 'wall_south',
    x1: 0,
    y1: 0,
    z1: 39,
    x2: 48,
    y2: 6.5,
    z2: 40,
    material: 'sandstone',
    label: 'Tường Nam',
  },
  {
    id: 'wall_west',
    x1: 0,
    y1: 0,
    z1: 1,
    x2: 1,
    y2: 6.5,
    z2: 39,
    material: 'sandstone',
    label: 'Tường Tây',
  },
  {
    id: 'wall_east',
    x1: 47,
    y1: 0,
    z1: 1,
    x2: 48,
    y2: 6.5,
    z2: 39,
    material: 'sandstone',
    label: 'Tường Đông',
  },

  // North Defender Spawn dividers & A Heaven elevated structure
  {
    id: 'wall_def_west',
    x1: 1,
    y1: 0,
    z1: 7.0,
    x2: 4.0,
    y2: 6.5,
    z2: 8.5,
    material: 'sandstone',
  },
  {
    id: 'a_heaven_deck',
    x1: 4.0,
    y1: 0,
    z1: 7.0,
    x2: 13.0,
    y2: 2.4,
    z2: 10.5,
    material: 'slate',
    walkableTop: true,
    label: 'A Heaven',
  },
  {
    id: 'a_heaven_parapet',
    x1: 4.0,
    y1: 2.4,
    z1: 10.1,
    x2: 10.5,
    y2: 3.45,
    z2: 10.5,
    material: 'trim',
    penetrable: true,
    label: 'Lan Can A Heaven',
  },
  {
    id: 'a_heaven_roof_trim',
    x1: 4.0,
    y1: 5.2,
    z1: 7.0,
    x2: 13.0,
    y2: 6.2,
    z2: 10.5,
    material: 'roof',
  },
  {
    id: 'wall_def_mid_a',
    x1: 17.5,
    y1: 0,
    z1: 7.0,
    x2: 22.0,
    y2: 6.5,
    z2: 8.5,
    material: 'sandstone',
  },
  {
    id: 'wall_def_mid_b',
    x1: 26.0,
    y1: 0,
    z1: 7.0,
    x2: 33.0,
    y2: 6.5,
    z2: 8.5,
    material: 'sandstone',
  },
  {
    id: 'wall_def_east',
    x1: 38.0,
    y1: 0,
    z1: 7.0,
    x2: 47.0,
    y2: 6.5,
    z2: 8.5,
    material: 'sandstone',
  },

  // Site A <-> Mid divider (with A Tree doorway at z: 12.2..16.5)
  {
    id: 'wall_a_mid_north',
    x1: 17.5,
    y1: 0,
    z1: 8.5,
    x2: 18.8,
    y2: 6.5,
    z2: 12.2,
    material: 'sandstone',
  },
  {
    id: 'arch_a_tree_lintel',
    x1: 17.5,
    y1: 3.5,
    z1: 12.2,
    x2: 18.8,
    y2: 6.5,
    z2: 16.5,
    material: 'arch',
    label: 'Vòm A Tree',
  },
  {
    id: 'wall_a_mid_south',
    x1: 17.5,
    y1: 0,
    z1: 16.5,
    x2: 18.8,
    y2: 6.5,
    z2: 24.5,
    material: 'sandstone',
  },
  {
    id: 'wall_a_lobby_mid',
    x1: 14.5,
    y1: 0,
    z1: 24.5,
    x2: 15.8,
    y2: 6.5,
    z2: 25.3,
    material: 'brick',
  },
  {
    id: 'passage_a_beam',
    material: 'metal',
    x1: 14.5,
    x2: 15.8,
    z1: 25.3,
    z2: 28.6,
    y1: 3.45,
    y2: 6.5,
  },
  {
    id: 'passage_a_end',
    material: 'brick',
    x1: 14.5,
    x2: 15.8,
    z1: 28.6,
    z2: 31.4,
    y1: 0,
    y2: 6.5,
  },

  // Mid <-> Site B divider (with Mid Market connector at z: 11.2..15.2)
  {
    id: 'wall_mid_b_north',
    x1: 29.2,
    y1: 0,
    z1: 8.5,
    x2: 30.5,
    y2: 6.5,
    z2: 11.2,
    material: 'sandstone',
  },
  {
    id: 'arch_mid_market_lintel',
    x1: 29.2,
    y1: 3.6,
    z1: 11.2,
    x2: 30.5,
    y2: 6.5,
    z2: 15.2,
    material: 'arch',
    label: 'Vòm Chợ Mid',
  },
  {
    id: 'wall_mid_b_south',
    x1: 29.2,
    y1: 0,
    z1: 15.2,
    x2: 30.5,
    y2: 6.5,
    z2: 24.5,
    material: 'sandstone',
  },
  {
    id: 'wall_b_lobby_mid',
    x1: 32.5,
    y1: 0,
    z1: 24.5,
    x2: 33.8,
    y2: 6.5,
    z2: 26.4,
    material: 'brick',
  },
  {
    id: 'passage_b_beam',
    material: 'metal',
    x1: 32.5,
    x2: 33.8,
    z1: 26.4,
    z2: 29.7,
    y1: 3.45,
    y2: 6.5,
  },
  {
    id: 'passage_b_end',
    material: 'brick',
    x1: 32.5,
    x2: 33.8,
    z1: 29.7,
    z2: 31.4,
    y1: 0,
    y2: 6.5,
  },

  // Site A South Choke (A Main doorway at x: 4.5..9.5) + A Wine cubby
  {
    id: 'wall_a_south_west',
    x1: 1.0,
    y1: 0,
    z1: 21.8,
    x2: 4.5,
    y2: 6.5,
    z2: 23.2,
    material: 'sandstone',
  },
  {
    id: 'arch_a_main_lintel',
    x1: 4.5,
    y1: 3.6,
    z1: 21.8,
    x2: 9.5,
    y2: 6.5,
    z2: 23.2,
    material: 'arch',
    label: 'Cổng A Main',
  },
  {
    id: 'wall_a_south_east',
    x1: 9.5,
    y1: 0,
    z1: 21.8,
    x2: 17.5,
    y2: 6.5,
    z2: 23.2,
    material: 'sandstone',
  },
  {
    id: 'wall_a_wine_south',
    x1: 1.0,
    y1: 0,
    z1: 27.6,
    x2: 3.8,
    y2: 4.5,
    z2: 28.8,
    material: 'brick',
    label: 'Hốc A Wine',
  },

  // Site B South Choke (B Main doorway at x: 38.2..43.2)
  {
    id: 'wall_b_south_west',
    x1: 30.5,
    y1: 0,
    z1: 21.8,
    x2: 38.2,
    y2: 6.5,
    z2: 23.2,
    material: 'sandstone',
  },
  {
    id: 'arch_b_main_lintel',
    x1: 38.2,
    y1: 3.6,
    z1: 21.8,
    x2: 43.2,
    y2: 6.5,
    z2: 23.2,
    material: 'arch',
    label: 'Cổng B Main',
  },
  {
    id: 'wall_b_south_east',
    x1: 43.2,
    y1: 0,
    z1: 21.8,
    x2: 47.0,
    y2: 6.5,
    z2: 23.2,
    material: 'sandstone',
  },

  // Site A Tactical Cover
  {
    id: 'a_generator',
    x1: 9.5,
    y1: 0,
    z1: 14.2,
    x2: 11.8,
    y2: 2.3,
    z2: 16.8,
    material: 'metal',
    penetrable: true,
    walkableTop: true,
    label: 'A Generator',
  },
  {
    id: 'a_dice',
    x1: 13.8,
    y1: 0,
    z1: 12.2,
    x2: 15.8,
    y2: 1.55,
    z2: 14.4,
    material: 'radianite',
    penetrable: true,
    walkableTop: true,
    label: 'A Dice',
  },
  {
    id: 'a_west_crate',
    x1: 3.2,
    y1: 0,
    z1: 15.2,
    x2: 4.8,
    y2: 1.25,
    z2: 17.2,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng A Tây',
  },

  // Mid Courtyard Cover & Catwalk
  {
    id: 'mid_fountain',
    x1: 23.0,
    y1: 0,
    z1: 18.0,
    x2: 25.0,
    y2: 1.55,
    z2: 20.5,
    material: 'radianite',
    penetrable: true,
    walkableTop: true,
    label: 'Đài Giữa Mid',
  },
  {
    id: 'mid_arch_west_pillar',
    x1: 19.8,
    y1: 0,
    z1: 22.8,
    x2: 21.2,
    y2: 4.8,
    z2: 24.2,
    material: 'arch',
    label: 'Trụ Vòm Mid Tây',
  },
  {
    id: 'mid_arch_east_pillar',
    x1: 26.8,
    y1: 0,
    z1: 22.8,
    x2: 28.2,
    y2: 4.8,
    z2: 24.2,
    material: 'arch',
    label: 'Trụ Vòm Mid Đông',
  },
  {
    id: 'mid_arch_beam',
    x1: 19.8,
    y1: 4.2,
    z1: 22.8,
    x2: 28.2,
    y2: 5.2,
    z2: 24.2,
    material: 'arch',
  },
  {
    id: 'mid_catwalk_deck',
    x1: 18.8,
    y1: 0,
    z1: 12.2,
    x2: 21.5,
    y2: 1.2,
    z2: 16.5,
    material: 'slate',
    walkableTop: true,
    label: 'Lối Trên Mid Catwalk',
  },
  {
    id: 'mid_top_box',
    x1: 22.0,
    y1: 0,
    z1: 27.2,
    x2: 24.0,
    y2: 1.3,
    z2: 28.8,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng Đầu Mid',
  },

  // Site B Tactical Cover
  {
    id: 'b_default_crates',
    x1: 35.0,
    y1: 0,
    z1: 14.0,
    x2: 37.2,
    y2: 1.6,
    z2: 16.2,
    material: 'radianite',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng B Default',
  },
  {
    id: 'b_lane_crate',
    x1: 40.5,
    y1: 0,
    z1: 17.8,
    x2: 42.4,
    y2: 1.35,
    z2: 19.5,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng B Lane',
  },
  {
    id: 'b_boathouse_wall',
    x1: 36.2,
    y1: 0,
    z1: 10.6,
    x2: 39.8,
    y2: 2.2,
    z2: 11.4,
    material: 'brick',
    penetrable: true,
    label: 'Nhà Thuyền B',
  },
  {
    id: 'b_boathouse_crate',
    x1: 41.8,
    y1: 0,
    z1: 9.2,
    x2: 43.8,
    y2: 1.45,
    z2: 11.2,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng Sau B',
  },

  // A Main & B Main Lobby Cover
  {
    id: 'a_main_crate',
    x1: 11.2,
    y1: 0,
    z1: 26.5,
    x2: 13.2,
    y2: 1.35,
    z2: 28.2,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng A Main',
  },
  {
    id: 'b_main_crate',
    x1: 35.2,
    y1: 0,
    z1: 26.5,
    x2: 37.2,
    y2: 1.35,
    z2: 28.2,
    material: 'wood',
    penetrable: true,
    walkableTop: true,
    label: 'Thùng B Main',
  },

  // Buy Phase Energy Barriers (active only during 'buy' phase)
  {
    id: 'barrier_atk_a',
    x1: 1.0,
    y1: 0,
    z1: 31.4,
    x2: 14.5,
    y2: 5.8,
    z2: 32.0,
    material: 'glass',
    buyBarrier: 'attack',
    modeScope: 'all',
    label: 'Rào Mua Sắm Công A',
  },
  {
    id: 'barrier_atk_mid',
    x1: 15.8,
    y1: 0,
    z1: 31.4,
    x2: 32.5,
    y2: 5.8,
    z2: 32.0,
    material: 'glass',
    buyBarrier: 'attack',
    modeScope: 'all',
    label: 'Rào Mua Sắm Công Mid',
  },
  {
    id: 'barrier_atk_b',
    x1: 33.8,
    y1: 0,
    z1: 31.4,
    x2: 47.0,
    y2: 5.8,
    z2: 32.0,
    material: 'glass',
    buyBarrier: 'attack',
    modeScope: 'all',
    label: 'Rào Mua Sắm Công B',
  },
  {
    id: 'barrier_def_a',
    x1: 4.0,
    y1: 0,
    z1: 7.4,
    x2: 17.5,
    y2: 6.0,
    z2: 8.0,
    material: 'glass',
    buyBarrier: 'defense',
    modeScope: 'all',
    label: 'Rào Mua Sắm Thủ A',
  },
  {
    id: 'barrier_def_mid',
    x1: 22.0,
    y1: 0,
    z1: 7.4,
    x2: 26.0,
    y2: 6.0,
    z2: 8.0,
    material: 'glass',
    buyBarrier: 'defense',
    modeScope: 'all',
    label: 'Rào Mua Sắm Thủ Mid',
  },
  {
    id: 'barrier_def_b',
    x1: 33.0,
    y1: 0,
    z1: 7.4,
    x2: 38.0,
    y2: 6.0,
    z2: 8.0,
    material: 'glass',
    buyBarrier: 'defense',
    modeScope: 'all',
    label: 'Rào Mua Sắm Thủ B',
  },

  // 1v1 Duel Mode Seals (closes off Site B East of x=29.2 to focus action on Site A + Mid)
  {
    id: 'seal_1v1_north',
    x1: 29.2,
    y1: 0,
    z1: 1.0,
    x2: 30.5,
    y2: 6.5,
    z2: 8.5,
    material: 'glass',
    modeScope: '1v1_seal',
    label: 'Phong Ấn 1v1 Bắc',
  },
  {
    id: 'seal_1v1_market',
    x1: 29.2,
    y1: 0,
    z1: 11.2,
    x2: 30.5,
    y2: 6.5,
    z2: 15.2,
    material: 'glass',
    modeScope: '1v1_seal',
    label: 'Phong Ấn 1v1 Chợ',
  },
  {
    id: 'seal_1v1_south',
    x1: 29.2,
    y1: 0,
    z1: 24.5,
    x2: 30.5,
    y2: 6.5,
    z2: 39.0,
    material: 'glass',
    modeScope: '1v1_seal',
    label: 'Phong Ấn 1v1 Nam',
  },
];

/**
 * Converts FPS yaw/pitch (Three.js right-handed Y-up: yaw=0 faces -Z) to unit direction vector.
 */
export function valAimToDirection(yaw: number, pitch: number): ValVec3 {
  const clampedPitch = Math.max(-1.52, Math.min(1.52, pitch));
  const cosP = Math.cos(clampedPitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(clampedPitch),
    z: -Math.cos(yaw) * cosP,
  };
}

/**
 * Converts a 3D vector to FPS yaw/pitch angles matching valAimToDirection.
 */
export function valDirectionToAim(dx: number, dy: number, dz: number): { yaw: number; pitch: number } {
  const horiz = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.max(1e-6, horiz));
  return { yaw, pitch };
}

export function valGetRightVector(yaw: number): { x: number; z: number } {
  return {
    x: Math.cos(yaw),
    z: -Math.sin(yaw),
  };
}

export function getSiteAtPosition(
  x: number,
  z: number,
  mode: ValGameMode = 'swiftplay_5v5',
): ValSiteZone | null {
  for (const site of ASCENT_SITES) {
    if (mode === 'duel_1v1' && site.id === 'B') continue;
    if (x >= site.x1 && x <= site.x2 && z >= site.z1 && z <= site.z2) {
      return site;
    }
  }
  return null;
}

export function getActiveMapBoxes(
  mode: ValGameMode,
  buyPhaseActive: boolean,
  iceWalls: readonly ValIceWallSegment[] = [],
): ValMapBox[] {
  const result: ValMapBox[] = [];
  for (const box of ASCENT_MAP_BOXES) {
    if (box.modeScope === '1v1_seal' && mode !== 'duel_1v1') {
      continue;
    }
    if (box.buyBarrier && (!buyPhaseActive || mode === 'range')) {
      continue;
    }
    result.push(box);
  }
  for (const seg of iceWalls) {
    if (seg.hp <= 0) continue;
    result.push({
      id: seg.id,
      x1: seg.x1,
      y1: seg.y1,
      z1: seg.z1,
      x2: seg.x2,
      y2: seg.y2,
      z2: seg.z2,
      material: 'glass',
      penetrable: false,
      walkableTop: true,
      label: 'Tường Băng Sage',
    });
  }
  return result;
}

export function getFloorHeightAt(
  x: number,
  z: number,
  currentY: number,
  boxes: readonly ValMapBox[],
  ramps: readonly ValMapRamp[] = ASCENT_MAP_RAMPS,
): number {
  let floorY = 0;
  const maxStepReach = currentY + VAL_PLAYER_STEP_HEIGHT + 0.14;

  for (const ramp of ramps) {
    const pad = VAL_PLAYER_RADIUS * 0.45;
    if (x >= ramp.x1 - pad && x <= ramp.x2 + pad && z >= ramp.z1 - pad && z <= ramp.z2 + pad) {
      const span =
        ramp.axis === 'x' ? Math.max(0.001, ramp.x2 - ramp.x1) : Math.max(0.001, ramp.z2 - ramp.z1);
      const rawT = ramp.axis === 'x' ? (x - ramp.x1) / span : (z - ramp.z1) / span;
      const clampedRaw = Math.max(0, Math.min(1, rawT));
      const t = ramp.dir === 1 ? clampedRaw : 1 - clampedRaw;
      const rampY = ramp.yLow + (ramp.yHigh - ramp.yLow) * t;
      if (rampY <= maxStepReach && rampY > floorY) {
        floorY = rampY;
      }
    }
  }

  const footRadius = VAL_PLAYER_RADIUS * 0.85;
  for (const box of boxes) {
    if (!box.walkableTop) continue;
    if (
      x + footRadius > box.x1 &&
      x - footRadius < box.x2 &&
      z + footRadius > box.z1 &&
      z - footRadius < box.z2
    ) {
      if (box.y2 <= currentY + VAL_PLAYER_STEP_HEIGHT + 0.08 && box.y2 > floorY) {
        floorY = box.y2;
      }
    }
  }

  return floorY;
}

function collidesHorizontallyAt(
  x: number,
  y: number,
  z: number,
  height: number,
  boxes: readonly ValMapBox[],
): boolean {
  const r = VAL_PLAYER_RADIUS;
  for (const box of boxes) {
    if (x + r <= box.x1 || x - r >= box.x2 || z + r <= box.z1 || z - r >= box.z2) {
      continue;
    }
    if (y + VAL_PLAYER_STEP_HEIGHT < box.y2 && y + height > box.y1 + 0.02) {
      return true;
    }
  }
  return false;
}

export interface ValMove3DParams {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  crouch: boolean;
  dtSec: number;
  boxes: readonly ValMapBox[];
  ramps?: readonly ValMapRamp[];
}

export interface ValMove3DResult {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
}

export function resolvePlayerMovement3D(params: ValMove3DParams): ValMove3DResult {
  const ramps = params.ramps ?? ASCENT_MAP_RAMPS;
  const height = params.crouch ? VAL_PLAYER_HEIGHT_CROUCH : VAL_PLAYER_HEIGHT_STAND;
  const totalDt = Math.max(0, Math.min(0.25, params.dtSec));
  if (totalDt <= 0) {
    return {
      x: params.x,
      y: params.y,
      z: params.z,
      vx: params.vx,
      vy: params.vy,
      vz: params.vz,
      grounded: params.grounded,
    };
  }

  const maxStepDisp = VAL_PLAYER_RADIUS * 0.55;
  const horizDisp = Math.hypot(params.vx * totalDt, params.vz * totalDt);
  const substeps = Math.max(1, Math.min(8, Math.ceil(Math.max(horizDisp / maxStepDisp, totalDt / 0.05))));
  const dt = totalDt / substeps;

  let { x, y, z, vx, vy, vz, grounded } = params;

  for (let step = 0; step < substeps; step++) {
    // Resolve X axis with step-up / ramp awareness
    const tryX = Math.max(1 + VAL_PLAYER_RADIUS, Math.min(ASCENT_WIDTH - 1 - VAL_PLAYER_RADIUS, x + vx * dt));
    const floorAtX = getFloorHeightAt(tryX, z, y, params.boxes, ramps);
    const effYX = floorAtX > y && floorAtX <= y + VAL_PLAYER_STEP_HEIGHT + 0.14 ? floorAtX : y;
    if (!collidesHorizontallyAt(tryX, effYX, z, height, params.boxes)) {
      x = tryX;
      if (effYX > y && vy <= 0) {
        y = effYX;
      }
    } else {
      vx = 0;
    }

    // Resolve Z axis with step-up / ramp awareness
    const tryZ = Math.max(1 + VAL_PLAYER_RADIUS, Math.min(ASCENT_DEPTH - 1 - VAL_PLAYER_RADIUS, z + vz * dt));
    const floorAtZ = getFloorHeightAt(x, tryZ, y, params.boxes, ramps);
    const effYZ = floorAtZ > y && floorAtZ <= y + VAL_PLAYER_STEP_HEIGHT + 0.14 ? floorAtZ : y;
    if (!collidesHorizontallyAt(x, effYZ, tryZ, height, params.boxes)) {
      z = tryZ;
      if (effYZ > y && vy <= 0) {
        y = effYZ;
      }
    } else {
      vz = 0;
    }

    // Gravity & vertical ceiling / floor resolution
    vy += VAL_PLAYER_GRAVITY * dt;
    let ny = y + vy * dt;

    if (vy > 0) {
      // Check ceiling collision (e.g., arches / Heaven underside)
      for (const box of params.boxes) {
        if (
          x + VAL_PLAYER_RADIUS <= box.x1 ||
          x - VAL_PLAYER_RADIUS >= box.x2 ||
          z + VAL_PLAYER_RADIUS <= box.z1 ||
          z - VAL_PLAYER_RADIUS >= box.z2
        ) {
          continue;
        }
        if (y + height <= box.y1 + 0.05 && ny + height > box.y1) {
          ny = box.y1 - height;
          vy = 0;
        }
      }
    }

    const finalFloor = getFloorHeightAt(x, z, Math.max(y, ny), params.boxes, ramps);
    if (ny <= finalFloor + 0.02 && vy <= 0) {
      y = finalFloor;
      vy = 0;
      grounded = true;
    } else if (grounded && vy <= 0 && y >= finalFloor && y - finalFloor <= VAL_PLAYER_STEP_HEIGHT + 0.14) {
      // Smooth downhill ramp adherence
      y = finalFloor;
      vy = 0;
      grounded = true;
    } else {
      y = Math.max(0, ny);
      grounded = y <= finalFloor + 0.01 && vy <= 0;
      if (grounded) {
        y = finalFloor;
        vy = 0;
      }
    }
  }

  return { x, y, z, vx, vy, vz, grounded };
}

/**
 * IEEE-safe ray-vs-AABB slab intersection returning the closest box hit along [0, maxDist].
 */
export function raycastBoxes3D(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  boxes: readonly ValMapBox[],
): ValBoxRayHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8 || maxDist <= 0) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  let bestDist = maxDist;
  let bestBox: ValMapBox | null = null;
  let bestNx = 0;
  let bestNy = 0;
  let bestNz = 0;

  for (const box of boxes) {
    let tMin = 0;
    let tMax = bestDist;
    let hitNx = 0;
    let hitNy = 0;
    let hitNz = 0;

    // X slab
    if (Math.abs(ndx) < 1e-8) {
      if (ox < box.x1 || ox > box.x2) continue;
    } else {
      const inv = 1 / ndx;
      let t1 = (box.x1 - ox) * inv;
      let t2 = (box.x2 - ox) * inv;
      let n = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        n = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = n;
        hitNy = 0;
        hitNz = 0;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    // Y slab
    if (Math.abs(ndy) < 1e-8) {
      if (oy < box.y1 || oy > box.y2) continue;
    } else {
      const inv = 1 / ndy;
      let t1 = (box.y1 - oy) * inv;
      let t2 = (box.y2 - oy) * inv;
      let n = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        n = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = 0;
        hitNy = n;
        hitNz = 0;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    // Z slab
    if (Math.abs(ndz) < 1e-8) {
      if (oz < box.z1 || oz > box.z2) continue;
    } else {
      const inv = 1 / ndz;
      let t1 = (box.z1 - oz) * inv;
      let t2 = (box.z2 - oz) * inv;
      let n = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        n = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = 0;
        hitNy = 0;
        hitNz = n;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    if (tMin >= 0 && tMin < bestDist) {
      bestDist = tMin;
      bestBox = box;
      bestNx = hitNx;
      bestNy = hitNy;
      bestNz = hitNz;
    }
  }

  if (!bestBox) return null;
  return {
    dist: bestDist,
    hitX: ox + ndx * bestDist,
    hitY: oy + ndy * bestDist,
    hitZ: oz + ndz * bestDist,
    box: bestBox,
    normal: { x: bestNx, y: bestNy, z: bestNz },
  };
}

export function rayIntersectsSmoke(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  smokes: readonly ValSmokeZone[],
): boolean {
  if (smokes.length === 0 || maxDist <= 0) return false;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8) return false;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  for (const s of smokes) {
    const sy = s.y + s.radius * 0.52;
    const lx = s.x - ox;
    const ly = sy - oy;
    const lz = s.z - oz;
    const proj = lx * ndx + ly * ndy + lz * ndz;
    const clampedT = Math.max(0, Math.min(maxDist, proj));
    const cx = ox + ndx * clampedT - s.x;
    const cy = oy + ndy * clampedT - sy;
    const cz = oz + ndz * clampedT - s.z;
    if (cx * cx + cy * cy + cz * cz <= s.radius * s.radius) {
      return true;
    }
  }
  return false;
}

function rayIntersectsAABB(
  ox: number,
  oy: number,
  oz: number,
  ndx: number,
  ndy: number,
  ndz: number,
  maxDist: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(ndx) < 1e-8) {
    if (ox < x1 || ox > x2) return null;
  } else {
    const inv = 1 / ndx;
    let t1 = (x1 - ox) * inv;
    let t2 = (x2 - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(ndy) < 1e-8) {
    if (oy < y1 || oy > y2) return null;
  } else {
    const inv = 1 / ndy;
    let t1 = (y1 - oy) * inv;
    let t2 = (y2 - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(ndz) < 1e-8) {
    if (oz < z1 || oz > z2) return null;
  } else {
    const inv = 1 / ndz;
    let t1 = (z1 - oz) * inv;
    let t2 = (z2 - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= maxDist ? tMin : null;
}

export function rayIntersectsPlayerHitbox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  target: { x: number; y: number; z: number; crouch: boolean },
): ValPlayerRayHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8 || maxDist <= 0) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  const headHalf = 0.21;
  const bodyHalf = 0.3;
  const legHalf = 0.26;

  const headY1 = target.crouch ? target.y + 0.94 : target.y + 1.44;
  const headY2 = target.crouch ? target.y + 1.32 : target.y + 1.84;
  const bodyY1 = target.crouch ? target.y + 0.42 : target.y + 0.72;
  const bodyY2 = headY1;
  const legY1 = target.y;
  const legY2 = bodyY1;

  const headT = rayIntersectsAABB(
    ox,
    oy,
    oz,
    ndx,
    ndy,
    ndz,
    maxDist,
    target.x - headHalf,
    headY1,
    target.z - headHalf,
    target.x + headHalf,
    headY2,
    target.z + headHalf,
  );
  const bodyT = rayIntersectsAABB(
    ox,
    oy,
    oz,
    ndx,
    ndy,
    ndz,
    maxDist,
    target.x - bodyHalf,
    bodyY1,
    target.z - bodyHalf,
    target.x + bodyHalf,
    bodyY2,
    target.z + bodyHalf,
  );
  const legT = rayIntersectsAABB(
    ox,
    oy,
    oz,
    ndx,
    ndy,
    ndz,
    maxDist,
    target.x - legHalf,
    legY1,
    target.z - legHalf,
    target.x + legHalf,
    legY2,
    target.z + legHalf,
  );

  let bestT: number | null = null;
  let bestZone: ValHitZone = 'body';

  if (bodyT !== null) {
    bestT = bodyT;
    bestZone = 'body';
  }
  if (legT !== null && (bestT === null || legT < bestT)) {
    bestT = legT;
    bestZone = 'leg';
  }
  // Favor head hitbox if within 0.08m tie margin of torso hit
  if (headT !== null && (bestT === null || headT <= bestT + 0.08)) {
    bestT = headT;
    bestZone = 'head';
  }

  if (bestT === null) return null;
  return {
    dist: bestT,
    zone: bestZone,
    hitX: ox + ndx * bestT,
    hitY: oy + ndy * bestT,
    hitZ: oz + ndz * bestT,
  };
}

export function hasLineOfSight3D(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: readonly ValMapBox[],
  smokes: readonly ValSmokeZone[] = [],
  fireWalls: readonly ValFireZone[] = [],
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return true;

  const hit = raycastBoxes3D(ax, ay, az, dx, dy, dz, dist - 0.05, boxes);
  if (hit !== null) {
    return false;
  }

  if (smokes.length > 0 && rayIntersectsSmoke(ax, ay, az, dx, dy, dz, dist, smokes)) {
    return false;
  }

  if (fireWalls.length > 0) {
    const ndx = dx / dist;
    const ndy = dy / dist;
    const ndz = dz / dist;
    for (const f of fireWalls) {
      if (f.kind !== 'wall_seg') continue;
      const hitFire = rayIntersectsAABB(
        ax,
        ay,
        az,
        ndx,
        ndy,
        ndz,
        dist,
        f.x - f.radius,
        f.y,
        f.z - f.radius,
        f.x + f.radius,
        f.y + f.height,
        f.z + f.radius,
      );
      if (hitFire !== null) {
        return false;
      }
    }
  }

  return true;
}

export function isPointInsideAnyBox(
  x: number,
  y: number,
  z: number,
  boxes: readonly ValMapBox[],
  radius = VAL_PLAYER_RADIUS,
  height = VAL_PLAYER_HEIGHT_STAND,
): boolean {
  return collidesHorizontallyAt(
    x,
    y,
    z,
    height,
    boxes.map((b) => ({
      ...b,
      x1: b.x1 - (radius - VAL_PLAYER_RADIUS),
      x2: b.x2 + (radius - VAL_PLAYER_RADIUS),
      z1: b.z1 - (radius - VAL_PLAYER_RADIUS),
      z2: b.z2 + (radius - VAL_PLAYER_RADIUS),
    })),
  );
}
