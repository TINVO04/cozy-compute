import * as THREE from 'three';
import type { DntuFloorId } from '@cozy/game-data';
import type { HorrorAssetManager } from '../horror/assets';
import type { AabbCollider } from '../tour/tour-types';

export interface DntuSetDressingUpdateResult {
  ceilingFlickerLightIntensity: number;
  electricalBuzzTrigger: boolean;
}

interface FloorBoundsSpec {
  readonly roomId: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floorY: number;
  readonly ceilingY: number;
}

interface FluorescentFixtureSpec {
  readonly x: number;
  readonly ceilingY: number;
  readonly z: number;
  readonly yaw?: number;
  readonly crooked?: boolean;
  readonly phase?: number;
}

interface ExitSignSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly corruptedRed?: boolean;
}

interface AltarPlacementSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

interface TalismanClusterSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly withTape?: boolean;
  readonly withChain?: boolean;
  readonly doubleSided?: boolean;
}

interface BodyShroudSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pose: 'supine' | 'seated_vr';
}

interface OverturnedFurnitureSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly withCrookedDesk?: boolean;
}

interface WallPleaSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly messageIdx: 0 | 1 | 2;
  readonly withHandprints?: boolean;
}

interface FloorStainSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly kind: 'drag_trail' | 'puddle' | 'handprints';
}

interface HijackedScreenSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly largeStudio?: boolean;
}

interface FloorDressingLayout {
  readonly fixtures: readonly FluorescentFixtureSpec[];
  readonly exitSigns: readonly ExitSignSpec[];
  readonly altars: readonly AltarPlacementSpec[];
  readonly talismans: readonly TalismanClusterSpec[];
  readonly bodies: readonly BodyShroudSpec[];
  readonly furniture: readonly OverturnedFurnitureSpec[];
  readonly wallPleas: readonly WallPleaSpec[];
  readonly floorStains: readonly FloorStainSpec[];
  readonly screens: readonly HijackedScreenSpec[];
}

interface ActiveFixture {
  group: THREE.Group;
  swingPivot: THREE.Group | null;
  tubeMat: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  crooked: boolean;
  phase: number;
}

interface ActiveBodyShroud {
  twitchPivot: THREE.Group;
  seed: number;
}

interface ActiveSmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseY: number;
  phase: number;
}

interface ActiveCandleFlame {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseY: number;
  phase: number;
}

interface ActiveTalismanStrip {
  pivot: THREE.Object3D;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
  worldPos: THREE.Vector3;
}

interface RattlingProp {
  target: THREE.Object3D;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  worldPos: THREE.Vector3;
  shakeAmp: number;
  phase: number;
}

interface UpgradedFloorMaterialRecord {
  material: THREE.MeshStandardMaterial;
  prevNormalMap: THREE.Texture | null;
  prevRoughnessMap: THREE.Texture | null;
  prevNormalScaleX: number;
  prevNormalScaleY: number;
  prevRoughness: number;
  prevMetalness: number;
}

const UV_WALL_PLEA_MESSAGES = [
  'QUÂN ƠI MỞ CỬA CHO EM!',
  'HỌC KỲ 13 KHÔNG CÓ LỐI RA',
  'ĐỪNG NHÌN VÀO GƯƠNG',
] as const;

const DUST_MOTE_COUNT = 160;
const DUST_BOX_HALF_XZ = 7.0;
const DUST_BOX_HALF_Y = 2.6;

const TMP_FWD = new THREE.Vector3();
const TMP_RIGHT = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();

/**
 * Verified positive walkable & prop-safe room bounds across all 7 DNTU floors.
 * Every set-dressing prop stays strictly inside these verified bounds.
 */
export const DNTU_VERIFIED_DRESSING_BOUNDS: Record<DntuFloorId, readonly FloorBoundsSpec[]> = {
  'khuon-vien-dntu': [
    { roomId: 'cong-chinh', minX: 38, maxX: 58, minZ: 173, maxZ: 200, floorY: 0, ceilingY: 32 },
    { roomId: 'san-nhac-nuoc', minX: 14, maxX: 82, minZ: 117, maxZ: 173.2, floorY: 0, ceilingY: 32 },
    { roomId: 'cong-vien-san-khau', minX: 60, maxX: 83, minZ: 62, maxZ: 117, floorY: 0, ceilingY: 32 },
    { roomId: 'ho-boi-paradise', minX: 98, maxX: 135.5, minZ: 112, maxZ: 154, floorY: 0, ceilingY: 32 },
    { roomId: 'nha-f-cong-nghe', minX: 85, maxX: 109, minZ: 2, maxZ: 70, floorY: 0, ceilingY: 32 },
    { roomId: 'ky-tuc-xa', minX: 0, maxX: 43, minZ: 2, maxZ: 62, floorY: 0, ceilingY: 32 },
  ],
  'nt-khu-a': [
    { roomId: 'sanh-hieu-bo-a', minX: 0, maxX: 26, minZ: 15, maxZ: 22, floorY: 0, ceilingY: 3.9 },
    {
      roomId: 'giang-duong-ly-thuyet',
      minX: 0,
      maxX: 11,
      minZ: 0,
      maxZ: 15,
      floorY: 0,
      ceilingY: 3.9,
    },
    { roomId: 'phong-hop-quoc-te', minX: 11, maxX: 18.5, minZ: 0, maxZ: 15, floorY: 0, ceilingY: 3.9 },
    { roomId: 'truong-quay-dntu', minX: 18.5, maxX: 26, minZ: 0, maxZ: 15, floorY: 0, ceilingY: 3.9 },
  ],
  'nt-thu-vien-c': [
    { roomId: 'sanh-thu-vien', minX: 0, maxX: 22, minZ: 18, maxZ: 26, floorY: 0, ceilingY: 4.2 },
    { roomId: 'khu-doc-sach', minX: 0, maxX: 22, minZ: 7, maxZ: 18, floorY: 0, ceilingY: 4.2 },
    { roomId: 'khu-opac-nhom', minX: 0, maxX: 22, minZ: 0, maxZ: 7, floorY: 0, ceilingY: 4.2 },
  ],
  'nt-khu-g': [
    { roomId: 'sanh-mot-cua', minX: 0, maxX: 14, minZ: 0, maxZ: 22, floorY: 0, ceilingY: 3.7 },
    { roomId: 'phong-gym-fitness', minX: 14, maxX: 26, minZ: 0, maxZ: 22, floorY: 0, ceilingY: 3.7 },
    { roomId: 'phong-tin-hoc-ke-toan', minX: 0, maxX: 14, minZ: 0, maxZ: 22, floorY: 4.0, ceilingY: 8.6 },
    { roomId: 'hoi-truong-g', minX: 14, maxX: 26, minZ: 0, maxZ: 22, floorY: 4.0, ceilingY: 8.6 },
  ],
  'nt-nha-f': [
    { roomId: 'hanh-lang-innovation', minX: 7.5, maxX: 14.5, minZ: 0, maxZ: 28, floorY: 0, ceilingY: 4.0 },
    { roomId: 'phong-vr-lab', minX: 0, maxX: 7.5, minZ: 14, maxZ: 28, floorY: 0, ceilingY: 4.0 },
    { roomId: 'khu-in-3d-src', minX: 0, maxX: 7.5, minZ: 0, maxZ: 14, floorY: 0, ceilingY: 4.0 },
    { roomId: 'phong-dien-tu-smc', minX: 14.5, maxX: 22, minZ: 0, maxZ: 28, floorY: 0, ceilingY: 4.0 },
  ],
  'nt-khoi-b': [
    { roomId: 'sanh-khoi-b', minX: 0, maxX: 22, minZ: 14, maxZ: 22, floorY: 0, ceilingY: 3.8 },
    { roomId: 'nha-hang-khach-san', minX: 0, maxX: 13.5, minZ: 0, maxZ: 14, floorY: 0, ceilingY: 3.8 },
    { roomId: 'buong-phong-5-sao', minX: 13.5, maxX: 22, minZ: 0, maxZ: 14, floorY: 0, ceilingY: 3.8 },
  ],
  'nt-ktx-d': [
    { roomId: 'canteen-dntu', minX: 0, maxX: 20, minZ: 0, maxZ: 18, floorY: 0, ceilingY: 3.35 },
    { roomId: 'phong-o-ktx', minX: 0, maxX: 20, minZ: 0, maxZ: 18, floorY: 3.6, ceilingY: 7.2 },
  ],
};

/**
 * Curated room-by-room folk-campus horror layouts across all 6 interior buildings + outdoor campus.
 * Inspired by Red Candle Games (*Devotion* & *Detention*), *White Day*, and *Outlast 2* St. Sybil School.
 */
