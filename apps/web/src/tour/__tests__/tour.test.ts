import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld, computeDesiredLoadedFloors, detectLocation, sampleRampY } from '../CollisionWorld';
import {
  appendDevCacheBust,
  applyDoorPivotRotation,
  buildFloorGroup,
  buildMirrorGeometry,
  computeBakedShadeSrgb,
  computeDoorTargetAngle,
  resolveUvCorners,
  stepDoorAngle,
} from '../FloorBuilder';
import { getTourBackLabel, resolveZoneExternalRoute, VIETPRODEV_TOUR_ROUTE } from '../tour-bridge';
import {
  parseTourManifest,
  resolveInitialTourTarget,
  type StairRampSpec,
  type TourAnimatedDoorSpec,
  type TourManifest,
} from '../tour-types';

function makeSampleManifest(): TourManifest {
  return parseTourManifest({
    version: 1,
    buildingName: 'Tòa nhà VietProDev',
    defaultFloorId: 'tang1',
    defaultRoomId: 'phong-le-tan',
    floors: [
      {
        id: 'tang1',
        folderName: 'tang1',
        displayName: 'Tầng 1',
        elevationY: 0,
        ceilingHeight: 3.2,
        spawn: { x: 2.5, y: 0, z: 14.0, yaw: 0, pitch: 0 },
        colliders: [
          // Exterior perimeter walls
          { id: 'west', minX: -0.2, maxX: 0, minZ: 0, maxZ: 14.8 },
          { id: 'east', minX: 5.0, maxX: 5.2, minZ: 0, maxZ: 14.8 },
          { id: 'south', minX: 0, maxX: 5.0, minZ: -0.2, maxZ: 0 },
          { id: 'north', minX: 0, maxX: 5.0, minZ: 14.8, maxZ: 15.0 },
        ],
        rooms: [
          {
            id: 'phong-le-tan',
            folderName: 'tang1',
            displayName: 'Phòng lễ tân SIED',
            bounds: { minX: 0, maxX: 5, minZ: 7.1, maxZ: 14.8, floorY: 0, ceilingY: 3.2 },
            status: 'done',
            mainPhoto: 'vietdevpro/tang1/cửa nhìn vào.jpg',
            spawn: { x: 2.5, y: 0, z: 14.0, yaw: 0, pitch: 0 },
            meshes: [],
            cutouts: [],
            colliders: [
              // Coffee table in center
              { id: 'coffee-table', minX: 2.0, maxX: 3.0, minY: 0, maxY: 0.55, minZ: 10.5, maxZ: 11.5 },
            ],
          },
          {
            id: 'bep-sau',
            folderName: 'tang1',
            displayName: 'Khu bếp sau',
            bounds: { minX: 0, maxX: 5, minZ: 0, maxZ: 4.3, floorY: 0, ceilingY: 3.2 },
            status: 'done',
            mainPhoto: 'vietdevpro/tang1/satcauthangnhinxuongcuoiphong.jpg',
            spawn: { x: 2.5, y: 0, z: 4.0, yaw: 0, pitch: 0 },
            meshes: [],
            cutouts: [],
            colliders: [],
          },
        ],
        stairs: [
          {
            id: 'cauthang-1-2',
            folderName: 'cauthang',
            displayName: 'Cầu thang Tầng 1 → Tầng 2',
            minX: 1.25,
            maxX: 5.0,
            minZ: 4.3,
            maxZ: 7.1,
            yStart: 0,
            yEnd: 3.4,
            axis: 'x',
            direction: 1,
            sourceFloorId: 'tang1',
            targetFloorId: 'tang2',
            ramps: [
              {
                id: 'f1-flight1',
                minX: 1.25,
                maxX: 4.0,
                minZ: 5.9,
                maxZ: 7.1,
                yStart: 0,
                yEnd: 1.7,
                axis: 'x',
                direction: 1,
                sourceFloorId: 'tang1',
                targetFloorId: 'tang2',
              },
              {
                id: 'f1-mid',
                minX: 4.0,
                maxX: 5.0,
                minZ: 4.3,
                maxZ: 7.1,
                yStart: 1.7,
                yEnd: 1.7,
                axis: 'x',
                direction: 1,
                sourceFloorId: 'tang1',
                targetFloorId: 'tang2',
              },
              {
                id: 'f1-flight2',
                minX: 1.25,
                maxX: 4.0,
                minZ: 4.3,
                maxZ: 5.5,
                yStart: 1.7,
                yEnd: 3.4,
                axis: 'x',
                direction: -1,
                sourceFloorId: 'tang1',
                targetFloorId: 'tang2',
              },
            ],
          },
        ],
      },
      {
        id: 'tang2',
        folderName: 'tang2',
        displayName: 'Tầng 2',
        elevationY: 3.4,
        ceilingHeight: 3.2,
        spawn: { x: 0.8, y: 3.4, z: 5.0, yaw: Math.PI, pitch: 0 },
        colliders: [{ id: 'f2-partition', minX: 0, maxX: 5.0, minY: 3.4, maxY: 6.6, minZ: 9.0, maxZ: 9.2 }],
        rooms: [
          {
            id: 'phong-hoc-2',
            folderName: 'tang2',
            displayName: 'Phòng học Tầng 2',
            bounds: { minX: 0, maxX: 5, minZ: 9.1, maxZ: 15.6, floorY: 3.4, ceilingY: 6.6 },
            status: 'done',
            mainPhoto: 'vietdevpro/tang2/phonghoctang2canhnvs.jpg',
            spawn: { x: 2.5, y: 3.4, z: 10.2, yaw: Math.PI, pitch: 0 },
            meshes: [],
            cutouts: [],
            colliders: [],
          },
        ],
        stairs: [
          // Stacked directly above tang1 stairs at identical XZ footprint!
          {
            id: 'cauthang-2-3',
            folderName: 'cauthang',
            displayName: 'Cầu thang Tầng 2 → Tầng 3',
            minX: 1.25,
            maxX: 5.0,
            minZ: 4.3,
            maxZ: 7.1,
            yStart: 3.4,
            yEnd: 6.8,
            axis: 'x',
            direction: 1,
            sourceFloorId: 'tang2',
            targetFloorId: 'tang3',
            ramps: [
              {
                id: 'f2-flight1',
                minX: 1.25,
                maxX: 4.0,
                minZ: 5.9,
                maxZ: 7.1,
                yStart: 3.4,
                yEnd: 5.1,
                axis: 'x',
                direction: 1,
                sourceFloorId: 'tang2',
                targetFloorId: 'tang3',
              },
            ],
          },
        ],
      },
    ],
  });
}

describe('parseTourManifest', () => {
  it('parses valid manifest with defaults', () => {
    const manifest = makeSampleManifest();
    expect(manifest.version).toBe(1);
    expect(manifest.eyeHeight).toBe(1.6);
    expect(manifest.playerRadius).toBe(0.25);
    expect(manifest.floors).toHaveLength(2);
    expect(manifest.floors[0]?.rooms[0]?.status).toBe('done');
  });

  it('throws descriptive errors on invalid manifest shapes', () => {
    expect(() => parseTourManifest(null)).toThrow();
    expect(() => parseTourManifest({ floors: [] })).toThrow();
    expect(() =>
      parseTourManifest({
        floors: [{ id: 'tang1', folderName: 'tang1', displayName: 'T1', elevationY: 0 }],
      }),
    ).toThrow();
  });
});

describe('CollisionWorld & ramps', () => {
  it('slides smoothly along walls when moving diagonally', () => {
    const manifest = makeSampleManifest();
    const world = new CollisionWorld({ radius: 0.25, eyeHeight: 1.6 });
    world.setActiveFloors([manifest.floors[0]!]);

    // Near east wall (x = 5.0), push diagonally (+X into wall, -Z along wall)
    const next = world.resolveMove({ x: 4.65, y: 0, z: 12.0 }, 0.5, -0.8);
    expect(next.x).toBeLessThanOrEqual(5.0 - 0.25 + 1e-3);
    expect(next.z).toBeCloseTo(11.2, 2);
    expect(next.y).toBe(0);
  });

  it('blocks waist-high furniture on same floor while ignoring upper-floor colliders', () => {
    const manifest = makeSampleManifest();
    const world = new CollisionWorld({ radius: 0.25, eyeHeight: 1.6 });
    // Mount both floors simultaneously (as during stair transit)
    world.setActiveFloors(manifest.floors);

    // Coffee table on Floor 1 at Z=10.5..11.5 blocks Floor 1 walking
    const blocked = world.resolveMove({ x: 2.5, y: 0, z: 12.0 }, 0, -1.0);
    expect(blocked.z).toBeGreaterThanOrEqual(11.5 + 0.25 - 1e-2);

    // Floor 2 partition at Z=9.0..9.2 (Y=3.4..6.6) does NOT block Floor 1 walking at Y=0
    const passUnder = world.resolveMove({ x: 1.0, y: 0, z: 9.8 }, 0, -1.5);
    expect(passUnder.z).toBeCloseTo(8.3, 2);
  });

  it('interpolates sloped ramp Y accurately in both directions', () => {
    const rampAsc: StairRampSpec = {
      minX: 1.25,
      maxX: 4.0,
      minZ: 5.9,
      maxZ: 7.1,
      yStart: 0,
      yEnd: 1.7,
      axis: 'x',
      direction: 1,
    };
    expect(sampleRampY(rampAsc, 1.25, 6.5)).toBeCloseTo(0, 4);
    expect(sampleRampY(rampAsc, 2.625, 6.5)).toBeCloseTo(0.85, 4);
    expect(sampleRampY(rampAsc, 4.0, 6.5)).toBeCloseTo(1.7, 4);
    expect(sampleRampY(rampAsc, 2.5, 5.5)).toBeNull();

    const rampReverse: StairRampSpec = {
      minX: 1.25,
      maxX: 4.0,
      minZ: 4.3,
      maxZ: 5.5,
      yStart: 1.7,
      yEnd: 3.4,
      axis: 'x',
      direction: -1,
    };
    expect(sampleRampY(rampReverse, 4.0, 4.9)).toBeCloseTo(1.7, 4);
    expect(sampleRampY(rampReverse, 1.25, 4.9)).toBeCloseTo(3.4, 4);
  });

  it('walks continuously up U-turn stairs from Floor 1 to Floor 2 and back down without snapping to stacked Floor 2->3 stairs', () => {
    const manifest = makeSampleManifest();
    const world = new CollisionWorld({ radius: 0.25, eyeHeight: 1.6 });
    world.setActiveFloors(manifest.floors);

    // Start at bottom of Flight 1 on Floor 1
    let pos = { x: 1.1, y: 0, z: 6.5 };

    // Climb Flight 1 (+X) onto Mid-landing
    for (let i = 0; i < 35; i++) {
      pos = world.resolveMove(pos, 0.1, 0);
    }
    expect(pos.x).toBeGreaterThan(4.2);
    expect(pos.y).toBeCloseTo(1.7, 2);

    // Walk across Mid-landing (-Z) toward Flight 2
    for (let i = 0; i < 16; i++) {
      pos = world.resolveMove(pos, 0, -0.1);
    }
    expect(pos.z).toBeLessThan(5.2);
    expect(pos.y).toBeCloseTo(1.7, 2);

    // Climb Flight 2 (-X) onto Floor 2 landing
    for (let i = 0; i < 36; i++) {
      pos = world.resolveMove(pos, -0.1, 0);
    }
    expect(pos.x).toBeLessThan(1.1);
    expect(pos.y).toBeCloseTo(3.4, 2);

    // Now walk BACK DOWN Flight 2 -> Mid-landing -> Flight 1 -> Floor 1
    for (let i = 0; i < 36; i++) {
      pos = world.resolveMove(pos, 0.1, 0);
    }
    expect(pos.y).toBeCloseTo(1.7, 2);

    for (let i = 0; i < 16; i++) {
      pos = world.resolveMove(pos, 0, 0.1);
    }
    expect(pos.y).toBeCloseTo(1.7, 2);

    for (let i = 0; i < 36; i++) {
      pos = world.resolveMove(pos, -0.1, 0);
    }
    expect(pos.x).toBeLessThan(1.1);
    expect(pos.y).toBeCloseTo(0, 2);
  });

  it('prevents walking sideways off an elevated mid-landing into open void', () => {
    const manifest = makeSampleManifest();
    const world = new CollisionWorld({ radius: 0.25, eyeHeight: 1.6 });
    world.setActiveFloors(manifest.floors);

    // Standing at mid-landing (y = 1.7), try stepping past Z=7.1 into open air above Floor 1
    const res = world.resolveMove({ x: 4.5, y: 1.7, z: 7.0 }, 0, 0.6);
    expect(res.y).toBeCloseTo(1.7, 2);
    expect(res.z).toBeLessThanOrEqual(7.15);
  });
});