const FLOOR_LAYOUTS: Record<DntuFloorId, FloorDressingLayout> = {
  'khuon-vien-dntu': {
    fixtures: [],
    exitSigns: [],
    altars: [
      // Công Viên Sân Khấu Folk Memorial Altar (clear of turf steps)
      { x: 63.2, y: 0.0, z: 84.0, yaw: 0.35 },
    ],
    talismans: [
      // Flush on Cổng 1 West Guard Booth wall, Stage backdrop wall & Nhà F portal pillar
      { x: 40.74, y: 1.55, z: 183.6, yaw: Math.PI * 0.5, withTape: true, withChain: true },
      { x: 66.2, y: 1.55, z: 72.44, yaw: 0, withTape: true, withChain: true },
      { x: 93.54, y: 1.55, z: 56.2, yaw: Math.PI * 0.5, withTape: true, withChain: false },
    ],
    bodies: [{ x: 65.4, y: 0.0, z: 108.0, yaw: -0.45, pose: 'supine' }],
    furniture: [
      { x: 42.6, y: 0.0, z: 179.4, yaw: 0.8, withCrookedDesk: true },
      { x: 44.5, y: 0.0, z: 160.5, yaw: -1.1 },
      { x: 52.4, y: 0.0, z: 163.0, yaw: 2.1 },
      { x: 62.4, y: 0.0, z: 99.5, yaw: 0.45 },
      { x: 104.2, y: 0.0, z: 138.0, yaw: -0.75 },
    ],
    wallPleas: [
      // Flush against Khu A south facade, Thư Viện C east wall & KTX south facade
      { x: 41.5, y: 1.5, z: 173.05, yaw: 0, messageIdx: 0, withHandprints: true },
      { x: 60.34, y: 1.5, z: 96.2, yaw: Math.PI * 0.5, messageIdx: 1, withHandprints: true },
      { x: 19.5, y: 1.5, z: 35.64, yaw: 0, messageIdx: 2, withHandprints: false },
    ],
    floorStains: [
      { x: 46.8, y: 0.032, z: 188.0, yaw: 0.2, kind: 'drag_trail' },
      { x: 48.2, y: 0.032, z: 182.5, yaw: 0.7, kind: 'puddle' },
      { x: 47.5, y: 0.032, z: 159.0, yaw: 1.1, kind: 'puddle' },
      { x: 45.2, y: 0.032, z: 164.2, yaw: -0.15, kind: 'drag_trail' },
      { x: 64.5, y: 0.032, z: 88.5, yaw: 0.5, kind: 'puddle' },
      { x: 104.5, y: 0.032, z: 134.0, yaw: 0.9, kind: 'drag_trail' },
      { x: 103.5, y: 0.032, z: 141.0, yaw: 0.0, kind: 'puddle' },
      { x: 96.8, y: 0.032, z: 63.5, yaw: 0.35, kind: 'puddle' },
    ],
    screens: [],
  },

  'nt-khu-a': {
    fixtures: [
      { x: 6.5, ceilingY: 3.86, z: 18.5, yaw: 0, phase: 0.2 },
      { x: 14.2, ceilingY: 3.86, z: 18.5, yaw: 0, crooked: true, phase: 1.3 },
      { x: 21.2, ceilingY: 3.86, z: 18.5, yaw: 0, phase: 2.5 },
      { x: 5.5, ceilingY: 3.86, z: 6.2, yaw: Math.PI * 0.5, phase: 3.4 },
      { x: 14.75, ceilingY: 3.86, z: 7.5, yaw: Math.PI * 0.5, phase: 4.1 },
      { x: 22.25, ceilingY: 3.86, z: 7.2, yaw: Math.PI * 0.5, phase: 5.0 },
    ],
    exitSigns: [
      { x: 10.2, y: 3.05, z: 21.95, yaw: Math.PI, corruptedRed: false },
      { x: 19.8, y: 3.22, z: 15.11, yaw: 0, corruptedRed: true },
      { x: 22.2, y: 3.22, z: 14.88, yaw: Math.PI, corruptedRed: true },
    ],
    altars: [
      // Khu A Giảng Đường Folk Memorial Altar (clear of podium step)
      { x: 9.6, y: 0.0, z: 2.95, yaw: -0.35 },
    ],
    talismans: [
      { x: 10.89, y: 1.52, z: 12.6, yaw: -Math.PI * 0.5, withTape: true, withChain: true },
      { x: 19.8, y: 1.48, z: 15.12, yaw: 0, withTape: true, withChain: false },
      { x: 11.11, y: 1.52, z: 9.5, yaw: Math.PI * 0.5, withTape: true },
    ],
    bodies: [{ x: 20.3, y: 0.0, z: 11.8, yaw: 0.65, pose: 'supine' }],
    furniture: [
      { x: 5.5, y: 0.0, z: 13.0, yaw: 1.1, withCrookedDesk: false },
      { x: 2.2, y: 0.0, z: 2.95, yaw: -0.6 },
      { x: 16.8, y: 0.0, z: 11.8, yaw: 0.5 },
    ],
    wallPleas: [
      { x: 0.04, y: 1.65, z: 5.4, yaw: Math.PI * 0.5, messageIdx: 0, withHandprints: true },
      { x: 18.39, y: 1.62, z: 6.5, yaw: -Math.PI * 0.5, messageIdx: 1, withHandprints: true },
    ],
    floorStains: [
      { x: 11.4, y: 0.0, z: 18.5, yaw: 0.4, kind: 'puddle' },
      { x: 5.5, y: 0.0, z: 8.8, yaw: 0.15, kind: 'drag_trail' },
      { x: 5.5, y: 0.0, z: 4.4, yaw: -0.4, kind: 'handprints' },
      { x: 22.2, y: 0.0, z: 8.8, yaw: 0.9, kind: 'puddle' },
    ],
    screens: [
      // Khu A TV Studio Hijacked Broadcast Wall & Control Screens (flush on studio walls/desks)
      { x: 22.25, y: 1.82, z: 0.12, yaw: 0, largeStudio: true },
      { x: 25.45, y: 1.24, z: 10.6, yaw: -Math.PI * 0.5 },
    ],
  },

  'nt-thu-vien-c': {
    fixtures: [
      { x: 7.2, ceilingY: 4.16, z: 22.0, yaw: 0, phase: 0.5 },
      { x: 15.2, ceilingY: 4.16, z: 22.0, yaw: 0, phase: 1.8 },
      { x: 6.8, ceilingY: 4.16, z: 12.5, yaw: 0, crooked: true, phase: 2.7 },
      { x: 15.4, ceilingY: 4.16, z: 12.5, yaw: 0, phase: 3.9 },
      { x: 11.0, ceilingY: 4.16, z: 3.8, yaw: 0, phase: 4.8 },
    ],
    exitSigns: [
      { x: 11.0, y: 3.15, z: 25.95, yaw: Math.PI, corruptedRed: false },
      { x: 14.0, y: 3.18, z: 0.05, yaw: 0, corruptedRed: true },
    ],
    altars: [
      // Thư Viện C Khu Đọc Sách Folk Memorial Altar (clear of reading tables)
      { x: 20.6, y: 0.0, z: 17.1, yaw: -2.1 },
    ],
    talismans: [
      { x: 3.1, y: 1.52, z: 9.28, yaw: 0, withTape: true, withChain: true },
      { x: 18.6, y: 1.5, z: 0.05, yaw: 0, withTape: true },
    ],
    bodies: [],
    furniture: [
      { x: 14.2, y: 0.0, z: 20.6, yaw: 0.9 },
      { x: 11.2, y: 0.0, z: 14.8, yaw: -1.3, withCrookedDesk: true },
      { x: 11.4, y: 0.0, z: 10.4, yaw: 0.6 },
    ],
    wallPleas: [
      { x: 21.95, y: 1.65, z: 15.2, yaw: -Math.PI * 0.5, messageIdx: 1, withHandprints: true },
      { x: 0.04, y: 1.58, z: 17.5, yaw: Math.PI * 0.5, messageIdx: 0, withHandprints: false },
    ],
    floorStains: [
      { x: 10.8, y: 0.0, z: 21.6, yaw: 0.2, kind: 'puddle' },
      { x: 11.6, y: 0.0, z: 12.8, yaw: 1.2, kind: 'drag_trail' },
      { x: 8.8, y: 0.0, z: 4.2, yaw: 0.6, kind: 'puddle' },
    ],
    screens: [
      // Thư Viện OPAC Hijacked Computer Terminals resting cleanly on desk surfaces (Y=0.75 -> center Y=1.10)
      { x: 3.55, y: 1.1, z: 1.55, yaw: 0 },
      { x: 5.2, y: 1.1, z: 1.55, yaw: 0 },
      { x: 3.55, y: 1.1, z: 4.45, yaw: 0 },
    ],
  },

  'nt-khu-g': {
    fixtures: [
      { x: 7.0, ceilingY: 3.66, z: 16.5, yaw: Math.PI * 0.5, phase: 0.3 },
      { x: 7.0, ceilingY: 3.66, z: 7.5, yaw: Math.PI * 0.5, phase: 1.6 },
      { x: 19.8, ceilingY: 3.66, z: 11.0, yaw: Math.PI * 0.5, crooked: true, phase: 2.4 },
      { x: 5.8, ceilingY: 8.54, z: 9.5, yaw: Math.PI * 0.5, phase: 3.5 },
      { x: 20.0, ceilingY: 8.54, z: 14.0, yaw: 0, phase: 4.7 },
    ],
    exitSigns: [
      { x: 7.0, y: 2.92, z: 21.94, yaw: Math.PI, corruptedRed: false },
      { x: 14.13, y: 6.85, z: 2.25, yaw: Math.PI * 0.5, corruptedRed: true },
    ],
    altars: [
      // Khu G Hội Trường 250 Memorial Altar beside stage steps
      { x: 16.2, y: 4.0, z: 16.4, yaw: Math.PI },
    ],
    talismans: [
      { x: 4.05, y: 0.92, z: 14.62, yaw: 0, withTape: true, withChain: true, doubleSided: true },
      // Khu G Server Racks Talisman Clusters (T2 IT Lab)
      { x: 4.8, y: 5.75, z: 0.06, yaw: 0, withTape: true },
      { x: 9.77, y: 5.45, z: 5.9, yaw: -Math.PI * 0.5, withTape: true, doubleSided: true },
      // Gym North Mirror Border Talismans
      { x: 17.05, y: 1.55, z: 0.1, yaw: 0, withTape: true },
    ],
    bodies: [
      // Sheet-draped body silhouette aligned lengthwise along Khu G Gym Bench (`gym_bench_164`)
      { x: 22.0, y: 0.56, z: 16.4, yaw: Math.PI * 0.5, pose: 'supine' },
    ],
    furniture: [
      { x: 8.4, y: 0.0, z: 9.2, yaw: 0.75 },
      { x: 4.85, y: 4.0, z: 11.3, yaw: -0.5, withCrookedDesk: true },
      { x: 23.2, y: 4.0, z: 16.2, yaw: 0.9 },
    ],
    wallPleas: [
      { x: 24.85, y: 1.62, z: 0.04, yaw: 0, messageIdx: 2, withHandprints: true },
      { x: 0.04, y: 5.65, z: 14.9, yaw: Math.PI * 0.5, messageIdx: 0, withHandprints: true },
      { x: 25.96, y: 5.7, z: 14.0, yaw: -Math.PI * 0.5, messageIdx: 1, withHandprints: false },
    ],
    floorStains: [
      { x: 6.8, y: 0.0, z: 17.2, yaw: 0.3, kind: 'puddle' },
      { x: 20.6, y: 0.0, z: 12.4, yaw: 0.45, kind: 'drag_trail' },
      { x: 4.6, y: 4.0, z: 8.4, yaw: 0.8, kind: 'puddle' },
      { x: 19.8, y: 4.0, z: 15.2, yaw: 0.1, kind: 'drag_trail' },
    ],
    screens: [
      // Khu G IT Lab T2 Hijacked Monitors on computer desks
      { x: 3.15, y: 5.07, z: 6.08, yaw: 0 },
      { x: 6.45, y: 5.07, z: 6.08, yaw: 0 },
      { x: 8.05, y: 5.07, z: 6.08, yaw: 0 },
    ],
  },

  'nt-nha-f': {
    fixtures: [
      { x: 11.0, ceilingY: 3.95, z: 22.0, yaw: Math.PI * 0.5, phase: 0.4 },
      { x: 11.0, ceilingY: 3.95, z: 11.5, yaw: Math.PI * 0.5, crooked: true, phase: 1.7 },
      { x: 4.0, ceilingY: 3.95, z: 21.0, yaw: Math.PI * 0.5, phase: 2.8 },
      { x: 4.0, ceilingY: 3.95, z: 7.0, yaw: Math.PI * 0.5, phase: 3.9 },
      { x: 18.0, ceilingY: 3.95, z: 14.5, yaw: Math.PI * 0.5, phase: 5.1 },
    ],
    exitSigns: [
      { x: 11.0, y: 2.95, z: 27.94, yaw: Math.PI, corruptedRed: false },
      { x: 11.0, y: 3.12, z: 0.06, yaw: 0, corruptedRed: true },
    ],
    altars: [
      // Nhà F VR Lab Folk Memorial Altar
      { x: 5.5, y: 0.0, z: 15.8, yaw: -0.4 },
    ],
    talismans: [
      // VR Chamber Glass Partition Talismans & Quarantine Tape (flush on X=7.47 glass wall & SMC cabinet)
      { x: 7.47, y: 1.55, z: 16.9, yaw: -Math.PI * 0.5, withTape: true, withChain: true, doubleSided: true },
      { x: 7.47, y: 1.55, z: 25.1, yaw: -Math.PI * 0.5, withTape: true, doubleSided: true },
      { x: 18.2, y: 1.42, z: 7.33, yaw: 0, withTape: true },
    ],
    bodies: [
      // Sheet-draped mannequin/body silhouette slumped in VR Chair
      { x: 3.2, y: 0.0, z: 22.8, yaw: 0.45, pose: 'seated_vr' },
    ],
    furniture: [
      { x: 5.4, y: 0.0, z: 5.2, yaw: 1.05, withCrookedDesk: true },
      { x: 16.2, y: 0.0, z: 15.4, yaw: -0.9 },
    ],
    wallPleas: [
      { x: 0.04, y: 1.65, z: 23.2, yaw: Math.PI * 0.5, messageIdx: 0, withHandprints: true },
      { x: 21.96, y: 1.6, z: 13.5, yaw: -Math.PI * 0.5, messageIdx: 1, withHandprints: true },
    ],
    floorStains: [
      { x: 9.8, y: 0.0, z: 19.6, yaw: -0.8, kind: 'drag_trail' },
      { x: 11.2, y: 0.0, z: 22.8, yaw: 0.2, kind: 'puddle' },
      { x: 3.8, y: 0.0, z: 21.8, yaw: 0.5, kind: 'handprints' },
      { x: 17.4, y: 0.0, z: 13.0, yaw: 0.9, kind: 'puddle' },
    ],
    screens: [
      // Nhà F VR Lab & 3D Lab Hijacked Monitors on workbenches
      { x: 3.75, y: 1.07, z: 26.93, yaw: Math.PI },
      { x: 5.5, y: 1.07, z: 26.93, yaw: Math.PI },
      { x: 4.9, y: 1.07, z: 12.92, yaw: Math.PI },
    ],
  },

  'nt-khoi-b': {
    fixtures: [
      { x: 7.0, ceilingY: 3.76, z: 18.0, yaw: 0, phase: 0.6 },
      { x: 15.5, ceilingY: 3.76, z: 18.0, yaw: 0, phase: 1.9 },
      { x: 6.8, ceilingY: 3.76, z: 6.2, yaw: 0, crooked: true, phase: 2.9 },
      { x: 6.8, ceilingY: 3.76, z: 10.8, yaw: 0, phase: 3.8 },
      { x: 17.5, ceilingY: 3.76, z: 6.8, yaw: Math.PI * 0.5, phase: 4.9 },
    ],
    exitSigns: [
      { x: 12.3, y: 2.92, z: 21.95, yaw: Math.PI, corruptedRed: false },
      { x: 17.75, y: 3.32, z: 13.88, yaw: Math.PI, corruptedRed: true },
    ],
    altars: [
      // Khối B 5-Star Suite Folk Memorial Altar
      { x: 19.4, y: 0.0, z: 12.2, yaw: Math.PI + 0.35 },
    ],
    talismans: [
      // Khối B Vanity Mirror Talismans & Hazard Tape (placed cleanly beside X=21.92 vanity mirror so UV digits remain unobstructed)
      { x: 21.92, y: 1.52, z: 9.15, yaw: -Math.PI * 0.5, withTape: true, withChain: false },
      { x: 13.38, y: 1.5, z: 8.5, yaw: -Math.PI * 0.5, withTape: true, withChain: true },
    ],
    bodies: [
      // Sheet-draped body silhouette aligned head-to-foot on Khối B 5-Star Hotel Bed (`hb89`)
      { x: 17.75, y: 0.58, z: 1.45, yaw: 0, pose: 'supine' },
    ],
    furniture: [
      { x: 6.75, y: 0.0, z: 8.4, yaw: 1.25, withCrookedDesk: false },
      { x: 6.75, y: 0.0, z: 10.6, yaw: -0.7 },
    ],
    wallPleas: [
      // "ĐỪNG NHÌN VÀO GƯƠNG" flush on East wall right beside Khối B Suite Vanity Mirror!
      { x: 21.95, y: 1.62, z: 5.32, yaw: -Math.PI * 0.5, messageIdx: 2, withHandprints: true },
      { x: 0.04, y: 1.65, z: 12.5, yaw: Math.PI * 0.5, messageIdx: 1, withHandprints: true },
    ],
    floorStains: [
      { x: 16.4, y: 0.0, z: 17.2, yaw: 0.8, kind: 'drag_trail' },
      { x: 9.2, y: 0.0, z: 18.0, yaw: 0.1, kind: 'puddle' },
      { x: 17.6, y: 0.0, z: 5.0, yaw: 0.25, kind: 'drag_trail' },
      { x: 6.4, y: 0.0, z: 5.6, yaw: 0.7, kind: 'puddle' },
    ],
    screens: [],
  },

  'nt-ktx-d': {
    fixtures: [
      { x: 7.5, ceilingY: 3.31, z: 9.5, yaw: 0, phase: 0.3 },
      { x: 14.5, ceilingY: 3.31, z: 9.5, yaw: 0, phase: 1.7 },
      { x: 8.5, ceilingY: 7.14, z: 6.5, yaw: 0, crooked: true, phase: 2.6 },
      { x: 8.5, ceilingY: 7.14, z: 12.5, yaw: 0, phase: 4.1 },
    ],
    exitSigns: [
      { x: 8.4, y: 2.92, z: 17.95, yaw: Math.PI, corruptedRed: false },
      { x: 16.88, y: 6.9, z: 2.25, yaw: -Math.PI * 0.5, corruptedRed: true },
    ],
    altars: [
      // KTX Tầng 2 (`phong-o-ktx`) Folk Memorial Altar
      { x: 3.2, y: 3.6, z: 15.6, yaw: Math.PI - 0.3 },
    ],
    talismans: [
      // KTX Bunk Beds Talisman Clusters & Quarantine Tape (`bb70` south rail, `bb73` south rail & T1 Canteen counter)
      { x: 1.32, y: 4.95, z: 3.52, yaw: 0, withTape: true, withChain: true, doubleSided: true },
      { x: 15.95, y: 4.95, z: 11.92, yaw: 0, withTape: true, doubleSided: true },
      { x: 13.55, y: 1.45, z: 0.97, yaw: 0, withTape: true, withChain: true },
    ],
    bodies: [
      // Sheet-draped body silhouette aligned lengthwise along KTX Top Bunk (`bb72` upper mattress Y=5.05)
      { x: 15.78, y: 5.05, z: 6.2, yaw: Math.PI * 0.5, pose: 'supine' },
    ],
    furniture: [
      { x: 8.0, y: 0.0, z: 7.8, yaw: 1.15, withCrookedDesk: false },
      { x: 14.2, y: 0.0, z: 9.6, yaw: -0.85 },
      { x: 5.4, y: 3.6, z: 7.2, yaw: 0.95 },
    ],
    wallPleas: [
      { x: 0.04, y: 5.35, z: 13.55, yaw: Math.PI * 0.5, messageIdx: 0, withHandprints: true },
      { x: 10.5, y: 5.2, z: 0.04, yaw: 0, messageIdx: 2, withHandprints: true },
    ],
    floorStains: [
      { x: 8.2, y: 0.0, z: 10.4, yaw: 0.2, kind: 'drag_trail' },
      { x: 8.6, y: 0.0, z: 14.4, yaw: 0.1, kind: 'puddle' },
      { x: 11.8, y: 3.6, z: 8.6, yaw: -0.35, kind: 'drag_trail' },
      { x: 7.8, y: 3.6, z: 13.2, yaw: 0.4, kind: 'puddle' },
    ],
    screens: [],
  },
};

function createCanvasOrFallbackTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  fallbackRgba: [number, number, number, number] = [140, 24, 24, 255],
): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx, width, height);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
  }
  const data = new Uint8Array(16);
  for (let i = 0; i < 16; i += 4) {
    data[i] = fallbackRgba[0];
    data[i + 1] = fallbackRgba[1];
    data[i + 2] = fallbackRgba[2];
    data[i + 3] = fallbackRgba[3];
  }
  const fallback = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  fallback.colorSpace = THREE.SRGBColorSpace;
  fallback.needsUpdate = true;
  return fallback;
}

/**
 * Generates seamless 256x256 tile-grout + condensation puddle normal & roughness `DataTexture`s.
 */
function buildProceduralWetFloorMaps(): {
  normalTex: THREE.DataTexture;
  roughnessTex: THREE.DataTexture;
} {
  const size = 256;
  const heightField = new Float32Array(size * size);
  const puddleMask = new Float32Array(size * size);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      // Seamless periodic puddle heightfield
      const waveA = Math.sin(nx * tau * 2 + 0.7) * Math.cos(ny * tau * 2 - 0.4);
      const waveB = Math.sin((nx + ny) * tau * 3 + 1.4) * 0.55;
      const waveC = Math.cos((nx - ny * 1.5) * tau * 4 - 0.9) * 0.32;
      const puddleVal = waveA * 0.52 + waveB * 0.3 + waveC * 0.18;
      const isPuddle = Math.max(0, Math.min(1, (puddleVal - 0.12) * 2.8));
      puddleMask[y * size + x] = isPuddle;

      // Sub-tile 64x64 ceramic grout lines
      const gx = x % 64;
      const gy = y % 64;
      const seamX = gx < 2 || gx > 62 ? -0.55 : 0;
      const seamY = gy < 2 || gy > 62 ? -0.55 : 0;
      const microGrain = Math.sin(nx * tau * 16) * Math.cos(ny * tau * 16) * 0.08;

      // Water surface flattens grout grooves while adding subtle surface tension ripple
      const ripple = Math.sin(nx * tau * 9 + ny * tau * 7) * 0.025 * isPuddle;
      const dryRelief = (seamX + seamY + microGrain) * (1 - isPuddle * 0.92);
      heightField[y * size + x] = dryRelief + ripple;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dX = (heightField[y * size + xp]! - heightField[y * size + xm]!) * 1.85;
      const dY = (heightField[yp * size + x]! - heightField[ym * size + x]!) * 1.85;
      let vx = -dX;
      let vy = -dY;
      let vz = 1.0;
      const invLen = 1 / Math.hypot(vx, vy, vz);
      vx *= invLen;
      vy *= invLen;
      vz *= invLen;

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((vx * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((vy * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((vz * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Puddles drop roughness to mirror-slick (~0.32 * 0.22 = 0.07), damp tiles stay ~1.0 * 0.22 = 0.22
      const puddle = puddleMask[y * size + x]!;
      const roughByte = Math.round((1.0 - puddle * 0.68) * 255);
      roughData[idx] = roughByte;
      roughData[idx + 1] = roughByte;
      roughData[idx + 2] = roughByte;
      roughData[idx + 3] = 255;
    }
  }

  const normalTex = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.generateMipmaps = true;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.needsUpdate = true;

  const roughnessTex = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessTex.colorSpace = THREE.NoColorSpace;
  roughnessTex.wrapS = THREE.RepeatWrapping;
  roughnessTex.wrapT = THREE.RepeatWrapping;
  roughnessTex.generateMipmaps = true;
  roughnessTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessTex.magFilter = THREE.LinearFilter;
  roughnessTex.needsUpdate = true;

  return { normalTex, roughnessTex };
}

function buildSoftDustBokehTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot((x - half) / half, (y - half) / half);
      const alpha = Math.max(0, Math.cos(Math.min(1, dist) * Math.PI * 0.5)) ** 2.2;
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 250;
      data[idx + 2] = 242;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3D Horror Environment, Lighting & Set-Dressing System for
 * "HỌC KỲ THỨ 13 — ĐÊM KHÓA CỔNG DNTU".
 *
 * Guarantees 100% deterministic GPU disposal (`0` geometry & `0` texture leak across floor transitions)
 * while never disposing shared textures cached by `HorrorAssetManager`.
 */
export class DntuHorrorSetDressing {
  private rootGroup: THREE.Group | null = null;
  private dustPoints: THREE.Points | null = null;
  private dustPositions: Float32Array | null = null;
  private dustSeeds: Float32Array | null = null;
  private dustMaterial: THREE.PointsMaterial | null = null;

  private beamMesh: THREE.Mesh | null = null;
  private beamMaterial: THREE.MeshBasicMaterial | null = null;

  private flickerLight: THREE.PointLight | null = null;

  private wetNormalTex: THREE.DataTexture | null = null;
  private wetRoughnessTex: THREE.DataTexture | null = null;
  private upgradedFloorMaterials: UpgradedFloorMaterialRecord[] = [];

  private activeFixtures: ActiveFixture[] = [];
  private activeBodies: ActiveBodyShroud[] = [];
  private activeSmokePuffs: ActiveSmokePuff[] = [];
  private activeFlames: ActiveCandleFlame[] = [];
  private activeTalismans: ActiveTalismanStrip[] = [];
  private rattlingProps: RattlingProp[] = [];
  private uvPleaMaterials: THREE.MeshBasicMaterial[] = [];
  private corruptedExitMaterials: THREE.MeshStandardMaterial[] = [];
  private hijackedScreenMaterials: THREE.MeshStandardMaterial[] = [];
  private hijackedScreenTextures: THREE.Texture[] = [];

  // Memorial portrait swapping state (`memorial_vy_normal.webp` <-> `memorial_vy_cursed.webp`)
  private cursedPortraitActive = false;
  private altarPortraitMaterials: THREE.MeshStandardMaterial[] = [];
  private sharedPortraitNormalTex: THREE.Texture | null = null;
  private sharedPortraitCursedTex: THREE.Texture | null = null;
  private fallbackPortraitNormalTex: THREE.Texture | null = null;
  private fallbackPortraitCursedTex: THREE.Texture | null = null;

  // Poltergeist & electrical stutter state
  private poltergeistTimer = 0;
  private wasInHardStutter = false;
  private buzzCooldownSec = 0;
  private buildGeneration = 0;

  // Strict GPU ownership sets (shared HorrorAssetManager textures are NEVER inserted here!)
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedProceduralTextures = new Set<THREE.Texture>();

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.add(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.add(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.ownedProceduralTextures.add(tex);
    return tex;
  }

  private registerRattlingProp(target: THREE.Object3D, worldX: number, worldY: number, worldZ: number): void {
    this.rattlingProps.push({
      target,
      basePos: target.position.clone(),
      baseRot: target.rotation.clone(),
      worldPos: new THREE.Vector3(worldX, worldY, worldZ),
      shakeAmp: 0,
      phase: (worldX * 3.1 + worldZ * 1.7) % (Math.PI * 2),
    });
  }

  public getCollidersForFloor(floorId: DntuFloorId): AabbCollider[] {
    const layout = FLOOR_LAYOUTS[floorId];
    const colliders: AabbCollider[] = [];
    layout.altars.forEach((a, idx) => {
      colliders.push({
        id: `set_altar_${floorId}_${idx}`,
        minX: a.x - 0.52,
        maxX: a.x + 0.52,
        minY: a.y,
        maxY: a.y + 1.35,
        minZ: a.z - 0.34,
        maxZ: a.z + 0.34,
      });
    });
    layout.bodies.forEach((b, idx) => {
      if (b.pose === 'seated_vr') {
        colliders.push({
          id: `set_vr_chair_${floorId}_${idx}`,
          minX: b.x - 0.36,
          maxX: b.x + 0.36,
          minY: b.y,
          maxY: b.y + 1.38,
          minZ: b.z - 0.36,
          maxZ: b.z + 0.36,
        });
      }
    });
    return colliders;
  }

  public async buildForFloor(
    floorId: DntuFloorId,
    scene: THREE.Scene,
    builtFloorGroup: THREE.Group,
    assets: HorrorAssetManager,
  ): Promise<void> {
    // Cleanly release any previous floor's set-dressing resources first (0 leak!)
    this.dispose(scene);
    const gen = ++this.buildGeneration;

    const isOutdoor = floorId === 'khuon-vien-dntu';
    const layout = FLOOR_LAYOUTS[floorId];

    // 1. Procedural Wet-Floor Normal & Puddle Roughness Upgrade + Outlast-style Ceiling/Corner Claustrophobia
    const wetMaps = buildProceduralWetFloorMaps();
    this.wetNormalTex = this.trackTex(wetMaps.normalTex);
    this.wetRoughnessTex = this.trackTex(wetMaps.roughnessTex);
    this.upgradeBuiltFloorSurfaces(builtFloorGroup, isOutdoor);

    // Root container for all 3D horror set-dressing on this floor
    const root = new THREE.Group();
    root.name = `dntu_horror_set_dressing_${floorId}`;
    scene.add(root);
    this.rootGroup = root;

    // Load shared textures via HorrorAssetManager (gracefully falling back to procedural textures if absent)
    const [normalPortrait, cursedPortrait, talismanTex] = await Promise.all([
      assets.loadTexture('/dntu-horror/textures/memorial_vy_normal.webp'),
      assets.loadTexture('/dntu-horror/textures/memorial_vy_cursed.webp'),
      assets.loadTexture('/dntu-horror/textures/talisman_chusa.webp'),
    ]);

    // Abort cleanly if another floor swap or dispose occurred while awaiting textures
    if (gen !== this.buildGeneration || this.rootGroup !== root) {
      return;
    }

    this.sharedPortraitNormalTex = normalPortrait;
    this.sharedPortraitCursedTex = cursedPortrait;
    if (!normalPortrait) {
      this.fallbackPortraitNormalTex = this.trackTex(this.createProceduralMemorialPortrait(false));
    }
    if (!cursedPortrait) {
      this.fallbackPortraitCursedTex = this.trackTex(this.createProceduralMemorialPortrait(true));
    }
    const resolvedTalismanTex = talismanTex ?? this.trackTex(this.createProceduralTalismanTexture());

    // 2. Build Flickering Broken Fluorescent Ceiling Fixtures, Exit Signs & Single Reused Dynamic PointLight
    this.buildFluorescentAndExitRig(root, scene, layout);

    // 3. Build Volumetric Flashlight Beam Shaft & 160 Floating 3D Dust / Incense-Ash Motes
    this.buildVolumetricBeamAndDust(root, scene);

    // 4. Build Disturbing Room-by-Room Vietnamese Folk-Campus Horror Set-Dressing
    this.buildMemorialAltars(root, layout.altars);
    this.buildTalismansAndQuarantine(root, layout.talismans, resolvedTalismanTex);
    this.buildSheetDrapedBodies(root, layout.bodies);
    this.buildOverturnedFurniture(root, layout.furniture);
    this.buildWallPleasAndFloorStains(root, layout.wallPleas, layout.floorStains, resolvedTalismanTex);
    this.buildHijackedScreens(root, layout.screens);

    this.applyPortraitTextureState();
  }

  private upgradeBuiltFloorSurfaces(builtFloorGroup: THREE.Group, isOutdoor: boolean): void {
    const wetNorm = this.wetNormalTex;
    const wetRough = this.wetRoughnessTex;
    if (!wetNorm || !wetRough) return;

    builtFloorGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name.startsWith('mirror_') || mesh.name.includes('sky')) return;

      const mat = mesh.material;
      if (!(mat instanceof THREE.MeshStandardMaterial) || mat.transparent) return;

      const img = mat.map?.image as { currentSrc?: string; src?: string } | undefined;
      const texSrc = img?.currentSrc ?? img?.src ?? '';
      const isFloorByUrl = /floor_|asphalt|sidewalk|courtyard|court_|paver/i.test(texSrc);
      const isCeilingByUrl = /ceiling_/i.test(texSrc);

      // Inspect geometry normals & vertical span for vertex-color claustrophobia + untextured floor detection
      const geo = mesh.geometry;
      const posAttr = geo?.getAttribute('position') as THREE.BufferAttribute | undefined;
      const normAttr = geo?.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const colAttr = geo?.getAttribute('color') as THREE.BufferAttribute | undefined;

      let upCount = 0;
      let downCount = 0;
      const vCount = normAttr ? normAttr.count : 0;
      if (normAttr && vCount > 0) {
        const step = Math.max(1, Math.floor(vCount / 300));
        let sampled = 0;
        for (let i = 0; i < vCount; i += step) {
          const ny = normAttr.getY(i);
          if (ny > 0.72) upCount++;
          else if (ny < -0.72) downCount++;
          sampled++;
        }
        upCount = sampled > 0 ? upCount / sampled : 0;
        downCount = sampled > 0 ? downCount / sampled : 0;
      }

      const isFloorMesh = isFloorByUrl || (!texSrc && upCount > 0.58);
      const isCeilingMesh = isCeilingByUrl || (!texSrc && downCount > 0.58);

      if (isFloorMesh) {
        let targetNorm: THREE.Texture = wetNorm;
        let targetRough: THREE.Texture = wetRough;
        const uvAttr = geo?.getAttribute('uv') as THREE.BufferAttribute | undefined;
        if (mat.map && posAttr && uvAttr && posAttr.count > 0 && uvAttr.count > 0) {
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          let minU = Infinity;
          let maxU = -Infinity;
          let minV = Infinity;
          let maxV = -Infinity;
          for (let i = 0; i < posAttr.count; i++) {
            const vx = posAttr.getX(i);
            const vz = posAttr.getZ(i);
            if (vx < minX) minX = vx;
            if (vx > maxX) maxX = vx;
            if (vz < minZ) minZ = vz;
            if (vz > maxZ) maxZ = vz;
          }
          for (let i = 0; i < uvAttr.count; i++) {
            const u = uvAttr.getX(i);
            const v = uvAttr.getY(i);
            if (u < minU) minU = u;
            if (u > maxU) maxU = u;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
          const spanX = Math.max(0.1, maxX - minX);
          const spanZ = Math.max(0.1, maxZ - minZ);
          const spanU = Math.max(0.01, maxU - minU);
          const spanV = Math.max(0.01, maxV - minV);
          if (Math.max(spanX, spanZ) > 5.0 && Math.max(spanU, spanV) <= 1.5) {
            const repX = Math.max(1, Math.round(spanX / 2.6));
            const repY = Math.max(1, Math.round(spanZ / 2.6));
            const clonedNorm = this.trackTex(wetNorm.clone());
            clonedNorm.repeat.set(repX, repY);
            clonedNorm.needsUpdate = true;
            const clonedRough = this.trackTex(wetRough.clone());
            clonedRough.repeat.set(repX, repY);
            clonedRough.needsUpdate = true;
            targetNorm = clonedNorm;
            targetRough = clonedRough;
          }
        }
        this.upgradedFloorMaterials.push({
          material: mat,
          prevNormalMap: mat.normalMap,
          prevRoughnessMap: mat.roughnessMap,
          prevNormalScaleX: mat.normalScale.x,
          prevNormalScaleY: mat.normalScale.y,
          prevRoughness: mat.roughness,
          prevMetalness: mat.metalness,
        });
        mat.normalMap = targetNorm;
        mat.normalScale.set(0.45, 0.45);
        mat.roughnessMap = targetRough;
        mat.roughness = 0.22;
        mat.metalness = 0.12;
        mat.needsUpdate = true;
      } else if (isCeilingMesh && !isOutdoor) {
        mat.color.multiplyScalar(0.46);
        mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 0.1);
        mat.roughness = 0.92;
        mat.needsUpdate = true;
      }

      // Darken upper walls, ceiling soffits & tight corners on indoor geometry for Outlast 2 claustrophobia
      if (!isOutdoor && posAttr && normAttr && colAttr && colAttr.itemSize >= 3) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vz = posAttr.getZ(i);
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vz < minZ) minZ = vz;
          if (vz > maxZ) maxZ = vz;
        }
        const spanX = Math.max(1, maxX - minX);
        const spanZ = Math.max(1, maxZ - minZ);

        let mutated = false;
        for (let i = 0; i < posAttr.count; i++) {
          const vy = posAttr.getY(i);
          const ny = normAttr.getY(i);
          // Handle both ground story (0..3.9m) and 2nd story (3.6..8.6m)
          const storyBaseY = vy >= 3.55 ? 3.8 : 0.0;
          const localY = Math.max(0, vy - storyBaseY);
          const upperRatio = Math.max(0, Math.min(1, (localY - 2.05) / 1.75));
          const ceilingFactor = ny < -0.5 ? 0.52 : 1.0 - upperRatio * 0.42;

          const vx = posAttr.getX(i);
          const vz = posAttr.getZ(i);
          const edgeX = Math.min(vx - minX, maxX - vx) / spanX;
          const edgeZ = Math.min(vz - minZ, maxZ - vz) / spanZ;
          const cornerPinch = edgeX < 0.06 && edgeZ < 0.06 ? 0.78 : 1.0;

          const shade = ceilingFactor * cornerPinch;
          if (shade < 0.995) {
            colAttr.setXYZ(i, colAttr.getX(i) * shade, colAttr.getY(i) * shade, colAttr.getZ(i) * shade);
            mutated = true;
          }
        }
        if (mutated) {
          colAttr.needsUpdate = true;
        }
      }
    });
  }

  private buildFluorescentAndExitRig(
    root: THREE.Group,
    scene: THREE.Scene,
    layout: FloorDressingLayout,
  ): void {
    const housingGeo = this.trackGeo(new THREE.BoxGeometry(1.26, 0.055, 0.22));
    const endCapGeo = this.trackGeo(new THREE.BoxGeometry(0.035, 0.085, 0.24));
    const tubeGeo = this.trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 1.18, 8));
    tubeGeo.rotateZ(Math.PI * 0.5);
    const wireGeo = this.trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.38, 6));

    const housingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.62 }),
    );
    const deadTubeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.15 }),
    );
    const wireMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 }));

    for (const spec of layout.fixtures) {
      const mount = new THREE.Group();
      mount.position.set(spec.x, spec.ceilingY, spec.z);
      mount.rotation.y = spec.yaw ?? 0;

      const tubeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe2f1ff,
          emissive: new THREE.Color(0xcffafe),
          emissiveIntensity: 1.85,
          roughness: 0.22,
        }),
      );

      const assembly = new THREE.Group();
      const hood = new THREE.Mesh(housingGeo, housingMat);
      const capL = new THREE.Mesh(endCapGeo, housingMat);
      capL.position.set(-0.62, -0.015, 0);
      const capR = new THREE.Mesh(endCapGeo, housingMat);
      capR.position.set(0.62, -0.015, 0);

      const liveTube = new THREE.Mesh(tubeGeo, tubeMat);
      liveTube.position.set(0, -0.042, 0.052);
      const burntTube = new THREE.Mesh(tubeGeo, deadTubeMat);
      burntTube.position.set(0, -0.042, -0.052);

      assembly.add(hood, capL, capR, liveTube, burntTube);

      let swingPivot: THREE.Group | null = null;
      if (spec.crooked) {
        // Detached right mount hanging crooked at 18° from a dangling electrical wire
        const danglingWire = new THREE.Mesh(wireGeo, wireMat);
        danglingWire.position.set(0.46, -0.19, 0);
        mount.add(danglingWire);

        swingPivot = new THREE.Group();
        swingPivot.position.set(-0.48, -0.04, 0);
        assembly.position.set(0.48, -0.16, 0);
        assembly.rotation.z = -THREE.MathUtils.degToRad(18);
        swingPivot.add(assembly);
        mount.add(swingPivot);
      } else {
        assembly.position.y = -0.03;
        mount.add(assembly);
      }

      root.add(mount);
      this.activeFixtures.push({
        group: mount,
        swingPivot,
        tubeMat,
        x: spec.x,
        y: spec.ceilingY - (spec.crooked ? 0.35 : 0.14),
        z: spec.z,
        crooked: Boolean(spec.crooked),
        phase: spec.phase ?? 0,
      });
    }

    // Dedicated single dynamic flickering PointLight reused across the active floor (zero shader bloat!)
    const first = this.activeFixtures[0];
    const pointLight = new THREE.PointLight(0xdcfce7, 1.8, 13.5, 1.35);
    pointLight.castShadow = false;
    if (first) {
      pointLight.position.set(first.x, first.y - 0.15, first.z);
    } else {
      pointLight.position.set(0, 3.2, 0);
    }
    scene.add(pointLight);
    this.flickerLight = pointLight;

    // Glowing Vietnamese "LỐI THOÁT HIỂM" Exit Signs (Emerald & Corrupted Crimson)
    if (layout.exitSigns.length > 0) {
      const signBoxGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.21, 0.045));
      const signFaceGeo = this.trackGeo(new THREE.PlaneGeometry(0.52, 0.175));
      const frameMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 }),
      );
      const emeraldTex = this.trackTex(this.createExitSignTexture(false));
      const crimsonTex = this.trackTex(this.createExitSignTexture(true));

      const emeraldMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: emeraldTex,
          emissiveMap: emeraldTex,
          emissive: new THREE.Color(0x10b981),
          emissiveIntensity: 1.45,
          roughness: 0.25,
        }),
      );

      for (const s of layout.exitSigns) {
        const signGroup = new THREE.Group();
        signGroup.position.set(s.x, s.y, s.z);
        signGroup.rotation.y = s.yaw;

        const box = new THREE.Mesh(signBoxGeo, frameMat);
        let faceMat = emeraldMat;
        if (s.corruptedRed) {
          faceMat = this.trackMat(
            new THREE.MeshStandardMaterial({
              map: crimsonTex,
              emissiveMap: crimsonTex,
              emissive: new THREE.Color(0xef4444),
              emissiveIntensity: 1.65,
              roughness: 0.25,
            }),
          );
          this.corruptedExitMaterials.push(faceMat);
        }

        const frontFace = new THREE.Mesh(signFaceGeo, faceMat);
        frontFace.position.z = 0.025;
        const backFace = new THREE.Mesh(signFaceGeo, faceMat);
        backFace.position.z = -0.025;
        backFace.rotation.y = Math.PI;

        signGroup.add(box, frontFace, backFace);
        root.add(signGroup);
      }
    }
  }

  private buildVolumetricBeamAndDust(root: THREE.Group, scene: THREE.Scene): void {
    // Open-ended truncated volumetric cone projecting along -Z with additive vertex-color feathering
    const outerLen = 6.2;
    const coneGeo = this.trackGeo(new THREE.CylinderGeometry(0.042, 1.58, outerLen, 24, 12, true));
    coneGeo.translate(0, -outerLen * 0.5 - 0.16, 0);
    coneGeo.rotateX(Math.PI * 0.5);

    const posAttr = coneGeo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const z = posAttr.getZ(i); // ranges from -0.16 down to -6.36
      const t = Math.max(0, Math.min(1, (-z - 0.16) / outerLen));
      const nearFade = Math.min(1, t / 0.12);
      const farFade = Math.pow(1 - t, 1.85);
      const intensity = nearFade * farFade;
      colors[i * 3] = intensity;
      colors[i * 3 + 1] = intensity;
      colors[i * 3 + 2] = intensity;
    }
    coneGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const beamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xc7e2ff),
        vertexColors: true,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    const beam = new THREE.Mesh(coneGeo, beamMat);
    beam.name = 'dntu_volumetric_flashlight_shaft';
    beam.frustumCulled = false;
    beam.renderOrder = 6;
    root.add(beam);
    this.beamMesh = beam;
    this.beamMaterial = beamMat;

    // 160 Floating 3D Dust / Incense-Ash Motes drifting around the player
    const positions = new Float32Array(DUST_MOTE_COUNT * 3);
    const seeds = new Float32Array(DUST_MOTE_COUNT * 4);
    for (let i = 0; i < DUST_MOTE_COUNT; i++) {
      // Deterministic golden-ratio sequence so motes distribute evenly without clumping
      const h1 = ((i * 0.6180339887) % 1) * 2 - 1;
      const h2 = ((i * 0.3819660113 + 0.17) % 1) * 2 - 1;
      const h3 = ((i * 0.7548776662 + 0.43) % 1) * 2 - 1;
      positions[i * 3] = h1 * DUST_BOX_HALF_XZ;
      positions[i * 3 + 1] = 1.4 + h2 * DUST_BOX_HALF_Y;
      positions[i * 3 + 2] = h3 * DUST_BOX_HALF_XZ;

      seeds[i * 4] = (i * 1.37) % (Math.PI * 2);
      seeds[i * 4 + 1] = 0.08 + ((i * 0.29) % 0.16); // horizontal curl speed
      seeds[i * 4 + 2] = -0.045 + ((i * 0.19) % 0.11); // lazy vertical ash thermal drift
      seeds[i * 4 + 3] = 0.14 + ((i * 0.23) % 0.18); // amplitude
    }

    const dustGeo = this.trackGeo(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const dustTex = this.trackTex(buildSoftDustBokehTexture());
    const dustMat = this.trackMat(
      new THREE.PointsMaterial({
        map: dustTex,
        color: 0xdbeafe,
        size: 0.055,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );

    const points = new THREE.Points(dustGeo, dustMat);
    points.name = 'dntu_floating_dust_ash_motes';
    points.frustumCulled = false;
    scene.add(points);

    this.dustPoints = points;
    this.dustPositions = positions;
    this.dustSeeds = seeds;
    this.dustMaterial = dustMat;
  }

  private buildMemorialAltars(root: THREE.Group, altars: readonly AltarPlacementSpec[]): void {
    if (altars.length === 0) return;

    const topGeo = this.trackGeo(new THREE.BoxGeometry(0.96, 0.055, 0.52));
    const scrollEarGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.09, 0.54));
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.065, 0.82, 0.065));
    const shelfGeo = this.trackGeo(new THREE.BoxGeometry(0.86, 0.035, 0.44));
    const clothGeo = this.trackGeo(new THREE.BoxGeometry(0.52, 0.06, 0.54));
    const frameGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.36, 0.03));
    const photoGeo = this.trackGeo(new THREE.PlaneGeometry(0.23, 0.31));
    const ribbonGeo = this.trackGeo(new THREE.BoxGeometry(0.29, 0.025, 0.034));
    const burnerGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.068, 0.11, 14));
    const ashGeo = this.trackGeo(new THREE.CylinderGeometry(0.076, 0.076, 0.02, 12));
    const stickGeo = this.trackGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.24, 5));
    const emberGeo = this.trackGeo(new THREE.SphereGeometry(0.0085, 6, 6));
    const candleGeo = this.trackGeo(new THREE.CylinderGeometry(0.024, 0.026, 0.18, 10));
    const saucerGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.04, 0.018, 10));
    const flameGeo = this.trackGeo(new THREE.ConeGeometry(0.014, 0.045, 7));
    const jossGeo = this.trackGeo(new THREE.PlaneGeometry(0.14, 0.075));
    const vaseGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.058, 0.19, 10));
    const flowerHeadGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.038, 0));
    const smokeGeo = this.trackGeo(new THREE.PlaneGeometry(0.14, 0.18));

    const darkWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2b1810, roughness: 0.72, metalness: 0.08 }),
    );
    const altarClothMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b1018, roughness: 0.85 }));
    const frameMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x171311, roughness: 0.4, metalness: 0.28 }),
    );
    const ribbonMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.9 }));
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb5893a, roughness: 0.34, metalness: 0.76 }),
    );
    const ashMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.95 }));
    const stickMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.8 }));
    const emberMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b1f }));
    const candleWaxMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: new THREE.Color(0x7f1d1d),
        emissiveIntensity: 0.35,
        roughness: 0.52,
      }),
    );
    const jossTex = this.trackTex(this.createJossPaperTexture());
    const jossMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: jossTex,
        roughness: 0.78,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const vaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.12 }),
    );
    const chrysMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: new THREE.Color(0x334155),
        emissiveIntensity: 0.22,
        roughness: 0.65,
      }),
    );
    const lotusMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbcfe8,
        emissive: new THREE.Color(0x4c1d95),
        emissiveIntensity: 0.18,
        roughness: 0.6,
      }),
    );
    const smokeTex = this.trackTex(buildSoftDustBokehTexture());

    for (let aIdx = 0; aIdx < altars.length; aIdx++) {
      const spec = altars[aIdx]!;
      const altar = new THREE.Group();
      altar.name = `folk_memorial_altar_k17_${aIdx}`;
      altar.position.set(spec.x, spec.y, spec.z);
      altar.rotation.y = spec.yaw;

      // Dark-wood carved altar table
      const top = new THREE.Mesh(topGeo, darkWoodMat);
      top.position.y = 0.84;
      const earL = new THREE.Mesh(scrollEarGeo, darkWoodMat);
      earL.position.set(-0.48, 0.865, 0);
      const earR = new THREE.Mesh(scrollEarGeo, darkWoodMat);
      earR.position.set(0.48, 0.865, 0);
      const cloth = new THREE.Mesh(clothGeo, altarClothMat);
      cloth.position.set(0, 0.842, 0);
      const shelf = new THREE.Mesh(shelfGeo, darkWoodMat);
      shelf.position.y = 0.34;
      altar.add(top, earL, earR, cloth, shelf);

      const legOffsets: ReadonlyArray<[number, number]> = [
        [-0.42, -0.2],
        [0.42, -0.2],
        [-0.42, 0.2],
        [0.42, 0.2],
      ];
      for (const [lx, lz] of legOffsets) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(lx, 0.41, lz);
        altar.add(leg);
      }

      // Framed Memorial Portrait (`memorial_vy_normal.webp` / `memorial_vy_cursed.webp`)
      const frameGroup = new THREE.Group();
      frameGroup.position.set(0, 1.05, -0.13);
      frameGroup.rotation.x = -0.11;
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);

      const portraitMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: new THREE.Color(0x2a1a1f),
          emissiveIntensity: 0.42,
          roughness: 0.36,
        }),
      );
      this.altarPortraitMaterials.push(portraitMat);

      const photoMesh = new THREE.Mesh(photoGeo, portraitMat);
      photoMesh.position.z = 0.017;

      const mourningRibbon = new THREE.Mesh(ribbonGeo, ribbonMat);
      mourningRibbon.position.set(0, 0.11, 0.004);
      mourningRibbon.rotation.z = -0.32;

      frameGroup.add(frameMesh, photoMesh, mourningRibbon);
      altar.add(frameGroup);
      this.registerRattlingProp(frameGroup, spec.x, spec.y + 1.05, spec.z);

      // Brass Incense Burner (`Bát Nhang`) + 3 Glowing Red Incense Tips + Rising Smoke
      const burner = new THREE.Mesh(burnerGeo, brassMat);
      burner.position.set(0, 0.92, 0.06);
      const ash = new THREE.Mesh(ashGeo, ashMat);
      ash.position.set(0, 0.97, 0.06);
      altar.add(burner, ash);

      const stickTilts: ReadonlyArray<[number, number, number]> = [
        [-0.022, 0.06, -0.08],
        [0.0, 0.04, 0.0],
        [0.022, -0.06, 0.08],
      ];
      for (const [sx, tiltX, tiltZ] of stickTilts) {
        const stickPivot = new THREE.Group();
        stickPivot.position.set(sx, 0.98, 0.06);
        stickPivot.rotation.set(tiltX, 0, tiltZ);
        const stick = new THREE.Mesh(stickGeo, stickMat);
        stick.position.y = 0.12;
        const ember = new THREE.Mesh(emberGeo, emberMat);
        ember.position.y = 0.242;
        stickPivot.add(stick, ember);
        altar.add(stickPivot);
      }

      for (let s = 0; s < 4; s++) {
        const smokeMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            map: smokeTex,
            color: 0xcbd5e1,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        const puff = new THREE.Mesh(smokeGeo, smokeMat);
        puff.position.set(0, 1.24 + s * 0.12, 0.06);
        altar.add(puff);
        this.activeSmokePuffs.push({
          mesh: puff,
          mat: smokeMat,
          baseY: 1.22,
          phase: aIdx * 1.7 + s * 1.57,
        });
      }

      // 2 Flickering Red Wax Candles
      for (const side of [-1, 1] as const) {
        const cx = side * 0.31;
        const saucer = new THREE.Mesh(saucerGeo, brassMat);
        saucer.position.set(cx, 0.876, 0.08);
        const candle = new THREE.Mesh(candleGeo, candleWaxMat);
        candle.position.set(cx, 0.975, 0.08);

        const flameMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.94,
          }),
        );
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(cx, 1.09, 0.08);
        altar.add(saucer, candle, flame);
        this.activeFlames.push({
          mesh: flame,
          mat: flameMat,
          baseY: 1.09,
          phase: aIdx * 2.3 + (side > 0 ? 1.4 : 0.2),
        });
      }

      // White Chrysanthemum & Lotus Flower Offerings in Porcelain Vases
      for (const side of [-1, 1] as const) {
        const vx = side * 0.38;
        const vase = new THREE.Mesh(vaseGeo, vaseMat);
        vase.position.set(vx, 0.96, -0.1);
        altar.add(vase);

        for (let f = 0; f < 4; f++) {
          const bloom = new THREE.Mesh(flowerHeadGeo, f % 2 === 0 ? chrysMat : lotusMat);
          const ang = (f / 4) * Math.PI * 2;
          bloom.position.set(vx + Math.cos(ang) * 0.036, 1.09 + (f % 2) * 0.03, -0.1 + Math.sin(ang) * 0.036);
          altar.add(bloom);
        }
      }

      // Scattered Yellow Votive Joss Paper (`Vàng Mã`) on altar & spilled onto wet floor
      const jossPlacements: ReadonlyArray<[number, number, number, number]> = [
        [-0.17, 0.873, 0.14, 0.35],
        [0.18, 0.873, 0.15, -0.48],
        [0.05, 0.874, 0.19, 0.12],
        [-0.26, 0.009, 0.38, 0.82],
        [0.14, 0.009, 0.44, -0.64],
        [0.32, 0.009, 0.34, 1.28],
      ];
      for (const [jx, jy, jz, jRot] of jossPlacements) {
        const note = new THREE.Mesh(jossGeo, jossMat);
        note.rotation.x = -Math.PI * 0.5;
        note.rotation.z = jRot;
        note.position.set(jx, jy, jz);
        altar.add(note);
      }

      root.add(altar);
    }
  }

  private buildTalismansAndQuarantine(
    root: THREE.Group,
    clusters: readonly TalismanClusterSpec[],
    talismanTex: THREE.Texture,
  ): void {
    if (clusters.length === 0) return;

    // Top-pivoted talisman strip geometry so strips flutter naturally from their top paste seal
    const stripGeo = this.trackGeo(new THREE.PlaneGeometry(0.135, 0.38, 1, 3));
    stripGeo.translate(0, -0.19, 0);

    const tapeGeo = this.trackGeo(new THREE.PlaneGeometry(1.42, 0.085));
    const chainBarGeo = this.trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 1.32, 7));
    chainBarGeo.rotateZ(Math.PI * 0.5);

    const talismanMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: talismanTex,
        emissiveMap: talismanTex,
        emissive: new THREE.Color(0x7f1d1d),
        emissiveIntensity: 0.38,
        roughness: 0.68,
        side: THREE.DoubleSide,
        transparent: true,
        alphaTest: 0.08,
      }),
    );

    const tapeTex = this.trackTex(this.createQuarantineTapeTexture());
    const tapeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tapeTex,
        emissiveMap: tapeTex,
        emissive: new THREE.Color(0x450a0a),
        emissiveIntensity: 0.25,
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    const chainMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.84, roughness: 0.44 }),
    );

    const stripOffsets: ReadonlyArray<[number, number, number]> = [
      [-0.28, 0.22, -0.14],
      [-0.08, 0.28, 0.08],
      [0.11, 0.18, -0.09],
      [0.31, 0.25, 0.16],
    ];

    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
      const spec = clusters[cIdx]!;
      const group = new THREE.Group();
      group.position.set(spec.x, spec.y, spec.z);
      group.rotation.y = spec.yaw;

      if (spec.withTape) {
        const tapeA = new THREE.Mesh(tapeGeo, tapeMat);
        tapeA.rotation.z = 0.28;
        tapeA.position.z = 0.012;
        const tapeB = new THREE.Mesh(tapeGeo, tapeMat);
        tapeB.rotation.z = -0.24;
        tapeB.position.set(0, -0.06, 0.016);
        group.add(tapeA, tapeB);
      }

      if (spec.withChain) {
        const chainA = new THREE.Mesh(chainBarGeo, chainMat);
        chainA.rotation.z = 0.12;
        chainA.position.set(0, -0.14, 0.028);
        const chainB = new THREE.Mesh(chainBarGeo, chainMat);
        chainB.rotation.z = -0.15;
        chainB.position.set(0, 0.08, 0.034);
        group.add(chainA, chainB);
      }

      for (let s = 0; s < stripOffsets.length; s++) {
        const [ox, oy, tiltZ] = stripOffsets[s]!;
        const pivot = new THREE.Group();
        pivot.position.set(ox, oy, 0.025 + s * 0.003);
        pivot.rotation.set(0.05, 0, tiltZ);

        const strip = new THREE.Mesh(stripGeo, talismanMat);
        pivot.add(strip);
        if (spec.doubleSided) {
          const backStrip = new THREE.Mesh(stripGeo, talismanMat);
          backStrip.position.z = -0.03;
          pivot.add(backStrip);
        }
        group.add(pivot);

        this.activeTalismans.push({
          pivot,
          baseRotX: 0.05,
          baseRotZ: tiltZ,
          phase: cIdx * 1.9 + s * 1.3,
          worldPos: new THREE.Vector3(spec.x, spec.y, spec.z),
        });
      }

      root.add(group);
      this.registerRattlingProp(group, spec.x, spec.y, spec.z);
    }
  }

  private buildSheetDrapedBodies(root: THREE.Group, bodies: readonly BodyShroudSpec[]): void {
    if (bodies.length === 0) return;

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.125, 12, 10));
    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.175, 0.52, 6, 12));
    const pelvisGeo = this.trackGeo(new THREE.SphereGeometry(0.165, 10, 10));
    const legDrapeGeo = this.trackGeo(new THREE.CapsuleGeometry(0.135, 0.56, 5, 10));
    const footPeakGeo = this.trackGeo(new THREE.ConeGeometry(0.085, 0.21, 7));
    const sheetSkirtGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.08, 1.66));
    const chairSeatGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.08, 0.54));
    const chairBackGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.68, 0.08));
    const chairPedestalGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.24, 0.46, 10));
    const vrVisorGeo = this.trackGeo(new THREE.BoxGeometry(0.19, 0.1, 0.14));

    const shroudTex = this.trackTex(this.createBloodStainedShroudTexture());
    const shroudMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: shroudTex,
        color: 0xd6d3cd,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );
    const twineMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }));
    const vrChairMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.45 }),
    );
    const vrGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x111827,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 1.2,
        roughness: 0.3,
      }),
    );
    const cordGeo = this.trackGeo(new THREE.TorusGeometry(0.16, 0.012, 6, 16));

    for (let i = 0; i < bodies.length; i++) {
      const spec = bodies[i]!;
      const holder = new THREE.Group();
      holder.name = `sheet_draped_silhouette_${i}`;
      holder.position.set(spec.x, spec.y, spec.z);
      holder.rotation.y = spec.yaw;

      const twitchPivot = new THREE.Group();

      if (spec.pose === 'seated_vr') {
        // Heavy swivel VR test chair + slumped sheet-bound figure wearing glowing VR visor
        const pedestal = new THREE.Mesh(chairPedestalGeo, vrChairMat);
        pedestal.position.y = 0.23;
        const seat = new THREE.Mesh(chairSeatGeo, vrChairMat);
        seat.position.y = 0.48;
        const back = new THREE.Mesh(chairBackGeo, vrChairMat);
        back.position.set(0, 0.84, -0.24);
        back.rotation.x = -0.1;
        holder.add(pedestal, seat, back);

        twitchPivot.position.set(0, 0.52, 0);
        const torso = new THREE.Mesh(torsoGeo, shroudMat);
        torso.position.set(0, 0.3, -0.04);
        torso.rotation.x = 0.24;

        const head = new THREE.Mesh(headGeo, shroudMat);
        head.position.set(0.03, 0.68, 0.08);
        const visor = new THREE.Mesh(vrVisorGeo, vrGlowMat);
        visor.position.set(0.03, 0.67, 0.16);
        visor.rotation.z = -0.16;

        const legs = new THREE.Mesh(legDrapeGeo, shroudMat);
        legs.position.set(0, -0.12, 0.24);
        legs.rotation.x = 0.42;

        const cord = new THREE.Mesh(cordGeo, twineMat);
        cord.position.set(0, 0.3, -0.03);
        cord.rotation.x = Math.PI * 0.5;

        twitchPivot.add(torso, head, visor, legs, cord);
      } else {
        // Supine shrouded corpse silhouette (Gym bench, Khối B Hotel bed, KTX Top Bunk, Backstage)
        const baseSkirt = new THREE.Mesh(sheetSkirtGeo, shroudMat);
        baseSkirt.position.y = 0.04;
        holder.add(baseSkirt);

        twitchPivot.position.y = 0.06;
        const head = new THREE.Mesh(headGeo, shroudMat);
        head.position.set(0, 0.12, -0.64);
        head.scale.set(0.95, 0.86, 1.08);

        const neckCord = new THREE.Mesh(cordGeo, twineMat);
        neckCord.scale.setScalar(0.68);
        neckCord.position.set(0, 0.09, -0.49);

        const torso = new THREE.Mesh(torsoGeo, shroudMat);
        torso.rotation.x = Math.PI * 0.5;
        torso.scale.set(1.12, 1.0, 0.78);
        torso.position.set(0, 0.13, -0.14);

        const pelvis = new THREE.Mesh(pelvisGeo, shroudMat);
        pelvis.scale.set(1.08, 0.74, 1.0);
        pelvis.position.set(0, 0.11, 0.22);

        const legs = new THREE.Mesh(legDrapeGeo, shroudMat);
        legs.rotation.x = Math.PI * 0.5;
        legs.scale.set(0.96, 1.0, 0.72);
        legs.position.set(0, 0.09, 0.5);

        const footL = new THREE.Mesh(footPeakGeo, shroudMat);
        footL.position.set(-0.08, 0.13, 0.75);
        footL.rotation.z = 0.16;
        const footR = new THREE.Mesh(footPeakGeo, shroudMat);
        footR.position.set(0.08, 0.13, 0.76);
        footR.rotation.z = -0.2;

        twitchPivot.add(head, neckCord, torso, pelvis, legs, footL, footR);
      }

      holder.add(twitchPivot);
      root.add(holder);
      this.activeBodies.push({
        twitchPivot,
        seed: i * 2.41 + 0.7,
      });
      this.registerRattlingProp(twitchPivot, spec.x, spec.y, spec.z);
    }
  }

  private buildOverturnedFurniture(root: THREE.Group, items: readonly OverturnedFurnitureSpec[]): void {
    if (items.length === 0) return;

    const seatGeo = this.trackGeo(new THREE.BoxGeometry(0.44, 0.04, 0.44));
    const backGeo = this.trackGeo(new THREE.BoxGeometry(0.44, 0.42, 0.035));
    const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 6));
    const deskTopGeo = this.trackGeo(new THREE.BoxGeometry(1.06, 0.045, 0.58));
    const deskFrameGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.72, 0.52));

    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4a2e1b, roughness: 0.76 }));
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.5, metalness: 0.65 }),
    );

    for (const spec of items) {
      const cluster = new THREE.Group();
      cluster.position.set(spec.x, spec.y, spec.z);
      cluster.rotation.y = spec.yaw;

      const chair = new THREE.Group();
      const seat = new THREE.Mesh(seatGeo, woodMat);
      seat.position.y = 0.44;
      const back = new THREE.Mesh(backGeo, woodMat);
      back.position.set(0, 0.66, -0.2);
      chair.add(seat, back);

      const legCoords: ReadonlyArray<[number, number]> = [
        [-0.19, -0.19],
        [0.19, -0.19],
        [-0.19, 0.19],
        [0.19, 0.19],
      ];
      for (const [lx, lz] of legCoords) {
        const leg = new THREE.Mesh(legGeo, steelMat);
        leg.position.set(lx, 0.22, lz);
        chair.add(leg);
      }

      // Knocked onto its side on the wet floor
      chair.position.set(0, 0.23, 0);
      chair.rotation.set(0.24, 0.15, 1.46);
      cluster.add(chair);

      if (spec.withCrookedDesk) {
        const desk = new THREE.Group();
        const dTop = new THREE.Mesh(deskTopGeo, woodMat);
        dTop.position.y = 0.73;
        const frameL = new THREE.Mesh(deskFrameGeo, steelMat);
        frameL.position.set(-0.48, 0.36, 0);
        const frameR = new THREE.Mesh(deskFrameGeo, steelMat);
        frameR.position.set(0.48, 0.36, 0);
        desk.add(dTop, frameL, frameR);
        desk.position.set(0.45, 0, -0.32);
        desk.rotation.set(0.06, -0.38, -0.08);
        cluster.add(desk);
      }

      root.add(cluster);
      this.registerRattlingProp(chair, spec.x, spec.y + 0.23, spec.z);
    }
  }

  private buildWallPleasAndFloorStains(
    root: THREE.Group,
    wallPleas: readonly WallPleaSpec[],
    floorStains: readonly FloorStainSpec[],
    talismanTex: THREE.Texture,
  ): void {
    // High-res UV-reactive Vietnamese chalk/blood wall pleas + dried crimson handprints
    if (wallPleas.length > 0) {
      const pleaGeo = this.trackGeo(new THREE.PlaneGeometry(1.75, 0.56));
      const handGeo = this.trackGeo(new THREE.PlaneGeometry(0.42, 0.48));
      const miniSealGeo = this.trackGeo(new THREE.PlaneGeometry(0.11, 0.28));

      const pleaTextures = [
        this.trackTex(this.createUvWallPleaTexture(UV_WALL_PLEA_MESSAGES[0])),
        this.trackTex(this.createUvWallPleaTexture(UV_WALL_PLEA_MESSAGES[1])),
        this.trackTex(this.createUvWallPleaTexture(UV_WALL_PLEA_MESSAGES[2])),
      ] as const;

      const bloodTraceMats = pleaTextures.map((tex) =>
        this.trackMat(
          new THREE.MeshBasicMaterial({
            map: tex,
            color: 0x7f1d1d,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        ),
      );

      const uvGlowMats = pleaTextures.map((tex) => {
        const m = this.trackMat(
          new THREE.MeshBasicMaterial({
            map: tex,
            color: 0xe879f9,
            transparent: true,
            opacity: 0.04,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        this.uvPleaMaterials.push(m);
        return m;
      });

      const handTex = this.trackTex(this.createCrimsonHandprintTexture());
      const handMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: handTex,
          transparent: true,
          opacity: 0.86,
          roughness: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const sealMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: talismanTex,
          roughness: 0.72,
          side: THREE.DoubleSide,
          transparent: true,
          alphaTest: 0.08,
        }),
      );

      for (const spec of wallPleas) {
        const node = new THREE.Group();
        node.position.set(spec.x, spec.y, spec.z);
        node.rotation.y = spec.yaw;

        const baseTrace = new THREE.Mesh(pleaGeo, bloodTraceMats[spec.messageIdx]!);
        const uvLayer = new THREE.Mesh(pleaGeo, uvGlowMats[spec.messageIdx]!);
        uvLayer.position.z = 0.004;
        node.add(baseTrace, uvLayer);

        // Corner Chu Sa seal strip pinned beside the plea
        const seal = new THREE.Mesh(miniSealGeo, sealMat);
        seal.position.set(0.84, 0.14, 0.008);
        seal.rotation.z = -0.18;
        node.add(seal);

        if (spec.withHandprints) {
          const handL = new THREE.Mesh(handGeo, handMat);
          handL.position.set(-0.72, -0.26, 0.006);
          handL.rotation.z = 0.22;
          const handR = new THREE.Mesh(handGeo, handMat);
          handR.position.set(0.62, -0.32, 0.006);
          handR.rotation.z = -0.31;
          node.add(handL, handR);
        }

        root.add(node);
      }
    }

    // Floor Drag Trails, Standing Dark Puddles & Crimson Handprint Clusters
    if (floorStains.length > 0) {
      const dragGeo = this.trackGeo(new THREE.PlaneGeometry(0.76, 2.35));
      const puddleGeo = this.trackGeo(new THREE.CircleGeometry(0.95, 20));
      const floorHandGeo = this.trackGeo(new THREE.PlaneGeometry(0.46, 0.52));

      const dragTex = this.trackTex(this.createDragTrailTexture());
      const dragMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: dragTex,
          transparent: true,
          opacity: 0.84,
          roughness: 0.26,
          metalness: 0.08,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );

      const puddleMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x0b1322,
          normalMap: this.wetNormalTex,
          normalScale: new THREE.Vector2(0.25, 0.25),
          roughness: 0.07,
          metalness: 0.42,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
      );

      const handTex = this.trackTex(this.createCrimsonHandprintTexture());
      const floorHandMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: handTex,
          transparent: true,
          opacity: 0.88,
          roughness: 0.28,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );

      for (const s of floorStains) {
        const mesh =
          s.kind === 'drag_trail'
            ? new THREE.Mesh(dragGeo, dragMat)
            : s.kind === 'handprints'
              ? new THREE.Mesh(floorHandGeo, floorHandMat)
              : new THREE.Mesh(puddleGeo, puddleMat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.rotation.z = s.yaw;
        mesh.position.set(s.x, s.y + (s.kind === 'puddle' ? 0.006 : 0.009), s.z);
        if (s.kind === 'puddle') {
          mesh.scale.set(1.25, 0.82, 1);
        }
        root.add(mesh);
      }
    }
  }

  private buildHijackedScreens(root: THREE.Group, screens: readonly HijackedScreenSpec[]): void {
    if (screens.length === 0) return;

    const stdBezelGeo = this.trackGeo(new THREE.BoxGeometry(0.62, 0.39, 0.045));
    const stdScreenGeo = this.trackGeo(new THREE.PlaneGeometry(0.56, 0.33));
    const stdStandGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.14));

    const lgBezelGeo = this.trackGeo(new THREE.BoxGeometry(1.76, 1.02, 0.07));
    const lgScreenGeo = this.trackGeo(new THREE.PlaneGeometry(1.66, 0.92));

    const bezelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.58 }),
    );

    const screenTex = this.trackTex(this.createHijackedScreenTexture());
    screenTex.wrapS = THREE.RepeatWrapping;
    screenTex.wrapT = THREE.RepeatWrapping;
    this.hijackedScreenTextures.push(screenTex);

    const screenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: screenTex,
        emissiveMap: screenTex,
        emissive: new THREE.Color(0xff2a3a),
        emissiveIntensity: 1.55,
        roughness: 0.18,
      }),
    );
    this.hijackedScreenMaterials.push(screenMat);

    for (const s of screens) {
      const group = new THREE.Group();
      group.position.set(s.x, s.y, s.z);
      group.rotation.y = s.yaw;

      if (s.largeStudio) {
        const bezel = new THREE.Mesh(lgBezelGeo, bezelMat);
        const display = new THREE.Mesh(lgScreenGeo, screenMat);
        display.position.z = 0.038;
        group.add(bezel, display);
      } else {
        const bezel = new THREE.Mesh(stdBezelGeo, bezelMat);
        const display = new THREE.Mesh(stdScreenGeo, screenMat);
        display.position.z = 0.025;
        const stand = new THREE.Mesh(stdStandGeo, bezelMat);
        stand.position.set(0, -0.24, -0.02);
        group.add(bezel, display, stand);
      }

      root.add(group);
    }
  }

  public update(
    dtSec: number,
    timeSec: number,
    camera: THREE.PerspectiveCamera,
    flashlightOn: boolean,
    uvMode: boolean,
    tension: number,
    reducedFlashing: boolean,
  ): DntuSetDressingUpdateResult {
    const clampedDt = Math.min(0.1, Math.max(0.0001, dtSec));
    const clampedTension = Math.max(0, Math.min(1, tension));

    if (this.poltergeistTimer > 0) {
      this.poltergeistTimer = Math.max(0, this.poltergeistTimer - clampedDt);
    }
    if (this.buzzCooldownSec > 0) {
      this.buzzCooldownSec = Math.max(0, this.buzzCooldownSec - clampedDt);
    }

    // 1. Realistic Electrical Fluorescent Stutter Math (`slowPulse + fastStutter + brief drop-outs`)
    const inEmergencyRed = this.poltergeistTimer > 0;
    let flickerFactor = 1.0;
    let isHardStutter = false;

    if (reducedFlashing) {
      const gentle = 0.78 + 0.14 * Math.sin(timeSec * 1.85) + 0.05 * Math.cos(timeSec * 3.1);
      flickerFactor = inEmergencyRed ? 0.65 + 0.25 * Math.sin(timeSec * 6.0) : gentle;
      isHardStutter = inEmergencyRed && this.poltergeistTimer > 1.72;
    } else {
      const slowPulse = 0.82 + 0.12 * Math.sin(timeSec * 2.35) + 0.06 * Math.sin(timeSec * 5.9);
      const fastStutter = Math.sin(timeSec * 43.7) * Math.sin(timeSec * 71.3) * Math.cos(timeSec * 19.1);
      const dropCarrier = Math.sin(timeSec * 1.43 + 0.6) * Math.cos(timeSec * 3.17 - 0.3);
      const dropThreshold = -0.68 + clampedTension * 0.24 + (inEmergencyRed ? 0.45 : 0);

      if (dropCarrier < dropThreshold) {
        // Brief capacitor arc drop-out & restrike chatter
        const arcChatter = fastStutter > 0.28 ? 1.12 : 0.08;
        flickerFactor = arcChatter;
        isHardStutter = arcChatter < 0.2;
      } else {
        flickerFactor = Math.max(0.15, slowPulse + fastStutter * (0.14 + clampedTension * 0.16));
        if (fastStutter < -0.78) {
          flickerFactor *= 0.32;
          isHardStutter = true;
        }
      }
    }

    let electricalBuzzTrigger = false;
    if (isHardStutter && !this.wasInHardStutter && this.buzzCooldownSec <= 0) {
      electricalBuzzTrigger = true;
      this.buzzCooldownSec = 0.34;
    }
    this.wasInHardStutter = isHardStutter;

    // Drive ceiling fixtures, crooked 18° wire swing & find nearest fixture for the 1 dynamic PointLight
    let nearestFixture: ActiveFixture | null = null;
    let nearestDistSq = Infinity;
    const camPos = camera.position;

    for (const fix of this.activeFixtures) {
      const dx = fix.x - camPos.x;
      const dy = fix.y - camPos.y;
      const dz = fix.z - camPos.z;
      const dSq = dx * dx + dy * dy * 1.8 + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestFixture = fix;
      }

      const localWave = reducedFlashing
        ? flickerFactor
        : Math.max(0.06, flickerFactor * (0.9 + 0.15 * Math.sin(timeSec * 17.0 + fix.phase)));

      if (inEmergencyRed) {
        fix.tubeMat.color.setHex(0xfecaca);
        fix.tubeMat.emissive.setHex(0xdc2626);
        fix.tubeMat.emissiveIntensity = localWave * 2.85;
      } else {
        fix.tubeMat.color.setHex(0xe2f1ff);
        fix.tubeMat.emissive.setHex(fix.crooked ? 0xfde68a : 0xcffafe);
        fix.tubeMat.emissiveIntensity = localWave * (fix.crooked ? 1.75 : 2.05);
      }

      if (fix.swingPivot) {
        const poltBoost = inEmergencyRed ? 3.2 : 1.0 + clampedTension * 0.55;
        fix.swingPivot.rotation.x = Math.sin(timeSec * 1.48 + fix.phase) * 0.055 * poltBoost;
        fix.swingPivot.rotation.z = Math.cos(timeSec * 1.92 + fix.phase) * 0.038 * poltBoost;
      }
    }

    const ceilingFlickerLightIntensity =
      this.activeFixtures.length > 0 ? flickerFactor * (inEmergencyRed ? 3.1 : 2.25) : 0;

    if (this.flickerLight) {
      if (nearestFixture) {
        const followRate = Math.min(1, clampedDt * 9);
        this.flickerLight.position.x += (nearestFixture.x - this.flickerLight.position.x) * followRate;
        this.flickerLight.position.y += (nearestFixture.y - 0.18 - this.flickerLight.position.y) * followRate;
        this.flickerLight.position.z += (nearestFixture.z - this.flickerLight.position.z) * followRate;
      }
      this.flickerLight.color.setHex(inEmergencyRed ? 0xef4444 : 0xdbeafe);
      this.flickerLight.intensity = ceilingFlickerLightIntensity;
    }

    // Corrupted crimson exit signs pulse during poltergeist bursts or high tension
    for (const mat of this.corruptedExitMaterials) {
      mat.emissiveIntensity = inEmergencyRed
        ? 2.4 * flickerFactor
        : 1.35 + 0.45 * Math.sin(timeSec * 4.2) * (0.4 + clampedTension);
    }

    // 2. Volumetric Flashlight Beam Shaft & 160 Floating Dust / Incense-Ash Motes
    if (this.beamMesh && this.beamMaterial) {
      this.beamMesh.visible = flashlightOn;
      if (flashlightOn) {
        TMP_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion);
        TMP_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion);
        TMP_UP.set(0, 1, 0).applyQuaternion(camera.quaternion);

        this.beamMesh.position
          .copy(camPos)
          .addScaledVector(TMP_RIGHT, 0.14)
          .addScaledVector(TMP_UP, -0.11)
          .addScaledVector(TMP_FWD, 0.08);
        this.beamMesh.quaternion.copy(camera.quaternion);

        this.beamMaterial.color.setHex(uvMode ? 0xa855f7 : 0xc7e2ff);
        const pulse = 1 + 0.04 * Math.sin(timeSec * 3.1);
        this.beamMaterial.opacity = (uvMode ? 0.165 : 0.115) * pulse;
      }
    }

    if (this.dustPoints && this.dustPositions && this.dustSeeds && this.dustMaterial) {
      const pos = this.dustPositions;
      const seeds = this.dustSeeds;
      const spanXZ = DUST_BOX_HALF_XZ * 2;
      const spanY = DUST_BOX_HALF_Y * 2;

      for (let i = 0; i < DUST_MOTE_COUNT; i++) {
        const phase = seeds[i * 4]!;
        const speedXZ = seeds[i * 4 + 1]!;
        const driftY = seeds[i * 4 + 2]!;
        const amp = seeds[i * 4 + 3]!;

        let px = pos[i * 3]! + Math.sin(timeSec * 0.65 + phase) * speedXZ * amp * clampedDt * 8;
        let py = pos[i * 3 + 1]! + driftY * clampedDt;
        let pz = pos[i * 3 + 2]! + Math.cos(timeSec * 0.58 + phase * 1.3) * speedXZ * amp * clampedDt * 8;

        // Wrap particles toroidally around camera position
        const dx = px - camPos.x;
        if (dx > DUST_BOX_HALF_XZ) px -= spanXZ;
        else if (dx < -DUST_BOX_HALF_XZ) px += spanXZ;

        const dy = py - camPos.y;
        if (dy > DUST_BOX_HALF_Y) py -= spanY;
        else if (dy < -DUST_BOX_HALF_Y) py += spanY;

        const dz = pz - camPos.z;
        if (dz > DUST_BOX_HALF_XZ) pz -= spanXZ;
        else if (dz < -DUST_BOX_HALF_XZ) pz += spanXZ;

        pos[i * 3] = px;
        pos[i * 3 + 1] = py;
        pos[i * 3 + 2] = pz;
      }
      const attr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
      this.dustMaterial.color.setHex(flashlightOn && uvMode ? 0xd8b4fe : 0xdce7f5);
      this.dustMaterial.opacity = flashlightOn ? (uvMode ? 0.58 : 0.46) : 0.24;
    }

    // 3. Memorial Altar Smoke Wisps, Flickering Red Candles & Fluttering Bùa Chu Sa Strips
    for (const puff of this.activeSmokePuffs) {
      const cycle = (((timeSec * 0.34 + puff.phase) % 1) + 1) % 1;
      puff.mesh.position.y = puff.baseY + cycle * 0.62;
      puff.mesh.position.x = Math.sin(timeSec * 1.8 + puff.phase) * 0.045 * cycle;
      puff.mesh.position.z = 0.06 + Math.cos(timeSec * 1.4 + puff.phase) * 0.03 * cycle;
      const scale = 0.65 + cycle * 1.15;
      puff.mesh.scale.set(scale, scale, 1);
      puff.mat.opacity = Math.sin(cycle * Math.PI) * 0.24;
    }

    for (const flame of this.activeFlames) {
      const flick = 0.88 + 0.18 * Math.sin(timeSec * 13.7 + flame.phase) * Math.cos(timeSec * 8.3);
      flame.mesh.scale.set(1, flick, 1);
      flame.mesh.position.y = flame.baseY + (flick - 1) * 0.014;
      flame.mat.color.setHex(inEmergencyRed ? 0xff4d4d : 0xfde047);
    }

    for (const strip of this.activeTalismans) {
      const draft = Math.sin(timeSec * 2.9 + strip.phase) * 0.065 * (1 + clampedTension * 0.8);
      const sideFlutter = Math.cos(timeSec * 2.1 + strip.phase) * 0.03;
      strip.pivot.rotation.x = strip.baseRotX + Math.abs(draft) + (inEmergencyRed ? 0.18 : 0);
      strip.pivot.rotation.z = strip.baseRotZ + sideFlutter;
    }

    // 4. Sheet-Draped Body Silhouettes Subtly Twitch when `tension > 0.35`!
    for (const body of this.activeBodies) {
      if (clampedTension > 0.35 || inEmergencyRed) {
        const drive = inEmergencyRed ? 1.0 : (clampedTension - 0.35) / 0.65;
        const carrier = Math.sin(timeSec * 19.7 + body.seed) * Math.cos(timeSec * 31.3 + body.seed * 1.7);
        const spasm = Math.pow(Math.max(0, carrier), 5) * drive;
        const breath = Math.sin(timeSec * 3.4 + body.seed) * 0.012 * drive;
        body.twitchPivot.rotation.z = spasm * 0.085;
        body.twitchPivot.rotation.x = breath + spasm * 0.045;
      } else {
        body.twitchPivot.rotation.z *= 0.85;
        body.twitchPivot.rotation.x *= 0.85;
      }
    }

    // 5. UV-Reactive Wall Pleas & Hijacked CRT Monitor Scanline Glitch
    const targetUvOpacity = flashlightOn && uvMode ? 0.96 : 0.03;
    const uvLerp = Math.min(1, clampedDt * 9);
    for (const mat of this.uvPleaMaterials) {
      mat.opacity += (targetUvOpacity - mat.opacity) * uvLerp;
    }

    const crtGlitch =
      !reducedFlashing && (Math.sin(timeSec * 29.0) * Math.cos(timeSec * 47.0) > 0.82 || inEmergencyRed);
    for (const tex of this.hijackedScreenTextures) {
      tex.offset.y = crtGlitch ? ((timeSec * 3.7) % 1) * 0.06 : 0;
    }
    for (const mat of this.hijackedScreenMaterials) {
      mat.emissiveIntensity = crtGlitch ? 2.35 : 1.45 + 0.2 * Math.sin(timeSec * 6.5);
    }

    // 6. Poltergeist prop rattle decay
    for (const prop of this.rattlingProps) {
      if (prop.shakeAmp > 0.0005) {
        prop.shakeAmp = Math.max(0, prop.shakeAmp - clampedDt * 0.75);
        const s = prop.shakeAmp;
        prop.target.position.set(
          prop.basePos.x + Math.sin(timeSec * 52 + prop.phase) * 0.045 * s,
          prop.basePos.y + Math.abs(Math.cos(timeSec * 41 + prop.phase)) * 0.025 * s,
          prop.basePos.z + Math.cos(timeSec * 47 + prop.phase) * 0.045 * s,
        );
        prop.target.rotation.set(
          prop.baseRot.x + Math.sin(timeSec * 37 + prop.phase) * 0.09 * s,
          prop.baseRot.y + Math.cos(timeSec * 29 + prop.phase) * 0.07 * s,
          prop.baseRot.z + Math.sin(timeSec * 44 + prop.phase) * 0.11 * s,
        );
      } else if (prop.shakeAmp > 0) {
        prop.shakeAmp = 0;
        prop.target.position.copy(prop.basePos);
        prop.target.rotation.copy(prop.baseRot);
      }
    }

    return {
      ceilingFlickerLightIntensity,
      electricalBuzzTrigger,
    };
  }

  /**
   * Shakes/rattles nearby horror props and pops fluorescent tubes into a 1.8s emergency red flicker!
   */
  public triggerPoltergeistBurst(x: number, y: number, z: number): void {
    this.poltergeistTimer = 1.8;
    this.wasInHardStutter = false;
    this.buzzCooldownSec = 0;

    const maxRadius = 11.0;
    for (const prop of this.rattlingProps) {
      const dist = Math.hypot(prop.worldPos.x - x, prop.worldPos.y - y, prop.worldPos.z - z);
      if (dist <= maxRadius) {
        const falloff = Math.max(0.28, 1 - dist / maxRadius);
        prop.shakeAmp = Math.max(prop.shakeAmp, 1.35 * falloff);
      }
    }
  }

  /**
   * Swaps memorial altar portraits between `/dntu-horror/textures/memorial_vy_normal.webp`
   * and `/dntu-horror/textures/memorial_vy_cursed.webp`.
   */
  public setCursedPortraitActive(active: boolean): void {
    this.cursedPortraitActive = active;
    this.applyPortraitTextureState();
  }

  public isCursedPortraitActive(): boolean {
    return this.cursedPortraitActive;
  }

  private applyPortraitTextureState(): void {
    const tex = this.cursedPortraitActive
      ? (this.sharedPortraitCursedTex ?? this.fallbackPortraitCursedTex)
      : (this.sharedPortraitNormalTex ?? this.fallbackPortraitNormalTex);

    for (const mat of this.altarPortraitMaterials) {
      mat.map = tex;
      mat.emissiveMap = tex;
      if (this.cursedPortraitActive) {
        mat.emissive.setHex(0x991b1b);
        mat.emissiveIntensity = 0.95;
      } else {
        mat.emissive.setHex(0x2a1a1f);
        mat.emissiveIntensity = 0.42;
      }
      mat.needsUpdate = true;
    }
  }

  /**
   * Disposes 100% of every `BufferGeometry`, `Material`, Light, and procedurally created
   * `CanvasTexture`/`DataTexture` allocated by `DntuHorrorSetDressing` (while NEVER disposing
   * shared textures cached by `HorrorAssetManager`).
   */
  public dispose(scene: THREE.Scene): void {
    this.buildGeneration += 1;

    // Detach our procedural wet normal/roughness maps from `builtFloorGroup` materials before disposal
    for (const rec of this.upgradedFloorMaterials) {
      rec.material.normalMap = rec.prevNormalMap;
      rec.material.roughnessMap = rec.prevRoughnessMap;
      rec.material.normalScale.set(rec.prevNormalScaleX, rec.prevNormalScaleY);
      rec.material.roughness = rec.prevRoughness;
      rec.material.metalness = rec.prevMetalness;
      rec.material.needsUpdate = true;
    }
    this.upgradedFloorMaterials = [];

    if (this.rootGroup) {
      scene.remove(this.rootGroup);
      this.rootGroup.clear();
      this.rootGroup = null;
    }

    if (this.dustPoints) {
      scene.remove(this.dustPoints);
      this.dustPoints = null;
    }
    this.dustPositions = null;
    this.dustSeeds = null;
    this.dustMaterial = null;

    if (this.flickerLight) {
      scene.remove(this.flickerLight);
      this.flickerLight.dispose();
      this.flickerLight = null;
    }

    this.beamMesh = null;
    this.beamMaterial = null;

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.clear();

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.clear();

    for (const tex of this.ownedProceduralTextures) {
      tex.dispose();
    }
    this.ownedProceduralTextures.clear();

    this.wetNormalTex = null;
    this.wetRoughnessTex = null;
    this.sharedPortraitNormalTex = null;
    this.sharedPortraitCursedTex = null;
    this.fallbackPortraitNormalTex = null;
    this.fallbackPortraitCursedTex = null;

    this.activeFixtures = [];
    this.activeBodies = [];
    this.activeSmokePuffs = [];
    this.activeFlames = [];
    this.activeTalismans = [];
    this.rattlingProps = [];
    this.uvPleaMaterials = [];
    this.corruptedExitMaterials = [];
    this.hijackedScreenMaterials = [];
    this.hijackedScreenTextures = [];
    this.altarPortraitMaterials = [];
    this.poltergeistTimer = 0;
    this.wasInHardStutter = false;
    this.buzzCooldownSec = 0;
  }

  // ===========================================================================
  // Procedural High-Res Horror Texture Generators (Owned & Disposed Cleanly)
  // ===========================================================================

  private createExitSignTexture(corruptedRed: boolean): THREE.Texture {
    return createCanvasOrFallbackTexture(
      512,
      192,
      (ctx, w, h) => {
        ctx.fillStyle = corruptedRed ? '#450a0a' : '#064e3b';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = corruptedRed ? '#fca5a5' : '#a7f3d0';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        ctx.fillStyle = corruptedRed ? '#ef4444' : '#10b981';
        ctx.fillRect(22, 22, w - 44, h - 44);

        // Running exit figure + arrow block
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(38, 42, 64, 108);
        ctx.fillStyle = corruptedRed ? '#7f1d1d' : '#065f46';
        ctx.beginPath();
        ctx.arc(70, 66, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(61, 80, 18, 38);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LỐI THOÁT HIỂM', 300, 95);

        ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
        ctx.fillText(corruptedRed ? 'EXIT · CỬA ĐÃ NIÊM PHONG' : 'EXIT → HÀNH LANG', 300, 138);

        if (corruptedRed) {
          ctx.fillStyle = 'rgba(15, 3, 6, 0.42)';
          ctx.fillRect(140, 20, 48, 150);
          ctx.fillRect(365, 35, 75, 135);
        }
      },
      corruptedRed ? [220, 38, 38, 255] : [16, 185, 129, 255],
    );
  }

  private createJossPaperTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      256,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#eab308';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, w - 16, h - 16);

        // Traditional crimson-gold foil center square on Vietnamese vàng mã
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(w * 0.34, h * 0.24, w * 0.32, h * 0.52);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.strokeRect(w * 0.37, h * 0.29, w * 0.26, h * 0.42);
      },
      [234, 179, 8, 255],
    );
  }

  private createProceduralTalismanTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      192,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#d99b26';
        ctx.fillRect(0, 0, w, h);

        // Aged weathered paper border
        ctx.strokeStyle = '#7c2d12';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        // Vermilion Chu Sa seal brushwork
        ctx.strokeStyle = '#991b1b';
        ctx.fillStyle = '#991b1b';
        ctx.lineWidth = 9;
        ctx.strokeRect(36, 30, w - 72, 66);

        ctx.beginPath();
        ctx.moveTo(w * 0.5, 105);
        ctx.lineTo(w * 0.5, h - 48);
        ctx.moveTo(42, 165);
        ctx.lineTo(w - 42, 195);
        ctx.moveTo(w - 42, 240);
        ctx.lineTo(44, 285);
        ctx.moveTo(46, 330);
        ctx.quadraticCurveTo(w * 0.5, 390, w - 44, 345);
        ctx.stroke();

        ctx.font = 'bold 28px serif';
        ctx.textAlign = 'center';
        ctx.fillText('敕令 · K17', w * 0.5, 74);
        ctx.fillText('鎮', w * 0.5, 445);
      },
      [217, 155, 38, 255],
    );
  }

  private createQuarantineTapeTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      512,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#dc2626';
        for (let x = -64; x < w + 64; x += 72) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 36, 0);
          ctx.lineTo(x + 12, h);
          ctx.lineTo(x - 24, h);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 15, w, 34);
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('NIÊM PHONG HIỆN TRƯỜNG · CẤM VÀO', w * 0.5, 40);
      },
      [220, 38, 38, 255],
    );
  }

  private createBloodStainedShroudTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#cfc9be';
        ctx.fillRect(0, 0, w, h);

        // Coarse damp cloth weave + dried rust-blood seepage blotches
        ctx.fillStyle = 'rgba(84, 72, 62, 0.24)';
        for (let y = 0; y < h; y += 8) {
          ctx.fillRect(0, y, w, 2);
        }
        const stains: ReadonlyArray<[number, number, number]> = [
          [92, 74, 38],
          [148, 122, 46],
          [116, 188, 32],
        ];
        for (const [sx, sy, sr] of stains) {
          const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
          grad.addColorStop(0, 'rgba(92, 14, 18, 0.78)');
          grad.addColorStop(0.6, 'rgba(110, 26, 24, 0.36)');
          grad.addColorStop(1, 'rgba(110, 26, 24, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      [205, 198, 188, 255],
    );
  }

  private createUvWallPleaTexture(message: string): THREE.Texture {
    return createCanvasOrFallbackTexture(
      1024,
      320,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);

        // Frantic scratchy tally marks ("||||" Semester 13 countdown)
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.78)';
        ctx.lineWidth = 5;
        for (let i = 0; i < 12; i++) {
          const tx = 58 + i * 18;
          ctx.beginPath();
          ctx.moveTo(tx, 34);
          ctx.lineTo(tx - 4, 88);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(46, 76);
        ctx.lineTo(272, 44);
        ctx.stroke();

        // Main desperate Vietnamese plea
        ctx.save();
        ctx.translate(w * 0.5, h * 0.56);
        ctx.rotate(-0.035);
        ctx.font = '900 58px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#d946ef';
        ctx.shadowBlur = 18;
        ctx.fillText(message, 0, 0);

        // Dripping chalk/blood streaks beneath letters
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
        for (let d = -360; d <= 360; d += 78) {
          const dropLen = 28 + Math.abs((d * 17) % 64);
          ctx.fillRect(d, 10, 5, dropLen);
        }
        ctx.restore();

        ctx.font = 'bold 26px monospace';
        ctx.fillStyle = 'rgba(233, 213, 255, 0.9)';
        ctx.textAlign = 'right';
        ctx.fillText('K17-013 · 13/11/2019', w - 48, h - 32);
      },
      [232, 121, 249, 255],
    );
  }

  private createCrimsonHandprintTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(88, 11, 16, 0.9)';

        // Palm + 5 frantic smeared finger drag streaks
        ctx.beginPath();
        ctx.ellipse(128, 138, 42, 48, -0.08, 0, Math.PI * 2);
        ctx.fill();

        const fingers: ReadonlyArray<[number, number, number, number]> = [
          [72, 118, -0.45, 52],
          [96, 78, -0.18, 68],
          [126, 66, -0.02, 76],
          [154, 76, 0.14, 68],
          [176, 98, 0.34, 54],
        ];
        for (const [fx, fy, rot, len] of fingers) {
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, 10, len * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          // Dragged fingertip smear downward
          ctx.fillRect(-5, 0, 9, len + 58);
          ctx.restore();
        }
      },
      [96, 12, 18, 230],
    );
  }

  private createDragTrailTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(64, 10, 14, 0)');
        grad.addColorStop(0.2, 'rgba(72, 11, 15, 0.78)');
        grad.addColorStop(0.8, 'rgba(52, 9, 13, 0.68)');
        grad.addColorStop(1, 'rgba(38, 8, 12, 0)');

        ctx.fillStyle = grad;
        ctx.fillRect(46, 16, 56, h - 32);
        ctx.fillRect(134, 36, 48, h - 68);
        ctx.fillRect(98, 64, 24, h - 110);
      },
      [68, 10, 14, 200],
    );
  }

  private createHijackedScreenTexture(): THREE.Texture {
    return createCanvasOrFallbackTexture(
      512,
      320,
      (ctx, w, h) => {
        ctx.fillStyle = '#090408';
        ctx.fillRect(0, 0, w, h);

        // Staring crimson eye silhouette in the center of the hijacked CRT
        const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 8, w * 0.5, h * 0.42, 135);
        glow.addColorStop(0, 'rgba(239, 68, 68, 0.92)');
        glow.addColorStop(0.45, 'rgba(153, 27, 27, 0.48)');
        glow.addColorStop(1, 'rgba(15, 4, 8, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(136, h * 0.42);
        ctx.quadraticCurveTo(w * 0.5, h * 0.16, w - 136, h * 0.42);
        ctx.quadraticCurveTo(w * 0.5, h * 0.68, 136, h * 0.42);
        ctx.stroke();

        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.42, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#050204';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.42, 11, 26, 0, 0, Math.PI * 2);
        ctx.fill();

        // Chilling Vietnamese terminal warning
        ctx.fillStyle = '#fecaca';
        ctx.font = 'bold 25px "Segoe UI", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('K17-013 ĐANG Ở SAU LƯNG BẠN', w * 0.5, h - 64);

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 17px monospace';
        ctx.fillText('ERR_SEMESTER_13 :: LÊ NGỌC VY [ACTIVE]', w * 0.5, h - 30);

        // CRT horizontal scanlines
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        for (let y = 0; y < h; y += 4) {
          ctx.fillRect(0, y, w, 2);
        }
      },
      [185, 28, 28, 255],
    );
  }

  private createProceduralMemorialPortrait(cursed: boolean): THREE.Texture {
    return createCanvasOrFallbackTexture(
      256,
      320,
      (ctx, w, h) => {
        ctx.fillStyle = cursed ? '#1c080c' : '#2b2623';
        ctx.fillRect(0, 0, w, h);

        // Vignette student ID photo background
        ctx.strokeStyle = '#d6c7b2';
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        // Shoulders (white student áo dài / blouse)
        ctx.fillStyle = cursed ? '#7f1d1d' : '#d6d3d1';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.88, 78, 56, 0, Math.PI, 0);
        ctx.fill();

        // Hair & pale oval face
        ctx.fillStyle = '#0f0d0c';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.44, 58, 74, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = cursed ? '#a8999c' : '#dfd3c3';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.46, 42, 54, 0, 0, Math.PI * 2);
        ctx.fill();

        if (cursed) {
          // Bleeding hollow crimson eyes + cracked glass slash
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(w * 0.41, h * 0.44, 8, 0, Math.PI * 2);
          ctx.arc(w * 0.59, h * 0.44, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(153, 27, 27, 0.88)';
          ctx.fillRect(w * 0.39, h * 0.46, 7, 56);
          ctx.fillRect(w * 0.57, h * 0.46, 7, 64);
        } else {
          ctx.fillStyle = '#1c1917';
          ctx.fillRect(w * 0.38, h * 0.43, 14, 5);
          ctx.fillRect(w * 0.54, h * 0.43, 14, 5);
        }

        ctx.fillStyle = cursed ? '#fca5a5' : '#e7e5e4';
        ctx.font = 'bold 18px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LÊ NGỌC VY · K17-013', w * 0.5, h - 22);
      },
      cursed ? [153, 27, 27, 255] : [180, 172, 162, 255],
    );
  }
}