describe('Location detection & active floor budgeting', () => {
  it('auto-detects current room, staircase, and floor accurately', () => {
    const manifest = makeSampleManifest();

    const frontF1 = detectLocation(manifest, { x: 2.5, y: 0, z: 12.0 }, 'tang1');
    expect(frontF1.floorId).toBe('tang1');
    expect(frontF1.roomId).toBe('phong-le-tan');
    expect(frontF1.roomFolder).toBe('tang1');

    const midStair = detectLocation(manifest, { x: 4.4, y: 1.7, z: 5.7 }, 'tang1');
    expect(midStair.roomId).toBe('cauthang-1-2');
    expect(midStair.roomFolder).toBe('cauthang');

    const classF2 = detectLocation(manifest, { x: 2.5, y: 3.4, z: 11.0 }, 'tang2');
    expect(classF2.floorId).toBe('tang2');
    expect(classF2.roomId).toBe('phong-hoc-2');
  });

  it('loads only active floor in rooms and preloads adjacent floor only near stairs', () => {
    const manifest = makeSampleManifest();

    // Far from stairwell on Floor 1: only tang1 loaded
    const inFront = computeDesiredLoadedFloors(
      manifest,
      { x: 2.5, y: 0, z: 12.5 },
      'tang1',
      new Set(['tang1']),
    );
    expect(inFront).toEqual(['tang1']);

    // Stepping up to Staircase 1->2: preloads tang2
    const nearStairs = computeDesiredLoadedFloors(
      manifest,
      { x: 1.3, y: 0, z: 6.5 },
      'tang1',
      new Set(['tang1']),
    );
    expect(nearStairs).toEqual(['tang1', 'tang2']);

    // Walked deep into Floor 2 classroom: unloads tang1
    const deepF2 = computeDesiredLoadedFloors(
      manifest,
      { x: 2.5, y: 3.4, z: 11.5 },
      'tang2',
      new Set(['tang1', 'tang2']),
    );
    expect(deepF2).toEqual(['tang2']);
  });
});

describe('FloorBuilder UV mapping', () => {
  it('converts top-left image-space UV rects to Three.js bottom-left V coordinates', () => {
    // Top-left quadrant of an atlas: u in [0..0.5], image v in [0..0.25]
    const [tl, tr, br, bl] = resolveUvCorners([0, 0, 0.5, 0.25]);
    // Image top (v=0) -> Three.js v=1; image bottom (v=0.25) -> Three.js v=0.75
    expect(tl).toEqual([0, 1]);
    expect(tr).toEqual([0.5, 1]);
    expect(br).toEqual([0.5, 0.75]);
    expect(bl).toEqual([0, 0.75]);
  });

  it('applies flipU and clockwise 90deg uvRotation cleanly', () => {
    const flipped = resolveUvCorners([0.1, 0.2, 0.6, 0.8], true, false, 0);
    expect(flipped[0]).toEqual([0.6, 0.8]); // TL gets u1, 1 - v0
    expect(flipped[1]).toEqual([0.1, 0.8]); // TR gets u0, 1 - v0

    const rot90 = resolveUvCorners([0, 0, 1, 1], false, false, 90);
    expect(rot90).toEqual([
      [0, 0], // BL -> TL
      [0, 1], // TL -> TR
      [1, 1], // TR -> BR
      [1, 0], // BR -> BL
    ]);
  });
});

describe('2D game -> 3D tour bridge & URL spawn params', () => {
  it('routes vietprodev door zone to /tour?from=game&room=mat-tien-cong-ty and keeps other zones untouched', () => {
    expect(resolveZoneExternalRoute('vietprodev')).toBe(VIETPRODEV_TOUR_ROUTE);
    expect(VIETPRODEV_TOUR_ROUTE).toBe('/tour?from=game&room=mat-tien-cong-ty');
    expect(resolveZoneExternalRoute('dntu')).toBeNull();
    expect(resolveZoneExternalRoute('cafe')).toBeNull();
    expect(resolveZoneExternalRoute('bida')).toBeNull();
    expect(resolveZoneExternalRoute(null)).toBeNull();
  });

  it('returns contextual Vietnamese back button label based on ?from=game', () => {
    expect(getTourBackLabel('?from=game&room=mat-tien-cong-ty')).toBe('Quay lại Thị trấn 2D');
    expect(getTourBackLabel('?room=mat-tien-cong-ty')).toBe('Quay lại game');
    expect(getTourBackLabel('')).toBe('Quay lại game');
  });

  it('resolves ?room= and ?floor= query params across floors and falls back cleanly', () => {
    const manifest = parseTourManifest({
      version: 1,
      buildingName: 'Tòa nhà VietProDev',
      skyColor: '#74B3D6',
      defaultFloorId: 'tang1',
      defaultRoomId: 'phong-le-tan',
      floors: [
        {
          id: 'tang1',
          folderName: 'tang1',
          displayName: 'Tầng 1',
          elevationY: 0,
          ceilingHeight: 3.2,
          spawn: { x: 2.5, y: 0, z: 22.4, yaw: 0, pitch: 0.34, fov: 70 },
          colliders: [],
          stairs: [],
          rooms: [
            {
              id: 'mat-tien-cong-ty',
              folderName: 'tang1',
              displayName: 'Mặt tiền Công Ty VietProDev',
              bounds: { minX: -1, maxX: 6, minZ: 14.8, maxZ: 23.4, floorY: 0, ceilingY: 10.65 },
              status: 'done',
              mainPhoto: 'vietdevpro/matngoaicongty.jpg',
              spawn: { x: 2.5, y: 0, z: 22.4, yaw: 0, pitch: 0.34, fov: 70 },
              meshes: [],
              cutouts: [],
              colliders: [],
            },
            {
              id: 'phong-le-tan',
              folderName: 'tang1',
              displayName: 'Phòng lễ tân SIED',
              bounds: { minX: 0, maxX: 5, minZ: 7.1, maxZ: 14.8, floorY: 0, ceilingY: 3.2 },
              status: 'done',
              mainPhoto: 'vietdevpro/tang1/cửa nhìn vào.jpg',
              spawn: { x: 2.5, y: 0, z: 14.0, yaw: 0, pitch: 0 },
              meshes: [],
              cutouts: [],
              colliders: [],
            },
          ],
        },
        {
          id: 'tang2',
          folderName: 'tang2',
          displayName: 'Tầng 2',
          elevationY: 3.4,
          ceilingHeight: 3.2,
          spawn: { x: 0.8, y: 3.4, z: 5.0, yaw: Math.PI, pitch: 0 },
          colliders: [],
          stairs: [],
          rooms: [
            {
              id: 'phong-hoc-2',
              folderName: 'tang2',
              displayName: 'Phòng học Tầng 2',
              bounds: { minX: 0, maxX: 5, minZ: 9.1, maxZ: 15.6, floorY: 3.4, ceilingY: 6.6 },
              status: 'done',
              mainPhoto: 'vietdevpro/tang2/phonghoctang2canhnvs.jpg',
              spawn: { x: 2.5, y: 3.4, z: 10.2, yaw: Math.PI, pitch: 0 },
              meshes: [],
              cutouts: [],
              colliders: [],
            },
          ],
        },
      ],
    });

    expect(manifest.skyColor).toBe('#74B3D6');

    const exterior = resolveInitialTourTarget(manifest, { roomId: 'mat-tien-cong-ty' });
    expect(exterior.floorId).toBe('tang1');
    expect(exterior.roomId).toBe('mat-tien-cong-ty');
    expect(exterior.spawn.z).toBeCloseTo(22.4, 2);
    expect(exterior.spawn.fov).toBe(70);

    // Cross-floor room lookup without ?floor=
    const f2Room = resolveInitialTourTarget(manifest, { roomId: 'phong-hoc-2' });
    expect(f2Room.floorId).toBe('tang2');
    expect(f2Room.roomId).toBe('phong-hoc-2');
    expect(f2Room.spawn.y).toBeCloseTo(3.4, 2);

    // Floor-only lookup
    const f2Only = resolveInitialTourTarget(manifest, { floorId: 'tang2' });
    expect(f2Only.floorId).toBe('tang2');
    expect(f2Only.roomId).toBe('phong-hoc-2');

    // Unknown room falls back to manifest default
    const fallback = resolveInitialTourTarget(manifest, { roomId: 'does-not-exist' });
    expect(fallback.floorId).toBe('tang1');
    expect(fallback.roomId).toBe('phong-le-tan');
  });
});

describe('Proximity-triggered animated glass doors & clear glazing', () => {
  const leftDoorSpec: TourAnimatedDoorSpec = {
    id: 'front-glass-left',
    pivot: [1.65, 0, 14.8],
    closedAngle: 0,
    openAngle: 1.48,
    triggerCenter: [2.5, 0, 14.8],
    triggerRadius: 2.1,
    speedRadPerSec: 4.2,
    meshes: [
      {
        kind: 'box',
        bounds: [1.65, 0, 14.78, 2.5, 2.4, 14.82],
        transparent: true,
        opacity: 0.22,
        color: '#d8eef8',
        doubleSide: true,
      },
    ],
  };

  const rightDoorSpec: TourAnimatedDoorSpec = {
    id: 'front-glass-right',
    pivot: [3.35, 0, 14.8],
    closedAngle: 0,
    openAngle: -1.48,
    triggerCenter: [2.5, 0, 14.8],
    triggerRadius: 2.1,
    speedRadPerSec: 4.2,
    meshes: [
      {
        kind: 'box',
        bounds: [2.5, 0, 14.78, 3.35, 2.4, 14.82],
        transparent: true,
        opacity: 0.22,
        color: '#d8eef8',
        doubleSide: true,
      },
    ],
  };

  it('keeps doors closed at exterior spawn and on upper floors, and opens smoothly on approach', () => {
    // At exterior spawn (Z=22.4): closed
    expect(computeDoorTargetAngle(leftDoorSpec, { x: 2.5, y: 0, z: 22.4 })).toBe(0);
    expect(computeDoorTargetAngle(rightDoorSpec, { x: 2.5, y: 0, z: 22.4 })).toBe(0);

    // Standing directly above on Floor 2 (Y=3.4): stays closed
    expect(computeDoorTargetAngle(leftDoorSpec, { x: 2.5, y: 3.4, z: 14.8 })).toBe(0);

    // Approaching doorway (Z=16.5, dist=1.7 <= 2.1): both leaves target inward open angles
    const targetL = computeDoorTargetAngle(leftDoorSpec, { x: 2.5, y: 0, z: 16.5 });
    const targetR = computeDoorTargetAngle(rightDoorSpec, { x: 2.5, y: 0, z: 16.5 });
    expect(targetL).toBeCloseTo(1.48, 4);
    expect(targetR).toBeCloseTo(-1.48, 4);

    // Smooth step simulation without overshoot
    let angleL = 0;
    let angleR = 0;
    for (let i = 0; i < 5; i++) {
      angleL = stepDoorAngle(angleL, targetL, 4.2, 0.05);
      angleR = stepDoorAngle(angleR, targetR, 4.2, 0.05);
    }
    expect(angleL).toBeGreaterThan(0.9);
    expect(angleL).toBeLessThan(1.48);
    expect(angleR).toBeLessThan(-0.9);
    expect(angleR).toBeGreaterThan(-1.48);

    for (let i = 0; i < 10; i++) {
      angleL = stepDoorAngle(angleL, targetL, 4.2, 0.05);
      angleR = stepDoorAngle(angleR, targetR, 4.2, 0.05);
    }
    expect(angleL).toBeCloseTo(1.48, 4);
    expect(angleR).toBeCloseTo(-1.48, 4);

    // Debug overrides force exact open/closed state regardless of player position
    expect(computeDoorTargetAngle(leftDoorSpec, { x: 2.5, y: 0, z: 22.4 }, 'open')).toBe(1.48);
    expect(computeDoorTargetAngle(leftDoorSpec, { x: 2.5, y: 0, z: 14.8 }, 'closed')).toBe(0);
  });

  it('builds transparent glass with depthWrite=false and centers animated door leaves around their pivots', async () => {
    const manifest = makeSampleManifest();
    const floorWithDoors = {
      ...manifest.floors[0]!,
      animatedDoors: [leftDoorSpec, rightDoorSpec],
    };

    const built = await buildFloorGroup(floorWithDoors, 4);
    try {
      expect(built.animatedDoors).toHaveLength(2);
      const leftDoor = built.animatedDoors[0]!;
      expect(leftDoor.pivotGroup.position.x).toBeCloseTo(1.65, 4);
      expect(leftDoor.pivotGroup.position.z).toBeCloseTo(14.8, 4);
      expect(leftDoor.pivotGroup.rotation.y).toBe(0);

      const leafMesh = leftDoor.pivotGroup.children[0] as THREE.Mesh;
      expect(leafMesh).toBeInstanceOf(THREE.Mesh);
      expect(leafMesh.renderOrder).toBe(2);

      const mat = leafMesh.material as THREE.MeshBasicMaterial;
      expect(mat.transparent).toBe(true);
      expect(mat.opacity).toBeCloseTo(0.22, 3);
      expect(mat.depthWrite).toBe(false);
      expect(mat.polygonOffset).toBe(true);
      expect(mat.polygonOffsetFactor).toBe(-1);
      expect(mat.polygonOffsetUnits).toBe(-1);
      expect(mat.side).toBe(THREE.DoubleSide);
      expect(mat.map).toBeNull();

      // Verify vertices were translated from world X=[1.65..2.50] to pivot-local X=[0..0.85]
      leafMesh.geometry.computeBoundingBox();
      const bb = leafMesh.geometry.boundingBox!;
      expect(bb.min.x).toBeCloseTo(0, 4);
      expect(bb.max.x).toBeCloseTo(0.85, 4);

      // Verify applying openAngle rotates pivot inward (-Z)
      leftDoor.currentAngle = 1.48;
      applyDoorPivotRotation(leftDoor);
      expect(leftDoor.pivotGroup.rotation.y).toBeCloseTo(1.48, 4);
    } finally {
      built.dispose();
    }
  });
});

describe('Baked architectural directional & AO vertex shading', () => {
  const indoorCtx = { floorY: 0, ceilingY: 3.2, exterior: false, unshaded: false };

  it('separates all perpendicular indoor walls, floors, ceilings, and stair soffits cleanly', () => {
    const px = computeBakedShadeSrgb(1, 0, 0, 1.6, indoorCtx);
    const pz = computeBakedShadeSrgb(0, 0, 1, 1.6, indoorCtx);
    const nx = computeBakedShadeSrgb(-1, 0, 0, 1.6, indoorCtx);
    const nz = computeBakedShadeSrgb(0, 0, -1, 1.6, indoorCtx);
    const tread = computeBakedShadeSrgb(0, 1, 0, 0.5, indoorCtx);
    const ceiling = computeBakedShadeSrgb(0, -1, 0, 3.2, indoorCtx);
    const soffit = computeBakedShadeSrgb(-0.4, -0.92, 0, 1.4, indoorCtx);

    // Every 90-degree vertical wall pair has clear perceptual contrast
    expect(px[0] - pz[0]).toBeGreaterThanOrEqual(0.04);
    expect(pz[0] - nx[0]).toBeGreaterThanOrEqual(0.04);
    expect(nx[0] - nz[0]).toBeGreaterThanOrEqual(0.04);

    // Warm sunlit +X vs cool shaded -Z subtle hue shift
    expect(px[0]).toBeGreaterThan(px[2]);
    expect(nz[2]).toBeGreaterThan(nz[0]);

    // Treads bright, ceilings airy, sloped soffits noticeably deeper than ceiling
    expect(tread[0]).toBeCloseTo(1.0, 2);
    expect(ceiling[0]).toBeGreaterThan(0.89);
    expect(ceiling[0]).toBeLessThan(0.95);
    expect(soffit[0]).toBeLessThan(ceiling[0] - 0.08);
  });

  it('applies subtle floor and ceiling vertical AO gradient peaking at 1.0 mid-wall', () => {
    const bottom = computeBakedShadeSrgb(1, 0, 0, 0.0, indoorCtx);
    const mid = computeBakedShadeSrgb(1, 0, 0, 1.6, indoorCtx);
    const top = computeBakedShadeSrgb(1, 0, 0, 3.2, indoorCtx);

    expect(mid[0]).toBeCloseTo(1.0, 3);
    expect(bottom[0]).toBeLessThan(mid[0] - 0.05);
    expect(bottom[0]).toBeGreaterThan(0.9);
    expect(top[0]).toBeLessThan(mid[0] - 0.04);
    expect(top[0]).toBeGreaterThan(0.92);
  });

  it('keeps unshaded surfaces pure white and exterior facade brightly sunlit', () => {
    const unshaded = computeBakedShadeSrgb(-1, -1, -1, 0, { ...indoorCtx, unshaded: true });
    expect(unshaded).toEqual([1, 1, 1]);

    const extFront = computeBakedShadeSrgb(0, 0, 1, 2.0, {
      floorY: 0,
      ceilingY: 10.65,
      exterior: true,
      unshaded: false,
    });
    expect(extFront[0]).toBeCloseTo(1.0, 3);
  });

  it('bakes vertexColors into merged floor meshes with zero extra draw calls and preserves unshaded LEDs/glass', async () => {
    const manifest = makeSampleManifest();
    const floor = {
      ...manifest.floors[0]!,
      rooms: [
        {
          ...manifest.floors[0]!.rooms[0]!,
          meshes: [
            {
              id: 'wall_east',
              kind: 'wall' as const,
              start: [5, 0] as [number, number],
              end: [5, 4] as [number, number],
              yMin: 0,
              yMax: 3.2,
              facing: 'left' as const,
              color: '#d9dcda',
            },
            {
              id: 'wall_south',
              kind: 'wall' as const,
              start: [0, 0] as [number, number],
              end: [5, 0] as [number, number],
              yMin: 0,
              yMax: 3.2,
              facing: 'right' as const,
              color: '#d9dcda',
            },
            {
              id: 'wc2-led-0',
              kind: 'box' as const,
              bounds: [1, 3.15, 1, 2, 3.2, 1.1] as [number, number, number, number, number, number],
              color: '#ffffff',
            },
          ],
        },
      ],
    };

    const built = await buildFloorGroup(floor, 4);
    try {
      // Two perpendicular #d9dcda walls merged into ONE draw call (+ 1 for #ffffff LED = 2 total)
      expect(built.drawCallEstimate).toBe(2);

      const meshes = built.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
      for (const m of meshes) {
        const mat = m.material as THREE.MeshBasicMaterial;
        expect(mat.vertexColors).toBe(true);
        expect(mat.polygonOffset).toBe(false);
        const colorAttr = m.geometry.getAttribute('color');
        expect(colorAttr).toBeDefined();
        expect(colorAttr!.count).toBe(m.geometry.getAttribute('position')!.count);
      }

      // LED mesh keeps pure white [1, 1, 1] vertex colors
      const ledMesh = meshes.find(
        (m) => (m.material as THREE.MeshBasicMaterial).color.getHex() === 0xffffff,
      )!;
      const ledColors = ledMesh.geometry.getAttribute('color')!;
      expect(ledColors.getX(0)).toBeCloseTo(1, 4);
      expect(ledColors.getY(0)).toBeCloseTo(1, 4);
      expect(ledColors.getZ(0)).toBeCloseTo(1, 4);

      // Wall mesh has varied shaded vertex colors across perpendicular normals & vertical AO strips
      const wallMesh = meshes.find(
        (m) => (m.material as THREE.MeshBasicMaterial).color.getHex() !== 0xffffff,
      )!;
      const wallColors = wallMesh.geometry.getAttribute('color')!;
      let minR = Infinity;
      let maxR = -Infinity;
      for (let i = 0; i < wallColors.count; i++) {
        const r = wallColors.getX(i);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      expect(maxR - minR).toBeGreaterThan(0.08);
    } finally {
      built.dispose();
    }
  });
});

describe('Real-time planar mirrors (Reflector)', () => {
  it('builds centered rectangular and semicircular arched mirror geometries with exact bounds', () => {
    const rectGeo = buildMirrorGeometry({ width: 0.6, height: 0.8, shape: 'rect' });
    rectGeo.computeBoundingBox();
    expect(rectGeo.boundingBox!.min.x).toBeCloseTo(-0.3, 4);
    expect(rectGeo.boundingBox!.max.x).toBeCloseTo(0.3, 4);
    expect(rectGeo.boundingBox!.min.y).toBeCloseTo(-0.4, 4);
    expect(rectGeo.boundingBox!.max.y).toBeCloseTo(0.4, 4);
    rectGeo.dispose();

    const archGeo = buildMirrorGeometry({ width: 0.8, height: 1.9, shape: 'arch' });
    archGeo.computeBoundingBox();
    expect(archGeo.boundingBox!.min.x).toBeCloseTo(-0.4, 4);
    expect(archGeo.boundingBox!.max.x).toBeCloseTo(0.4, 4);
    expect(archGeo.boundingBox!.min.y).toBeCloseTo(-0.95, 4);
    expect(archGeo.boundingBox!.max.y).toBeCloseTo(0.95, 4);
    // Semicircular arch has many more vertices than a 4-vertex rectangle
    expect(archGeo.getAttribute('position')!.count).toBeGreaterThan(20);
    archGeo.dispose();
  });

  it('parses room mirrors, mounts Reflector instances with custom linear shader, and disposes cleanly', async () => {
    const manifest = parseTourManifest({
      version: 1,
      buildingName: 'Test Mirror Building',
      defaultFloorId: 'tang1',
      floors: [
        {
          id: 'tang1',
          folderName: 'tang1',
          displayName: 'Tầng 1',
          elevationY: 0,
          ceilingHeight: 3.2,
          spawn: { x: 2.5, y: 0, z: 12, yaw: 0, pitch: 0 },
          colliders: [],
          stairs: [],
          rooms: [
            {
              id: 'phong-tiep-khach-hop',
              folderName: 'tang1',
              displayName: 'Phòng tiếp khách',
              bounds: { minX: 0, maxX: 5, minZ: 7.1, maxZ: 14.8, floorY: 0, ceilingY: 3.2 },
              status: 'done',
              mainPhoto: 'vietdevpro/tang1/cửa nhìn vào.jpg',
              spawn: { x: 2.5, y: 0, z: 12, yaw: 0, pitch: 0 },
              meshes: [],
              cutouts: [],
              colliders: [],
              mirrors: [
                {
                  id: 'sied-arch-mirror',
                  position: [4.98, 1.05, 10.5],
                  width: 0.78,
                  height: 1.9,
                  rotationY: -Math.PI / 2,
                  shape: 'arch',
                  tint: '#dce4e7',
                  textureSize: 512,
                  maxDistance: 9.5,
                },
                {
                  id: 'wc1-rect-mirror',
                  position: [1.9, 1.45, 4.32],
                  width: 0.55,
                  height: 0.72,
                  rotationY: 0,
                  shape: 'rect',
                },
              ],
            },
          ],
        },
      ],
    });

    expect(manifest.floors[0]!.rooms[0]!.mirrors).toHaveLength(2);

    const built = await buildFloorGroup(manifest.floors[0]!, 4);
    try {
      expect(built.mirrors).toHaveLength(2);
      const archMirror = built.mirrors[0]!;
      expect(archMirror.reflector.isReflector).toBe(true);
      expect(archMirror.reflector.position.x).toBeCloseTo(4.98, 4);
      expect(archMirror.reflector.rotation.y).toBeCloseTo(-Math.PI / 2, 4);
      expect(archMirror.reflector.frustumCulled).toBe(true);

      const rt = archMirror.reflector.getRenderTarget();
      expect(rt.width).toBe(512);
      expect(rt.height).toBe(512);

      const mat = archMirror.reflector.material as THREE.ShaderMaterial;
      expect(mat.name).toBe('TourMirrorShader');
      expect(mat.fragmentShader).not.toContain('blendOverlay');
    } finally {
      built.dispose();
    }
  });
});

describe('4-floor support (tang3 <-> san-thuong at Y=10.20)', () => {
  it('preloads san-thuong on climb, tracks elevation 6.80 -> 8.50 -> 10.20 -> 6.80, and detects rooftop room', () => {
    const manifest = parseTourManifest({
      version: 1,
      buildingName: 'VietProDev 4-Floor',
      defaultFloorId: 'tang3',
      floors: [
        {
          id: 'tang3',
          folderName: 'tang3',
          displayName: 'Tầng 3',
          elevationY: 6.8,
          ceilingHeight: 3.2,
          spawn: { x: 1.0, y: 6.8, z: 6.5, yaw: -Math.PI / 2, pitch: 0 },
          colliders: [],
          rooms: [
            {
              id: 'hanh-lang-t3',
              folderName: 'tang3',
              displayName: 'Hành lang Tầng 3',
              bounds: { minX: 0, maxX: 5, minZ: 7.1, maxZ: 11.4, floorY: 6.8, ceilingY: 10.0 },
              status: 'done',
              mainPhoto: 'vietdevpro/tang3/satcauthang2.jpg',
              spawn: { x: 1.0, y: 6.8, z: 7.5, yaw: 0, pitch: 0 },
              meshes: [],
              cutouts: [],
              colliders: [],
            },
          ],
          stairs: [
            {
              id: 'cauthang-3-st',
              folderName: 'cauthang',
              displayName: 'Cầu thang Tầng 3 → Sân Thượng',
              minX: 1.25,
              maxX: 5.0,
              minZ: 4.3,
              maxZ: 7.1,
              yStart: 6.8,
              yEnd: 10.2,
              axis: 'x',
              direction: 1,
              sourceFloorId: 'tang3',
              targetFloorId: 'san-thuong',
              ramps: [
                {
                  id: 'f3-f1',
                  minX: 1.25,
                  maxX: 4.0,
                  minZ: 5.9,
                  maxZ: 7.1,
                  yStart: 6.8,
                  yEnd: 8.5,
                  axis: 'x',
                  direction: 1,
                  sourceFloorId: 'tang3',
                  targetFloorId: 'san-thuong',
                },
                {
                  id: 'f3-mid',
                  minX: 4.0,
                  maxX: 5.0,
                  minZ: 4.3,
                  maxZ: 7.1,
                  yStart: 8.5,
                  yEnd: 8.5,
                  axis: 'x',
                  direction: 1,
                  sourceFloorId: 'tang3',
                  targetFloorId: 'san-thuong',
                },
                {
                  id: 'f3-f2',
                  minX: 1.25,
                  maxX: 4.0,
                  minZ: 4.3,
                  maxZ: 5.5,
                  yStart: 8.5,
                  yEnd: 10.2,
                  axis: 'x',
                  direction: -1,
                  sourceFloorId: 'tang3',
                  targetFloorId: 'san-thuong',
                },
              ],
            },
          ],
        },
        {
          id: 'san-thuong',
          folderName: 'san-thuong',
          displayName: 'Sân Thượng',
          elevationY: 10.2,
          ceilingHeight: 4.5,
          skyColor: '#9EC8E4',
          spawn: { x: 0.55, y: 10.2, z: 3.1, yaw: -2.55, pitch: -0.1, fov: 68 },
          colliders: [],
          rooms: [
            {
              id: 'san-thuong-chinh',
              folderName: 'san-thuong',
              displayName: 'Sân Thượng',
              bounds: { minX: 0, maxX: 5, minZ: 0, maxZ: 15.6, floorY: 10.2, ceilingY: 14.7 },
              status: 'done',
              mainPhoto: 'san-thuong.jpg',
              spawn: { x: 0.55, y: 10.2, z: 3.1, yaw: -2.55, pitch: -0.1, fov: 68 },
              meshes: [],
              cutouts: [],
              colliders: [],
            },
          ],
          stairs: [
            {
              id: 'cauthang-st-3-down',
              folderName: 'cauthang',
              displayName: 'Cầu thang Sân Thượng → Tầng 3',
              minX: 1.25,
              maxX: 4.0,
              minZ: 4.3,
              maxZ: 5.5,
              yStart: 10.2,
              yEnd: 8.5,
              axis: 'x',
              direction: 1,
              sourceFloorId: 'san-thuong',
              targetFloorId: 'tang3',
            },
          ],
        },
      ],
    });

    // Approaching Floor 3->Rooftop stairs preloads san-thuong
    expect(
      computeDesiredLoadedFloors(manifest, { x: 4.4, y: 8.5, z: 5.2 }, 'tang3', new Set(['tang3'])),
    ).toEqual(['tang3', 'san-thuong']);

    // Walk continuously from Floor 3 (6.80) up to Rooftop (10.20)
    const world = new CollisionWorld({ radius: 0.25, eyeHeight: 1.6 });
    world.setActiveFloors(manifest.floors);

    let pos = { x: 1.1, y: 6.8, z: 6.5 };
    for (let i = 0; i < 34; i++) pos = world.resolveMove(pos, 0.1, 0);
    expect(pos.y).toBeCloseTo(8.5, 2);

    for (let i = 0; i < 16; i++) pos = world.resolveMove(pos, 0, -0.1);
    expect(pos.y).toBeCloseTo(8.5, 2);

    for (let i = 0; i < 36; i++) pos = world.resolveMove(pos, -0.1, 0);
    expect(pos.x).toBeLessThan(1.1);
    expect(pos.y).toBeCloseTo(10.2, 2);

    const roofLoc = detectLocation(manifest, { x: 0.55, y: 10.2, z: 3.1 }, 'tang3');
    expect(roofLoc.floorId).toBe('san-thuong');
    expect(roofLoc.roomId).toBe('san-thuong-chinh');
    expect(roofLoc.floorName).toBe('Sân Thượng');

    // Out on the front rooftop deck away from stairwell: unloads tang3
    expect(
      computeDesiredLoadedFloors(
        manifest,
        { x: 2.5, y: 10.2, z: 12.0 },
        'san-thuong',
        new Set(['tang3', 'san-thuong']),
      ),
    ).toEqual(['san-thuong']);
  });
});

describe('Dev cache-busting helper', () => {
  it('leaves production URLs and data/blob URLs untouched and appends ?v=/&v= in dev', () => {
    expect(appendDevCacheBust('/tour/manifest.json', undefined)).toBe('/tour/manifest.json');
    expect(appendDevCacheBust('/tour/manifest.json', 1733731200000)).toBe(
      '/tour/manifest.json?v=1733731200000',
    );
    expect(appendDevCacheBust('/tour/tang1/atlas.webp?foo=1', 1733731200000)).toBe(
      '/tour/tang1/atlas.webp?foo=1&v=1733731200000',
    );
    expect(appendDevCacheBust('data:image/webp;base64,abc', 123)).toBe('data:image/webp;base64,abc');
  });
});
