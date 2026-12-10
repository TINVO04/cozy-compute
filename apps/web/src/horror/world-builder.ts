import * as THREE from 'three';
import {
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  HORROR_FLOOR_SLUGS,
  HORROR_PORTRAITS,
  type HorrorDoorDef,
  type HorrorDoorState,
  type HorrorFloor,
  type HorrorHideSpotDef,
  type HorrorInteractableDef,
} from '@cozy/game-data';
import {
  applyDoorPivotRotation,
  buildFloorGroup,
  stepDoorAngle,
  type BuiltFloor,
} from '../tour/FloorBuilder';
import type { TourFloorSpec, TourManifest } from '../tour/tour-types';
import type { HorrorAssetManager } from './assets';

export interface HorrorDoorRig {
  def: HorrorDoorDef;
  pivot: THREE.Group;
  shutterBody?: THREE.Group;
  shutterLockMesh?: THREE.Mesh;
  currentAngle: number;
  targetAngle: number;
  open: boolean;
  locked: boolean;
  bolted: boolean;
  poundingUntilMs: number;
  boltBarMesh?: THREE.Mesh;
  boltLedMat?: THREE.MeshStandardMaterial;
  /** Optional linked animated doors from tour manifest (e.g. main glass door, rooftop inox door). */
  tourDoorIds?: readonly string[];
}

/**
 * Static `/tour/manifest.json` mesh prefixes suppressed in Horror mode:
 * - Static open tour door leaves replaced by interactive, boltable horror door rigs (while keeping
 *   door jambs, lintels, tracks, WC 1's real door, and WC 2's glass shower partition intact).
 * - Single-floor downward stairwell backdrop enclosures (`st21-shaft-`, `st32_shaft_`, `st43_shaft_`)
 *   that otherwise bleed across simultaneously mounted adjacent floors (`N-1, N, N+1`) and seal off
 *   real doorways like Floor 2's Empty Room (`Z = 4.26`).
 */
const HORROR_EXCLUDED_TOUR_MESH_PREFIXES: Partial<Record<HorrorFloor, readonly string[]>> = {
  2: [
    'pt-doorleaf-',
    'pt-door-lockplate',
    'pt-door-spindle',
    'pt-door-lever-',
    'wc2-door-',
    'hl-classdoor-leaf',
    'hl-classdoor-lockplate',
    'hl-classdoor-spindle',
    'hl-classdoor-lever-',
    'st21-shaft-',
  ],
  3: ['wc3_door_open_', 'dev3_door_open_', 'front_room_6panel_door_', 'st32_shaft_'],
  4: ['st43_shaft_'],
};

export interface HorrorBuiltFloor {
  floor: HorrorFloor;
  builtTour: BuiltFloor;
  overlayGroup: THREE.Group;
  ceilingLights: THREE.PointLight[];
  fluorescentEmissives: THREE.MeshStandardMaterial[];
  doors: HorrorDoorRig[];
  propNodes: Map<string, THREE.Object3D>;
  monitorMaterials: THREE.MeshStandardMaterial[];
  cursedServerLeds: Map<string, THREE.MeshStandardMaterial>;
  compassNeedle?: THREE.Object3D;
  compassLabelSprite?: THREE.Sprite;
  compassLabelTex?: THREE.CanvasTexture;
  compassLastLabel?: string;
  portraitMats: Map<string, THREE.MeshStandardMaterial>;
  mirrorOverlays: Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>;
  clockHourHand?: THREE.Object3D;
  clockMinuteHand?: THREE.Object3D;
  decorClockHand?: THREE.Object3D;
  breakerLever?: THREE.Object3D;
  breakerLedMat?: THREE.MeshStandardMaterial;
  keypadLedMat?: THREE.MeshStandardMaterial;
  phoneLedMat?: THREE.MeshStandardMaterial;
  portraitMat?: THREE.MeshStandardMaterial;
  swivelChairSeat?: THREE.Object3D;
  mirrorGhostMesh?: THREE.Object3D;
  frostedShadowMesh?: THREE.Object3D;
  underDeskEyes?: THREE.Object3D;
  sealAltarRing?: THREE.Object3D;
  sealAltarLight?: THREE.PointLight;
  talismanNode?: THREE.Object3D;
  roofRainLines?: THREE.LineSegments;
  roofDoorPoundLight?: THREE.PointLight;
  roofLightningLight?: THREE.DirectionalLight;
  roofNeighborWave?: (nowMs: number) => void;
  roofClothesGroup?: THREE.Object3D;
  dispose: () => void;
}

/**
 * Converts a daytime `MeshBasicMaterial` tour floor into atmospheric horror PBR lighting
 * WITHOUT altering a single architectural wall, room dimension, or real building texture!
 */
function convertTourMaterialsToHorrorPbr(group: THREE.Group): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Leave live Reflector mirrors untouched (custom ShaderMaterial)
    if (mesh.name.startsWith('mirror_')) return;

    const oldMat = mesh.material;
    if (!(oldMat instanceof THREE.MeshBasicMaterial)) return;

    // Keep 360° panoramic rooftop sky dome visible as a moody stormy twilight sky (real clouds & horizon silhouette!)
    if (mesh.name.startsWith('sky_dome_')) {
      const nightSky = new THREE.MeshBasicMaterial({
        map: oldMat.map,
        color: new THREE.Color(0x2e4874),
        side: oldMat.side,
        fog: false,
      });
      mesh.material = nightSky;
      oldMat.dispose();
      return;
    }

    const isBulkheadLed = mesh.name === 'pent_bulkhead_led';
    const std = new THREE.MeshStandardMaterial({
      map: oldMat.map,
      color: oldMat.color.clone().multiplyScalar(0.78),
      emissive: isBulkheadLed ? new THREE.Color(0xcbdfff) : new THREE.Color(0x000000),
      emissiveIntensity: isBulkheadLed ? 0.85 : 0,
      vertexColors: oldMat.vertexColors,
      side: oldMat.side,
      transparent: oldMat.transparent,
      opacity: oldMat.opacity,
      alphaTest: oldMat.alphaTest,
      depthWrite: oldMat.depthWrite,
      polygonOffset: oldMat.polygonOffset,
      polygonOffsetFactor: oldMat.polygonOffsetFactor,
      polygonOffsetUnits: oldMat.polygonOffsetUnits,
      roughness: oldMat.transparent ? 0.25 : 0.86,
      metalness: oldMat.transparent ? 0.15 : 0.04,
    });
    mesh.material = std;
    mesh.receiveShadow = !oldMat.transparent;
    mesh.castShadow = !oldMat.transparent && oldMat.alphaTest === 0;
    oldMat.dispose();
  });
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExitSignMesh(x: number, y: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  const tex = makeCanvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#06331b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT ↗', w / 2, h / 2 + 2);
  });
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.18, 0.06),
    new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x10b981,
      emissiveMap: tex,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    }),
  );
  g.add(body);
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  return g;
}

function createDoorLeafMesh(def: HorrorDoorDef): {
  pivot: THREE.Group;
  shutterBody?: THREE.Group;
  shutterLockMesh?: THREE.Mesh;
  boltBarMesh?: THREE.Mesh;
  boltLedMat?: THREE.MeshStandardMaterial;
} {
  const pivot = new THREE.Group();
  pivot.name = `horror_door_${def.id}`;
  pivot.position.set(def.pivot[0], def.pivot[1], def.pivot[2]);

  const spanX = def.maxX - def.minX;
  const spanZ = def.maxZ - def.minZ;
  const alongX = spanX >= spanZ;
  const dirSign = alongX ? (def.x >= def.pivot[0] ? 1 : -1) : def.z >= def.pivot[2] ? 1 : -1;

  const isGate =
    def.doorStyle === 'gate' ||
    def.lockKind === 'stair_key' ||
    def.lockKind === 'floor2_key' ||
    def.lockKind === 'floor2_keypad' ||
    def.lockKind === 'rooftop_keypad' ||
    def.lockKind === 'rooftop_breakers';
  const style = def.doorStyle ?? (isGate ? 'gate' : 'wood_panel');

  const thickness = 0.044;
  const w = alongX ? def.leafWidth : thickness;
  const d = alongX ? thickness : def.leafWidth;
  const offsetX = alongX ? dirSign * def.leafWidth * 0.5 : 0;
  const offsetZ = alongX ? 0 : dirSign * def.leafWidth * 0.5;

  // Helper to place a sub-box measured from hinge (`u` along door width in [0, leafWidth])
  const setDoorLocalPos = (
    obj: THREE.Object3D,
    uFromHinge: number,
    yCenter: number,
    normalOffset = 0,
  ): void => {
    const u = dirSign * uFromHinge;
    if (alongX) {
      obj.position.set(u, yCenter, normalOffset);
    } else {
      obj.position.set(normalOffset, yCenter, u);
    }
  };
  const makeDoorBox = (uLen: number, yLen: number, nLen: number, mat: THREE.Material): THREE.Mesh =>
    new THREE.Mesh(new THREE.BoxGeometry(alongX ? uLen : nLen, yLen, alongX ? nLen : uLen), mat);

  let shutterBody: THREE.Group | undefined;
  let shutterLockMesh: THREE.Mesh | undefined;
  let boltBarMesh: THREE.Mesh | undefined;
  let boltLedMat: THREE.MeshStandardMaterial | undefined;

  if (style === 'gate') {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2e3642,
      roughness: 0.52,
      metalness: 0.62,
    });
    const headerMat = new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      roughness: 0.58,
      metalness: 0.55,
    });

    // Overhead shutter housing anchored permanently at the top of the stair doorway
    const housing = makeDoorBox(def.leafWidth + 0.04, 0.11, 0.085, headerMat);
    housing.position.set(offsetX, def.leafHeight + 0.055, offsetZ);
    pivot.add(housing);

    // Retractable vertical security grille anchored at `y = leafHeight` so `scale.y` lifts it cleanly overhead
    shutterBody = new THREE.Group();
    shutterBody.name = `shutter_body_${def.id}`;
    shutterBody.position.set(0, def.leafHeight, 0);
    pivot.add(shutterBody);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), steelMat);
    frameTop.position.set(offsetX, -0.03, offsetZ);
    shutterBody.add(frameTop);

    const frameMid = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), steelMat);
    frameMid.position.set(offsetX, -def.leafHeight * 0.5, offsetZ);
    shutterBody.add(frameMid);

    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), steelMat);
    frameBot.position.set(offsetX, -def.leafHeight + 0.035, offsetZ);
    shutterBody.add(frameBot);

    const bars = 6;
    for (let i = 0; i <= bars; i++) {
      const f = i / bars - 0.5;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.028, def.leafHeight, 0.028), steelMat);
      bar.position.set(
        offsetX + (alongX ? f * def.leafWidth : 0),
        -def.leafHeight * 0.5,
        offsetZ + (alongX ? 0 : f * def.leafWidth),
      );
      bar.castShadow = true;
      shutterBody.add(bar);
    }

    const isRedLock =
      def.lockKind === 'floor2_keypad' ||
      def.lockKind === 'rooftop_keypad' ||
      def.lockKind === 'rooftop_breakers';
    shutterLockMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.14, 0.09),
      new THREE.MeshStandardMaterial({
        color: isRedLock ? 0xef4444 : 0xd97706,
        emissive: isRedLock ? 0x991b1b : 0x78350f,
        emissiveIntensity: 0.78,
        metalness: 0.7,
        roughness: 0.3,
      }),
    );
    setDoorLocalPos(shutterLockMesh, def.leafWidth * 0.78, -def.leafHeight + 1.06, 0);
    shutterBody.add(shutterLockMesh);
  } else if (style === 'aluminum_glass' || style === 'wc_glass') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xe2e7ec,
      roughness: 0.42,
      metalness: 0.22,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xd0dfe8,
      roughness: 0.32,
      metalness: 0.05,
      transparent: true,
      opacity: 0.84,
    });

    const stileW = 0.056;
    const topRailH = 0.062;
    const botRailH = style === 'aluminum_glass' ? 0.26 : 0.072;
    const midRailY = 0.97;
    const midRailH = 0.054;
    const innerW = Math.max(0.12, def.leafWidth - stileW * 2);

    const stileHinge = makeDoorBox(stileW, def.leafHeight, thickness, frameMat);
    setDoorLocalPos(stileHinge, stileW * 0.5, def.leafHeight * 0.5);
    stileHinge.castShadow = true;
    stileHinge.receiveShadow = true;
    pivot.add(stileHinge);

    const stileLatch = makeDoorBox(stileW, def.leafHeight, thickness, frameMat);
    setDoorLocalPos(stileLatch, def.leafWidth - stileW * 0.5, def.leafHeight * 0.5);
    stileLatch.castShadow = true;
    stileLatch.receiveShadow = true;
    pivot.add(stileLatch);

    const topRail = makeDoorBox(innerW, topRailH, thickness, frameMat);
    setDoorLocalPos(topRail, def.leafWidth * 0.5, def.leafHeight - topRailH * 0.5);
    pivot.add(topRail);

    const botRail = makeDoorBox(innerW, botRailH, thickness, frameMat);
    setDoorLocalPos(botRail, def.leafWidth * 0.5, botRailH * 0.5);
    pivot.add(botRail);

    const midRail = makeDoorBox(innerW, midRailH, thickness, frameMat);
    setDoorLocalPos(midRail, def.leafWidth * 0.5, midRailY);
    pivot.add(midRail);

    const upperGlassBot = midRailY + midRailH * 0.5;
    const upperGlassTop = def.leafHeight - topRailH;
    const upperGlass = makeDoorBox(innerW, Math.max(0.1, upperGlassTop - upperGlassBot), 0.016, glassMat);
    setDoorLocalPos(upperGlass, def.leafWidth * 0.5, (upperGlassBot + upperGlassTop) * 0.5);
    pivot.add(upperGlass);

    const lowerGlassBot = botRailH;
    const lowerGlassTop = midRailY - midRailH * 0.5;
    const lowerGlass = makeDoorBox(innerW, Math.max(0.1, lowerGlassTop - lowerGlassBot), 0.016, glassMat);
    setDoorLocalPos(lowerGlass, def.leafWidth * 0.5, (lowerGlassBot + lowerGlassTop) * 0.5);
    pivot.add(lowerGlass);

    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 });
    // Sliding pocket door puts pull handle on its leading edge (`u = 0.045`); swing doors put handle near latch edge (`u = leafWidth - 0.065`)
    const handleU = def.motion === 'slide' ? 0.045 : def.leafWidth - 0.065;
    if (def.motion === 'slide') {
      const pullF = makeDoorBox(0.024, 0.22, 0.014, metalMat);
      setDoorLocalPos(pullF, handleU, 1.04, thickness * 0.5 + 0.007);
      const pullB = makeDoorBox(0.024, 0.22, 0.014, metalMat);
      setDoorLocalPos(pullB, handleU, 1.04, -(thickness * 0.5 + 0.007));
      pivot.add(pullF, pullB);
    } else {
      const plate = makeDoorBox(0.036, 0.15, thickness + 0.012, metalMat);
      setDoorLocalPos(plate, handleU, 0.98);
      const lever = makeDoorBox(0.11, 0.022, thickness + 0.075, metalMat);
      setDoorLocalPos(lever, handleU - 0.035, 1.0);
      pivot.add(plate, lever);
    }

    if (def.boltable) {
      boltLedMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0x0f172a,
        emissiveIntensity: 0.25,
        metalness: 0.78,
        roughness: 0.28,
      });
      const boltThickness = def.motion === 'slide' ? 0.064 : 0.092;
      boltBarMesh = makeDoorBox(0.18, 0.04, boltThickness, boltLedMat);
      setDoorLocalPos(boltBarMesh, def.motion === 'slide' ? 0.1 : def.leafWidth - 0.13, 1.18);
      pivot.add(boltBarMesh);
    }
  } else {
    // Realistic warm walnut/oak paneled interior wood door matching real VietProDev offices
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x764c32,
      roughness: 0.68,
      metalness: 0.05,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x5c3923,
      roughness: 0.72,
      metalness: 0.04,
    });

    const core = new THREE.Mesh(new THREE.BoxGeometry(w, def.leafHeight, d), woodMat);
    core.position.set(offsetX, def.leafHeight * 0.5, offsetZ);
    core.castShadow = true;
    core.receiveShadow = true;
    pivot.add(core);

    // Upper & lower inset panel moldings on both faces for visual depth under flashlight
    const insetW = Math.max(0.24, def.leafWidth - 0.24);
    const upperInset = makeDoorBox(insetW, 0.76, thickness + 0.008, trimMat);
    setDoorLocalPos(upperInset, def.leafWidth * 0.5, 1.48);
    const lowerInset = makeDoorBox(insetW, 0.68, thickness + 0.008, trimMat);
    setDoorLocalPos(lowerInset, def.leafWidth * 0.5, 0.56);
    pivot.add(upperInset, lowerInset);

    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 });
    const handleU = def.leafWidth - 0.075;
    const plate = makeDoorBox(0.042, 0.165, thickness + 0.012, metalMat);
    setDoorLocalPos(plate, handleU, 0.98);
    const lever = makeDoorBox(0.115, 0.022, thickness + 0.082, metalMat);
    setDoorLocalPos(lever, handleU - 0.038, 1.0);
    pivot.add(plate, lever);

    if (def.boltable) {
      boltLedMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0x0f172a,
        emissiveIntensity: 0.25,
        metalness: 0.78,
        roughness: 0.28,
      });
      boltBarMesh = makeDoorBox(0.22, 0.042, 0.092, boltLedMat);
      setDoorLocalPos(boltBarMesh, def.leafWidth - 0.14, 1.18);
      pivot.add(boltBarMesh);
    }
  }

  pivot.userData.horrorDoorId = def.id;
  return { pivot, shutterBody, shutterLockMesh, boltBarMesh, boltLedMat };
}

function applyHorrorDoorRigTransform(rig: HorrorDoorRig, poundShake: number): void {
  const motion = rig.def.motion ?? 'swing';
  if (motion === 'slide') {
    const t = Math.max(0, Math.min(1, rig.currentAngle));
    const [ox, oy, oz] = rig.def.slideOffset ?? [rig.def.leafWidth, 0, 0];
    rig.pivot.position.set(
      rig.def.pivot[0] + ox * t + (poundShake !== 0 ? poundShake * 0.25 : 0),
      rig.def.pivot[1] + oy * t,
      rig.def.pivot[2] + oz * t + (poundShake !== 0 ? poundShake * 0.35 : 0),
    );
    rig.pivot.rotation.y = 0;
  } else if (motion === 'shutter') {
    const t = Math.max(0, Math.min(1, rig.currentAngle));
    if (rig.shutterBody) {
      rig.shutterBody.scale.y = Math.max(0.04, 1 - t * 0.96);
    }
    if (rig.shutterLockMesh) {
      rig.shutterLockMesh.visible = t < 0.25;
    }
    rig.pivot.rotation.y = 0;
  } else {
    rig.pivot.rotation.y = rig.currentAngle + poundShake;
  }
}

function createLockerProp(spot: HorrorHideSpotDef, floorY: number): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a4654, roughness: 0.55, metalness: 0.45 });
  const darkIn = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.98, 0.66), metal);
  body.position.set(0, 0.99, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Slatted vents on front face
  for (let i = 0; i < 4; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.36), darkIn);
    vent.position.set(0.275, 1.48 - i * 0.075, 0);
    g.add(vent);
  }

  g.position.set(spot.hideX, floorY, spot.hideZ);
  g.rotation.y = spot.peekYaw + Math.PI / 2;
  g.userData.horrorHideSpotId = spot.id;
  return g;
}

function createInteractableProp(
  item: HorrorInteractableDef,
  floorY: number,
  refs: {
    monitorMaterials: THREE.MeshStandardMaterial[];
    cursedServerLeds: Map<string, THREE.MeshStandardMaterial>;
    setCompass: (needle: THREE.Object3D, sprite: THREE.Sprite, tex: THREE.CanvasTexture) => void;
    setClockHands: (h: THREE.Object3D, m: THREE.Object3D) => void;
    setBreaker: (lever: THREE.Object3D, led: THREE.MeshStandardMaterial) => void;
    setKeypadLed: (led: THREE.MeshStandardMaterial) => void;
    setPhoneLed: (led: THREE.MeshStandardMaterial) => void;
    setSealAltar: (ring: THREE.Object3D, light: THREE.PointLight) => void;
    setTalismanNode: (node: THREE.Object3D) => void;
  },
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(item.x, floorY + item.yOffset, item.z);
  g.userData.horrorInteractId = item.id;

  switch (item.kind) {
    case 'flashlight': {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.026, 0.24, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 }),
      );
      body.rotation.z = Math.PI / 2;
      g.add(body);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.03, 0.04, 12),
        new THREE.MeshStandardMaterial({
          color: 0xe2f2ff,
          emissive: 0x93c5fd,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        }),
      );
      lens.rotation.z = Math.PI / 2;
      lens.position.x = 0.13;
      g.add(lens);
      break;
    }

    case 'breaker': {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.52, 0.38),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.55, roughness: 0.5 }),
      );
      g.add(box);
      const leverPivot = new THREE.Group();
      leverPivot.position.set(0.08, 0, 0.05);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.18, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
      );
      handle.position.y = -0.06;
      leverPivot.add(handle);
      g.add(leverPivot);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.8,
      });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), ledMat);
      led.position.set(0.08, 0.18, -0.09);
      g.add(led);
      refs.setBreaker(leverPivot, ledMat);
      break;
    }

    case 'compass': {
      // Museum-grade 3D Antique Brass Pocket Compass sitting FLUSH on the real Floor 3 wooden table!
      // (Zero fake wooden table box, zero clipping with existing table props!)
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xc9963b,
        metalness: 0.86,
        roughness: 0.28,
      });
      const darkBrassMat = new THREE.MeshStandardMaterial({
        color: 0x7a541c,
        metalness: 0.82,
        roughness: 0.42,
      });
      const velvetMat = new THREE.MeshStandardMaterial({
        color: 0x2b1215,
        roughness: 0.92,
        metalness: 0.04,
      });

      // Soft burgundy leather mat underneath so the antique compass stands out unmistakably on light wood
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.006, 32), velvetMat);
      pad.position.y = 0.003;
      g.add(pad);

      // Stepped solid brass pocket-compass body (flush on velvet mat)
      const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.112, 0.014, 36), darkBrassMat);
      baseFoot.position.y = 0.013;
      g.add(baseFoot);

      const mainCase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.108, 0.022, 36), brassMat);
      mainCase.position.y = 0.031;
      g.add(mainCase);

      // Decorative raised bezel ring around the crystal glass
      const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.01, 14, 40), brassMat);
      bezelRing.rotation.x = Math.PI / 2;
      bezelRing.position.y = 0.043;
      g.add(bezelRing);

      // Subtle inner brass chapter ring
      const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.004, 10, 36), darkBrassMat);
      innerRim.rotation.x = Math.PI / 2;
      innerRim.position.y = 0.043;
      g.add(innerRim);

      // Pocket-watch crown stem & hanging pendant bail ring on the -Z edge
      const crownStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.026, 14), darkBrassMat);
      crownStem.rotation.x = Math.PI / 2;
      crownStem.position.set(0, 0.032, -0.118);
      g.add(crownStem);
      const bailRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0042, 10, 24), brassMat);
      bailRing.rotation.x = Math.PI / 2;
      bailRing.position.set(0, 0.032, -0.142);
      g.add(bailRing);

      // Hinged open antique brass pocket lid on the +X (back) edge with polished inner brass mirror
      const lidHinge = new THREE.Group();
      lidHinge.position.set(0.11, 0.042, 0);
      lidHinge.rotation.z = -1.92; // Open cleanly ~110 deg facing the player on the west (-X) side!
      const lidShell = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.11, 0.01, 36), brassMat);
      lidShell.position.set(-0.11, 0.005, 0);
      const lidTrim = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.005, 10, 36), darkBrassMat);
      lidTrim.rotation.x = Math.PI / 2;
      lidTrim.position.set(-0.11, 0.009, 0);
      const lidMirror = new THREE.Mesh(
        new THREE.CircleGeometry(0.095, 32),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, metalness: 0.92, roughness: 0.14 }),
      );
      lidMirror.rotation.x = Math.PI / 2;
      lidMirror.position.set(-0.11, -0.001, 0);
      lidHinge.add(lidShell, lidTrim, lidMirror);
      g.add(lidHinge);

      // Crisp 512x512 Vintage Engraved Brass Compass Rose Dial!
      const dialTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, 250);
        bg.addColorStop(0, '#fbf3dc');
        bg.addColorStop(0.74, '#e6d3a3');
        bg.addColorStop(1, '#b89452');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(cx, cy, 252, 0, Math.PI * 2);
        ctx.fill();

        // Outer & inner degree rings
        ctx.strokeStyle = '#3b240c';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, 238, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 212, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 132, 0, Math.PI * 2);
        ctx.stroke();

        // 36 degree graduation tick marks
        for (let i = 0; i < 36; i++) {
          const ang = (i / 36) * Math.PI * 2;
          const major = i % 9 === 0;
          const mid = i % 3 === 0;
          const r0 = major ? 204 : mid ? 214 : 224;
          const r1 = 236;
          ctx.lineWidth = major ? 5 : mid ? 3 : 2;
          ctx.strokeStyle = major ? '#7c2d12' : '#4a3114';
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          ctx.stroke();
        }

        // 8-point engraved compass rose star
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
          const len = i % 2 === 0 ? 128 : 92;
          const halfW = i % 2 === 0 ? 22 : 14;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(len, 0);
          ctx.lineTo(0, -halfW);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fillStyle = i === 0 ? '#991b1b' : '#3b240c';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(len, 0);
          ctx.lineTo(0, halfW);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fillStyle = '#c59b49';
          ctx.fill();
          ctx.restore();
        }

        // Crisp cardinal letters (N/E/S/W)
        ctx.font = 'bold 46px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#991b1b';
        ctx.fillText('N', cx, cy - 166);
        ctx.fillStyle = '#2c1808';
        ctx.fillText('S', cx, cy + 168);
        ctx.fillText('E', cx + 168, cy + 2);
        ctx.fillText('W', cx - 168, cy + 2);
      });
      const dialFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.095, 36),
        new THREE.MeshStandardMaterial({
          map: dialTex,
          emissiveMap: dialTex,
          emissive: new THREE.Color(0x523b18),
          emissiveIntensity: 0.34,
          roughness: 0.55,
        }),
      );
      dialFace.rotation.x = -Math.PI / 2;
      dialFace.position.y = 0.043;
      g.add(dialFace);

      // Precision balanced 3D Magnetic Needle (Sharp Crimson North pointer + Polished Gold South tail + Ruby center cap!)
      const needlePivot = new THREE.Group();
      needlePivot.position.set(0, 0.049, 0);
      const northShape = new THREE.Shape();
      northShape.moveTo(0, 0.084);
      northShape.lineTo(0.013, 0);
      northShape.lineTo(-0.013, 0);
      northShape.closePath();
      const northGeo = new THREE.ExtrudeGeometry(northShape, { depth: 0.004, bevelEnabled: false });
      northGeo.rotateX(-Math.PI / 2);
      const northNeedle = new THREE.Mesh(
        northGeo,
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xef4444,
          emissiveIntensity: 0.85,
          metalness: 0.35,
          roughness: 0.25,
        }),
      );
      const southShape = new THREE.Shape();
      southShape.moveTo(0, -0.078);
      southShape.lineTo(0.011, 0);
      southShape.lineTo(-0.011, 0);
      southShape.closePath();
      const southGeo = new THREE.ExtrudeGeometry(southShape, { depth: 0.004, bevelEnabled: false });
      southGeo.rotateX(-Math.PI / 2);
      const southNeedle = new THREE.Mesh(southGeo, brassMat);
      const centerCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.015, 0.011, 18),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, metalness: 0.9, roughness: 0.18 }),
      );
      centerCap.position.y = 0.003;
      const rubyDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0065, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0xff2a3c,
          emissive: 0xdc2626,
          emissiveIntensity: 1.1,
          roughness: 0.15,
        }),
      );
      rubyDot.position.y = 0.009;
      needlePivot.add(northNeedle, southNeedle, centerCap, rubyDot);
      g.add(needlePivot);

      // Subtle domed glass crystal covering dial & needle
      const crystal = new THREE.Mesh(
        new THREE.SphereGeometry(0.095, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.28),
        new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.2,
          roughness: 0.08,
          metalness: 0.25,
          depthWrite: false,
        }),
      );
      crystal.scale.set(1, 0.35, 1);
      crystal.position.y = 0.044;
      g.add(crystal);

      // Warm museum spotlight accent so player immediately spots the antique Brass Compass on the Floor 3 table
      const glow = new THREE.PointLight(0xf59e0b, 1.35, 2.8, 1.8);
      glow.position.set(-0.08, 0.34, 0);
      g.add(glow);

      const labelTex = makeCanvasTexture(384, 96, (ctx, w, h) => {
        ctx.fillStyle = 'rgba(12, 10, 8, 0.88)';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 22px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🧭 LA BÀN ĐỒNG TẦNG 3', w / 2, 36);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '18px Inter, sans-serif';
        ctx.fillText('Đang định vị Quỷ Mắt Đỏ...', w / 2, 70);
      });
      const labelSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: true }),
      );
      labelSprite.position.set(0.04, 0.36, 0);
      labelSprite.scale.set(0.54, 0.135, 1);
      g.add(labelSprite);
      refs.setCompass(needlePivot, labelSprite, labelTex);
      break;
    }

    case 'cursed_server': {
      // Grounded 1.16m Floor-Standing Server Rack Tower (bottom dead-flush at y = 0) with pulsing blood-red blade cores
      const steelDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.42 });
      const rackMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.65, roughness: 0.38 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.34 });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.38), steelDark);
      plinth.position.y = 0.03;
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.06, 0.34), rackMat);
      chassis.position.y = 0.59;
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.36), trimMat);
      topCap.position.y = 1.14;
      g.add(plinth, chassis, topCap);

      // Vertical brushed-steel corner rails
      for (const sx of [-0.205, 0.205]) {
        for (const sz of [-0.165, 0.165]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.06, 0.022), trimMat);
          rail.position.set(sx, 0.59, sz);
          g.add(rail);
        }
      }

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xff1e2e,
        emissive: 0xe11d48,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      // Front/back AND side glowing server blade indicators so tower reads unmistakably from any room angle
      for (const yBlade of [0.92, 0.72, 0.52]) {
        const bladeSlot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.352), steelDark);
        bladeSlot.position.y = yBlade;
        const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.042, 0.362), ledMat);
        ledBar.position.y = yBlade;
        g.add(bladeSlot, ledBar);
      }
      for (const ySide of [0.92, 0.72]) {
        const sideLed = new THREE.Mesh(new THREE.BoxGeometry(0.432, 0.036, 0.22), ledMat);
        sideLed.position.y = ySide;
        g.add(sideLed);
      }
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.045, 14), ledMat);
      beacon.position.y = 1.182;
      g.add(beacon);

      refs.cursedServerLeds.set(item.id, ledMat);
      break;
    }

    case 'monitor': {
      const casing = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.3, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 }),
      );
      g.add(casing);
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.12, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
      );
      stand.position.y = -0.19;
      const baseFoot = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.016, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.35, roughness: 0.5 }),
      );
      baseFoot.position.y = -0.242;
      g.add(stand, baseFoot);

      const screenTex = makeCanvasTexture(256, 160, (ctx, w, h) => {
        ctx.fillStyle = '#061926';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 14px monospace';
        ctx.fillText('VIETPRODEV MAIL [SEV-1]', 10, 24);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '11px monospace';
        ctx.fillText('> 02:14 PRODUCTION DOWN', 10, 52);
        ctx.fillText('> TICKET #SEV1 OPEN...', 10, 74);
        ctx.fillText('> [E] DOC EMAIL NOI BO', 10, 118);
      });
      const scrMat = new THREE.MeshStandardMaterial({
        map: screenTex,
        emissive: 0x0ea5e9,
        emissiveMap: screenTex,
        emissiveIntensity: 0.0, // Turns on once breaker is flipped!
        roughness: 0.25,
      });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), scrMat);
      scr.position.z = 0.022;
      g.add(scr);
      const scrBack = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), scrMat);
      scrBack.position.z = -0.022;
      scrBack.rotation.y = Math.PI;
      g.add(scrBack);
      refs.monitorMaterials.push(scrMat);
      break;
    }

    case 'phone':
    case 'clue_phone_ext': {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.07, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }),
      );
      g.add(base);
      const handset = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.045, 0.055),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      );
      handset.position.set(0, 0.055, -0.03);
      g.add(handset);
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: item.kind === 'clue_phone_ext' ? 0xf59e0b : 0xef4444,
        emissiveIntensity: item.kind === 'clue_phone_ext' ? 0.9 : 0,
      });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), ledMat);
      led.position.set(0.07, 0.045, 0.055);
      g.add(led);
      if (item.kind === 'phone') refs.setPhoneLed(ledMat);
      break;
    }

    case 'battery': {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.1, 10),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.45,
          metalness: 0.5,
          roughness: 0.35,
        }),
      );
      body.rotation.z = Math.PI / 2;
      g.add(body);
      break;
    }

    case 'badge': {
      const card = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.008, 0.16),
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.35,
          roughness: 0.4,
        }),
      );
      g.add(card);
      break;
    }

    case 'stash': {
      // Realistic Vietnamese office archival storage box (Hộp hồ sơ) sitting dead-flush at y = 0
      const boxBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.145, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x9c7a54, roughness: 0.85, metalness: 0.04 }),
      );
      boxBody.position.y = 0.0725;
      const boxLid = new THREE.Mesh(
        new THREE.BoxGeometry(0.296, 0.032, 0.236),
        new THREE.MeshStandardMaterial({ color: 0x866744, roughness: 0.82, metalness: 0.05 }),
      );
      boxLid.position.y = 0.15;
      const labelMat = new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        emissive: 0xd97706,
        emissiveIntensity: 0.22,
        roughness: 0.65,
      });
      const labelFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.048, 0.008), labelMat);
      labelFront.position.set(0, 0.075, 0.11);
      const labelBack = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.048, 0.008), labelMat);
      labelBack.position.set(0, 0.075, -0.11);
      const handleMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.9 });
      const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.072), handleMat);
      handleL.position.set(-0.14, 0.1, 0);
      const handleR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.072), handleMat);
      handleR.position.set(0.14, 0.1, 0);
      g.add(boxBody, boxLid, labelFront, labelBack, handleL, handleR);
      break;
    }

    case 'clue_clock': {
      const faceTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#e5e7eb';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, w * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 24px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let n = 1; n <= 12; n++) {
          const ang = (n / 12) * Math.PI * 2 - Math.PI / 2;
          ctx.fillText(String(n), w / 2 + Math.cos(ang) * 86, h / 2 + Math.sin(ang) * 86);
        }
      });
      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.04, 24),
        new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
      );
      casing.rotation.z = -Math.PI / 2;
      g.add(casing);

      const faceDisk = new THREE.Mesh(
        new THREE.CircleGeometry(0.225, 24),
        new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.55 }),
      );
      faceDisk.position.x = 0.024;
      faceDisk.rotation.y = Math.PI / 2;
      g.add(faceDisk);

      const hourPivot = new THREE.Group();
      hourPivot.position.x = 0.032;
      const hourHand = new THREE.Mesh(
        new THREE.BoxGeometry(0.01, 0.12, 0.018),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x7f1d1d, emissiveIntensity: 0.6 }),
      );
      hourHand.position.y = 0.055;
      hourPivot.add(hourHand);
      g.add(hourPivot);

      const minPivot = new THREE.Group();
      minPivot.position.x = 0.038;
      const minHand = new THREE.Mesh(
        new THREE.BoxGeometry(0.01, 0.17, 0.012),
        new THREE.MeshStandardMaterial({ color: 0x111827 }),
      );
      minHand.position.y = 0.08;
      minPivot.add(minHand);
      g.add(minPivot);

      refs.setClockHands(hourPivot, minPivot);
      break;
    }

    case 'clue_calendar': {
      const calTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(0, 0, w, 28);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('THANG 12', 26, 19);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(72, 76, 22, 0, Math.PI * 2);
        ctx.stroke();
      });
      const cal = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.22, 0.12),
        new THREE.MeshStandardMaterial({
          map: calTex,
          emissive: 0x331515,
          emissiveIntensity: 0.35,
          roughness: 0.6,
        }),
      );
      g.add(cal);
      break;
    }

    case 'clue_order': {
      const paper = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.008, 0.32),
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0x78350f,
          emissiveIntensity: 0.35,
          roughness: 0.8,
        }),
      );
      g.add(paper);
      break;
    }

    case 'letter': {
      const isDemon = item.id.includes('demon');
      const paperTex = makeCanvasTexture(256, 320, (ctx, w, h) => {
        ctx.fillStyle = isDemon ? '#f5e6d8' : '#fef3c7';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = isDemon ? '#991b1b' : '#b45309';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = isDemon ? '#7f1d1d' : '#1e293b';
        ctx.font = 'bold 20px serif';
        ctx.fillText(isDemon ? 'ĐỪNG LÊN TẦNG 3...' : 'VIETPRODEV · CA ĐÊM', 22, 48);
        ctx.fillStyle = isDemon ? '#991b1b' : '#334155';
        for (let row = 0; row < 7; row++) {
          ctx.fillRect(22, 76 + row * 28, w - 58 - ((row * 31) % 60), isDemon ? 6 : 4);
        }
        if (isDemon) {
          ctx.fillStyle = 'rgba(185, 28, 28, 0.55)';
          ctx.beginPath();
          ctx.arc(w - 56, h - 54, 28, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#b91c1c';
          ctx.beginPath();
          ctx.arc(w - 48, h - 46, 18, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      const sheet = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.012, 0.31),
        new THREE.MeshStandardMaterial({
          map: paperTex,
          emissive: isDemon ? 0x7f1d1d : 0x92400e,
          emissiveIntensity: 0.42,
          roughness: 0.78,
        }),
      );
      sheet.rotation.y = isDemon ? -0.18 : 0.14;
      g.add(sheet);
      break;
    }

    case 'talisman': {
      // Wooden lacquered altar box + floating glowing Vietnamese Golden Taoist Talisman!
      const pedestal = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.78, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.72, metalness: 0.12 }),
      );
      pedestal.position.y = -0.44;
      g.add(pedestal);

      const talTex = makeCanvasTexture(192, 384, (ctx, w, h) => {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#b91c1c';
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 6;
        // Traditional cinnabar talisman sigil strokes
        ctx.beginPath();
        ctx.moveTo(w / 2, 34);
        ctx.lineTo(w / 2, h - 34);
        ctx.moveTo(42, 76);
        ctx.lineTo(w - 42, 76);
        ctx.moveTo(34, 130);
        ctx.lineTo(w - 34, 130);
        ctx.moveTo(48, 186);
        ctx.bezierCurveTo(18, 224, w - 18, 232, w - 48, 272);
        ctx.moveTo(w - 48, 186);
        ctx.bezierCurveTo(w - 18, 224, 18, 232, 48, 272);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(w / 2, 102, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.font = 'bold 26px serif';
        ctx.textAlign = 'center';
        ctx.fillText('TRẤN QUỶ', w / 2, h - 46);
      });
      const talHolder = new THREE.Group();
      const talPlane = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.34, 0.014),
        new THREE.MeshStandardMaterial({
          map: talTex,
          emissive: 0xf59e0b,
          emissiveMap: talTex,
          emissiveIntensity: 0.95,
          roughness: 0.4,
        }),
      );
      talHolder.add(talPlane);
      talHolder.position.y = 0.22;
      g.add(talHolder);

      const talLight = new THREE.PointLight(0xfbbf24, 1.2, 3.6, 1.9);
      talLight.position.set(0, 0.28, 0.16);
      g.add(talLight);
      refs.setTalismanNode(talHolder);
      break;
    }

    case 'wc2_seal_altar': {
      // Mystic golden-crimson sealing rune circle in front of the WC 2 cracked mirror!
      const runeTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h / 2;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, 108, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 86, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 86, cy + Math.sin(ang) * 86);
          ctx.lineTo(cx + Math.cos(ang) * 108, cy + Math.sin(ang) * 108);
          ctx.stroke();
        }
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 28px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PHONG ẤN', cx, cy - 12);
        ctx.fillStyle = '#fca5a5';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('WC TẦNG 2', cx, cy + 20);
      });
      const ringMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.46, 0.46),
        new THREE.MeshBasicMaterial({
          map: runeTex,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      g.add(ringMesh);
      const sealLight = new THREE.PointLight(0xfbbf24, 0.25, 3.6, 1.7);
      sealLight.position.set(0, 0, 0.26);
      g.add(sealLight);
      refs.setSealAltar(ringMesh, sealLight);
      break;
    }

    case 'clue_server_log': {
      // Compact diagnostic rack log sheet taped cleanly onto the WC 3 wall beside the mirror!
      const logTex = makeCanvasTexture(192, 256, (ctx, w, h) => {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, 34);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 16px monospace';
        ctx.fillText('RACK LOG SEV-1', 16, 22);
        ctx.fillStyle = '#1e293b';
        ctx.font = '13px monospace';
        ctx.fillText('> NODE: F3-EXEC', 14, 68);
        ctx.fillText('> ERR: [ĐỌC E]', 14, 98);
        ctx.fillStyle = '#b91c1c';
        ctx.font = 'bold 14px monospace';
        ctx.fillText('ĐỪNG MỞ CỬA', 14, 152);
        ctx.fillText('KHI ĐẬP RẦM RẦM', 14, 176);
      });
      const noteMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.28, 0.015),
        new THREE.MeshStandardMaterial({
          map: logTex,
          emissive: 0x0891b2,
          emissiveIntensity: 0.48,
          roughness: 0.5,
        }),
      );
      g.add(noteMesh);
      break;
    }

    case 'keypad': {
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.26, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 }),
      );
      g.add(plate);
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 1.8,
      });
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.12), ledMat);
      screen.position.set(-0.005, 0.075, 0);
      g.add(screen);
      refs.setKeypadLed(ledMat);
      break;
    }

    case 'neighbor_jump':
    case 'escape_ladder': {
      // Photorealistic Vietnamese rooftop parapet vault spot: weathered wooden crate + stacked red bricks
      // tucked cleanly against VietProDev's real West concrete parapet (`X = 0.0`), zero cartoon neon signboards!
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.88, metalness: 0.05 });
      const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b331d, roughness: 0.92 });
      const crateBody = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.4, 0.68), woodMat);
      crateBody.position.set(0.24, -0.74, 0.0);
      crateBody.castShadow = true;
      crateBody.receiveShadow = true;
      g.add(crateBody);

      // Slatted crate side ribs for believable woodworking detail
      for (const rz of [-0.26, 0.0, 0.26]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.05), woodDarkMat);
        rib.position.set(0.24, -0.56, rz);
        g.add(rib);
      }

      // 2 stacked Vietnamese red clay bricks beside crate for realistic rooftop utility clutter
      const brickMat = new THREE.MeshStandardMaterial({ color: 0x9a3d28, roughness: 0.9 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.21), brickMat);
      b1.position.set(0.18, -0.9, 0.49);
      b1.rotation.y = 0.18;
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.21), brickMat);
      b2.position.set(0.22, -0.82, 0.46);
      b2.rotation.y = -0.22;
      g.add(b1, b2);

      // Damp folded work cloth draped over the concrete parapet cap (`Y = 11.01`) subtly marking the vault grip point
      const clothMat = new THREE.MeshStandardMaterial({
        color: 0xd6d3cb,
        roughness: 0.92,
        side: THREE.DoubleSide,
      });
      const clothTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.018, 0.42), clothMat);
      clothTop.position.set(-0.21, -0.11, 0.0);
      const clothDrop = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.38), clothMat);
      clothDrop.position.set(-0.11, -0.22, 0.02);
      g.add(clothTop, clothDrop);
      break;
    }
  }

  return g;
}

/**
 * Builds one floor of the real photo-textured VietProDev 3D building converted into
 * atmospheric horror PBR lighting + interactive gameplay doors, hiding lockers, clues,
 * scare props, flickering fluorescents, and rooftop chase obstacles.
 */
export async function buildHorrorFloor(
  tourManifest: TourManifest,
  floor: HorrorFloor,
  maxAnisotropy: number,
  assets: HorrorAssetManager,
): Promise<HorrorBuiltFloor> {
  const slug = HORROR_FLOOR_SLUGS[floor];
  const tourFloorSpec: TourFloorSpec | undefined = tourManifest.floors.find((f) => f.id === slug);
  if (!tourFloorSpec) {
    throw new Error(`Không tìm thấy dữ liệu tầng ${slug} trong /tour/manifest.json`);
  }

  // 1. Reuse the EXACT real building geometry & real photo textures (suppressing static open tour leaves & single-floor stair backdrops)!
  const excludeMeshIdPrefixes = HORROR_EXCLUDED_TOUR_MESH_PREFIXES[floor];
  const builtTour = await buildFloorGroup(
    tourFloorSpec,
    maxAnisotropy,
    undefined,
    excludeMeshIdPrefixes ? { excludeMeshIdPrefixes } : undefined,
  );
  convertTourMaterialsToHorrorPbr(builtTour.group);

  const floorY = HORROR_FLOOR_ELEVATION[floor];
  const layout = HORROR_FLOORS[floor];
  const overlayGroup = new THREE.Group();
  overlayGroup.name = `horror_overlay_f${floor}`;

  const ceilingLights: THREE.PointLight[] = [];
  const fluorescentEmissives: THREE.MeshStandardMaterial[] = [];
  const doors: HorrorDoorRig[] = [];
  const propNodes = new Map<string, THREE.Object3D>();
  const monitorMaterials: THREE.MeshStandardMaterial[] = [];
  const cursedServerLeds = new Map<string, THREE.MeshStandardMaterial>();
  const portraitMats = new Map<string, THREE.MeshStandardMaterial>();
  const mirrorOverlays = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>();

  let compassNeedle: THREE.Object3D | undefined;
  let compassLabelSprite: THREE.Sprite | undefined;
  let compassLabelTex: THREE.CanvasTexture | undefined;
  let clockHourHand: THREE.Object3D | undefined;
  let clockMinuteHand: THREE.Object3D | undefined;
  let decorClockHand: THREE.Object3D | undefined;
  let breakerLever: THREE.Object3D | undefined;
  let breakerLedMat: THREE.MeshStandardMaterial | undefined;
  let keypadLedMat: THREE.MeshStandardMaterial | undefined;
  let phoneLedMat: THREE.MeshStandardMaterial | undefined;
  let portraitMat: THREE.MeshStandardMaterial | undefined;
  let swivelChairSeat: THREE.Object3D | undefined;
  let mirrorGhostMesh: THREE.Object3D | undefined;
  let frostedShadowMesh: THREE.Object3D | undefined;
  let underDeskEyes: THREE.Object3D | undefined;
  let sealAltarRing: THREE.Object3D | undefined;
  let sealAltarLight: THREE.PointLight | undefined;
  let talismanNode: THREE.Object3D | undefined;
  let roofRainLines: THREE.LineSegments | undefined;
  let roofDoorPoundLight: THREE.PointLight | undefined;
  let roofLightningLight: THREE.DirectionalLight | undefined;
  let roofNeighborWave: ((nowMs: number) => void) | undefined;
  let roofClothesGroup: THREE.Object3D | undefined;

  // 2. Ceiling fluorescent lights (capped at 3 dynamic lights per floor for 60 FPS per Section 11.2)
  if (floor <= 3) {
    const lightPositions: Array<[number, number]> =
      floor === 1
        ? [
            [2.5, 12.2],
            [2.5, 8.8],
            [2.2, 2.3],
          ]
        : floor === 2
          ? [
              [0.7, 6.2],
              [2.4, 2.2],
              [2.4, 11.8],
            ]
          : [
              [0.7, 7.6],
              [2.8, 9.0],
              [2.4, 13.4],
            ];

    for (const [lx, lz] of lightPositions) {
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0xd4e2f4,
        emissive: 0x89b6ea,
        emissiveIntensity: floor === 1 ? 0.0 : 0.68,
        roughness: 0.34,
      });
      const tube = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 1.15), tubeMat);
      tube.position.set(lx, floorY + 3.12, lz);
      overlayGroup.add(tube);
      fluorescentEmissives.push(tubeMat);

      const pt = new THREE.PointLight(0xb4cef0, floor === 1 ? 0.0 : 1.1, 9.0, 1.85);
      pt.position.set(lx, floorY + 2.9, lz);
      overlayGroup.add(pt);
      ceilingLights.push(pt);
    }

    // Always-lit green EXIT signs guiding toward stairs (Section 11.2)
    overlayGroup.add(createExitSignMesh(1.3, floorY + 2.45, 6.5, -Math.PI / 2));
  }

  // 3. Interactive gameplay doors (every room door operable + boltable!)
  for (const doorDef of layout.doors) {
    const initiallyLocked =
      doorDef.lockKind === 'permanent' ||
      doorDef.lockKind === 'stair_key' ||
      doorDef.lockKind === 'floor2_keypad' ||
      doorDef.lockKind === 'rooftop_keypad' ||
      doorDef.lockKind === 'rooftop_breakers';
    const initiallyOpen = Boolean(doorDef.startsOpen) && !initiallyLocked;
    let pivot: THREE.Group;
    let shutterBody: THREE.Group | undefined;
    let shutterLockMesh: THREE.Mesh | undefined;
    let boltBarMesh: THREE.Mesh | undefined;
    let boltLedMat: THREE.MeshStandardMaterial | undefined;

    if (doorDef.tourDoorIds && doorDef.tourDoorIds.length > 0) {
      pivot = new THREE.Group();
      pivot.name = `linked_door_${doorDef.id}`;
      for (const tid of doorDef.tourDoorIds) {
        const td = builtTour.animatedDoors.find((d) => d.id === tid);
        if (td) {
          td.override = initiallyOpen ? 'open' : 'closed';
          td.currentAngle = initiallyOpen ? doorDef.openAngle : doorDef.closedAngle;
          td.targetAngle = td.currentAngle;
          applyDoorPivotRotation(td);
        }
      }
      if (doorDef.boltable) {
        // Exterior brushed-steel slide bolt indicator mounted flush on the inox doorway latch jamb
        boltLedMat = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          emissive: 0x0f172a,
          emissiveIntensity: 0.25,
          metalness: 0.85,
          roughness: 0.24,
        });
        boltBarMesh = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.26), boltLedMat);
        boltBarMesh.position.set(doorDef.x - 0.035, floorY + 0.96, doorDef.minZ + 0.14);
        overlayGroup.add(boltBarMesh);
      }
    } else {
      const builtLeaf = createDoorLeafMesh(doorDef);
      pivot = builtLeaf.pivot;
      shutterBody = builtLeaf.shutterBody;
      shutterLockMesh = builtLeaf.shutterLockMesh;
      boltBarMesh = builtLeaf.boltBarMesh;
      boltLedMat = builtLeaf.boltLedMat;
      overlayGroup.add(pivot);
    }

    const rig: HorrorDoorRig = {
      def: doorDef,
      pivot,
      shutterBody,
      shutterLockMesh,
      currentAngle: initiallyOpen ? doorDef.openAngle : doorDef.closedAngle,
      targetAngle: initiallyOpen ? doorDef.openAngle : doorDef.closedAngle,
      open: initiallyOpen,
      locked: initiallyLocked,
      bolted: false,
      poundingUntilMs: 0,
      boltBarMesh,
      boltLedMat,
      tourDoorIds: doorDef.tourDoorIds,
    };
    if (!doorDef.tourDoorIds?.length) {
      applyHorrorDoorRigTransform(rig, 0);
    }
    doors.push(rig);
  }

  // 4. Hiding lockers
  for (const spot of layout.hideSpots) {
    if (spot.kind === 'locker' && spot.id !== 'hide_f3_locker_gray') {
      const locker = createLockerProp(spot, floorY);
      overlayGroup.add(locker);
      propNodes.set(spot.id, locker);
    }
  }

  // 5. Interactive props (flashlight, breaker, compass, cursed servers, monitors, stashes, clues, keypad, escape ladder)
  for (const item of layout.interactables) {
    const node = createInteractableProp(item, floorY, {
      monitorMaterials,
      cursedServerLeds,
      setCompass: (needle, sprite, tex) => {
        compassNeedle = needle;
        compassLabelSprite = sprite;
        compassLabelTex = tex;
      },
      setClockHands: (h, m) => {
        clockHourHand = h;
        clockMinuteHand = m;
      },
      setBreaker: (lever, led) => {
        breakerLever = lever;
        breakerLedMat = led;
      },
      setKeypadLed: (led) => {
        keypadLedMat = led;
      },
      setPhoneLed: (led) => {
        phoneLedMat = led;
      },
      setSealAltar: (ring, light) => {
        sealAltarRing = ring;
        sealAltarLight = light;
      },
      setTalismanNode: (tNode) => {
        talismanNode = tNode;
      },
    });
    overlayGroup.add(node);
    propNodes.set(item.id, node);
  }

  // 5b. Framed Jumpscare Portraits across Floors 1, 2, 3 (start normal -> flash haunted Red-Eyed Demon photo!)
  const floorPortraits = HORROR_PORTRAITS.filter((p) => p.floor === floor);
  if (floorPortraits.length > 0) {
    const normalTex = await assets.loadTexture('/horror/textures/portrait-normal.webp');
    for (const pDef of floorPortraits) {
      const pMat = new THREE.MeshStandardMaterial({
        map: normalTex,
        roughness: 0.45,
        metalness: 0.06,
      });
      const group = new THREE.Group();
      group.position.set(pDef.x, floorY + pDef.yOffset, pDef.z);
      group.rotation.y = pDef.rotY;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(pDef.width + 0.08, pDef.height + 0.08, 0.045),
        new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.72 }),
      );
      const photo = new THREE.Mesh(new THREE.PlaneGeometry(pDef.width, pDef.height), pMat);
      photo.position.z = 0.026;
      group.add(frame, photo);
      overlayGroup.add(group);
      portraitMats.set(pDef.id, pMat);
      if (!portraitMat) portraitMat = pMat;
    }
  }

  // 5c. Mirror scares now spawn the REAL 3D Vietnamese Red-Eyed Ghost physically behind the player's back
  //     so Three.js live planar Reflector mirrors reflect the actual 3D entity (ZERO 2D image overlays pasted on glass!).

  // 6. Floor-specific scare props (Section 10.2)
  if (floor === 1) {
    // Decorative wall clock in SIED lounge (well clear of portrait_f1_hall at z=9.6!)
    const dc = new THREE.Group();
    dc.position.set(0.08, floorY + 2.18, 8.42);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.04, 18),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.6 }),
    );
    body.rotation.z = -Math.PI / 2;
    dc.add(body);
    const handPivot = new THREE.Group();
    handPivot.position.x = 0.03;
    const hMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.01, 0.14, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x111827 }),
    );
    hMesh.position.y = 0.06;
    handPivot.add(hMesh);
    dc.add(handPivot);
    decorClockHand = handPivot;
    overlayGroup.add(dc);

    // Pair of pale glowing eyes under meeting table for `under_desk_eyes` scare
    const eyes = new THREE.Group();
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eyeL.position.set(-0.045, 0, 0);
    eyeR.position.set(0.045, 0, 0);
    eyes.add(eyeL, eyeR);
    eyes.position.set(2.45, floorY + 0.38, 8.9);
    eyes.visible = false;
    underDeskEyes = eyes;
    overlayGroup.add(eyes);
  }

  if (floor === 2) {
    // Ghostly dark silhouette behind frosted glass door of empty room
    const shadow = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24, 1.15, 4, 8),
      new THREE.MeshBasicMaterial({ color: 0x05070c, transparent: true, opacity: 0.72 }),
    );
    shadow.position.set(0.65, floorY + 0.95, 3.82);
    shadow.visible = false;
    frostedShadowMesh = shadow;
    overlayGroup.add(shadow);

    // Live WC 2 mirror now reflects the real 3D Vietnamese Ghost clone standing behind player (no capsule placeholder)

    // Coat draped on back of chair (looks like a hunched figure from afar)
    const coatChair = new THREE.Group();
    const cMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    const coatBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.05, 10), cMat);
    coatBody.position.y = 0.72;
    const collar = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), cMat);
    collar.position.y = 1.32;
    coatChair.add(coatBody, collar);
    coatChair.position.set(3.8, floorY, 1.1);
    overlayGroup.add(coatChair);
  }

  if (floor === 3) {
    // Swivel chair whose seat silently rotates toward the player when looked away!
    const chair = new THREE.Group();
    chair.position.set(1.55, floorY, 12.6);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.44, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.5 }),
    );
    base.position.y = 0.22;
    chair.add(base);
    const seat = new THREE.Group();
    seat.position.y = 0.48;
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.08, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }),
    );
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.58, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }),
    );
    back.position.set(0, 0.32, -0.2);
    seat.add(cushion, back);
    chair.add(seat);
    swivelChairSeat = seat;
    overlayGroup.add(chair);
  }

  if (floor === 4) {
    // 100% FAITHFUL TO ORIGINAL 3D ROOFTOP MODEL (`san-thuong-chinh`):
    // Zero artificial tanks/pipes/floating street houses! Instead, dress the user's REAL adjacent
    // West Neighbor townhouse (`nb_w1`, X=-5.18..-0.18, Y=10.12, Z=0..15.60) & real KDC Phú Gia 2 street!
    const yN = 10.12; // Exact elevation of `nb_w1_body` top tile slab from build_santhuong.py

    // 1. Stormy night moonlight + atmospheric twilight bounce + real south penthouse bulkhead lamp glow
    const moon = new THREE.DirectionalLight(0x9ac2f4, 1.12);
    moon.position.set(-7, 26, 16);
    overlayGroup.add(moon);
    const roofRim = new THREE.HemisphereLight(0x4c6ea2, 0x162235, 0.74);
    overlayGroup.add(roofRim);

    const bulkheadLight = new THREE.PointLight(0xd6e8ff, 0.95, 7.6, 1.75);
    bulkheadLight.position.set(2.16, floorY + 1.28, 7.46);
    overlayGroup.add(bulkheadLight);

    // Permanently attached dynamic lights (intensity modulated in engine.ts -> ZERO shader recompile stall!)
    roofDoorPoundLight = new THREE.PointLight(0xff2233, 0, 5.8, 1.65);
    roofDoorPoundLight.position.set(0.95, floorY + 1.05, 4.92);
    overlayGroup.add(roofDoorPoundLight);

    roofLightningLight = new THREE.DirectionalLight(0xcfe5ff, 0);
    roofLightningLight.position.set(-14, 34, 8);
    overlayGroup.add(roofLightningLight);

    // 2. HYPER-REALISTIC VIETNAMESE NEIGHBOR'S ROOFTOP (`nb_w1`, right across VietProDev's West parapet!)
    const nbGroup = new THREE.Group();
    nbGroup.name = 'realistic_neighbor_nb_w1';

    // Procedural rain-weathered Vietnamese concrete stucco texture (zero flat untextured grey boxes!)
    const stuccoTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#9ea8b4');
      grad.addColorStop(0.16, '#bac3ce');
      grad.addColorStop(0.84, '#b2bcc7');
      grad.addColorStop(1, '#7c8591');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Fine stucco grain & vertical rainwater streaks
      for (let i = 0; i < 420; i++) {
        const gx = (i * 53) % w;
        const gy = (i * 97) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(20,30,44,0.05)';
        ctx.fillRect(gx, gy, 3, 3);
      }
      for (let s = 0; s < 18; s++) {
        const sx = (s * 43 + 11) % w;
        const sg = ctx.createLinearGradient(0, 0, 0, 75 + (s % 5) * 18);
        sg.addColorStop(0, 'rgba(38,48,62,0.22)');
        sg.addColorStop(1, 'rgba(38,48,62,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(sx, 0, 4 + (s % 4), 120);
      }
    });
    stuccoTex.wrapS = THREE.RepeatWrapping;
    stuccoTex.wrapT = THREE.RepeatWrapping;

    const plasterMat = new THREE.MeshStandardMaterial({
      map: stuccoTex,
      color: 0xd0d7df,
      roughness: 0.86,
      metalness: 0.04,
    });
    const parapetCapMat = new THREE.MeshStandardMaterial({ color: 0x8e97a3, roughness: 0.82 });
    const xingfaMat = new THREE.MeshStandardMaterial({ color: 0x22272f, roughness: 0.42, metalness: 0.65 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.72 });
    const inoxMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.85 });

    // 2a. Neighbor's East & West rooftop parapets (authentic double-wall Biên Hòa townhouse seam!)
    const nbParapEast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 8.22), plasterMat);
    nbParapEast.position.set(-0.25, yN + 0.35, 11.31);
    nbParapEast.receiveShadow = true;
    const nbParapEastCap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 8.24), parapetCapMat);
    nbParapEastCap.position.set(-0.25, yN + 0.725, 11.31);
    const nbParapWest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 3.82), plasterMat);
    nbParapWest.position.set(-5.11, yN + 0.41, 13.51);
    const nbParapWestCap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 3.84), parapetCapMat);
    nbParapWestCap.position.set(-5.11, yN + 0.845, 13.51);
    nbGroup.add(nbParapEast, nbParapEastCap, nbParapWest, nbParapWestCap);

    // 2b. Warmly Lit Frosted Stairwell Window on `nb_w1_tum` East Wall (`X = -0.71, Z = 5.65`)
    // Immediately visible the second the player exits VietProDev's inox door!
    const stairWinTex = makeCanvasTexture(256, 192, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#fef3c7');
      grad.addColorStop(0.55, '#f6be58');
      grad.addColorStop(1, '#c97822');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Horizontal frosted glass louver slats + soft interior shadow
      ctx.fillStyle = 'rgba(72, 42, 16, 0.22)';
      for (let y = 14; y < h; y += 22) {
        ctx.fillRect(0, y, w, 4);
      }
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(w * 0.5 - 4, 0, 8, h);
    });
    const stairWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 1.18), xingfaMat);
    stairWinFrame.position.set(-0.71, yN + 1.06, 5.65);
    const stairWinGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.78),
      new THREE.MeshStandardMaterial({
        map: stairWinTex,
        emissive: 0xf59e0b,
        emissiveMap: stairWinTex,
        emissiveIntensity: 1.45,
        roughness: 0.25,
      }),
    );
    stairWinGlass.position.set(-0.665, yN + 1.06, 5.65);
    stairWinGlass.rotation.y = Math.PI / 2;
    nbGroup.add(stairWinFrame, stairWinGlass);
    // Horizontal stainless security bars (`song sắt`) across stair window
    for (let bi = 0; bi < 4; bi++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.12, 6), inoxMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(-0.652, yN + 0.78 + bi * 0.19, 5.65);
      nbGroup.add(bar);
    }
    const stairWinSpill = new THREE.PointLight(0xfbbf24, 1.15, 6.2, 1.7);
    stairWinSpill.position.set(-0.42, yN + 1.08, 5.65);
    nbGroup.add(stairWinSpill);

    // 2c. Neighbor Rooftop Extended Veranda Room (`Phòng tum sân thượng nhà hàng xóm`)
    // Placed cleanly at `X = -5.16..-3.34, Z = 7.20..11.62` (100% CLEAR of real `nb_w1_ac_0/1`!)
    const roomBackWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.32, 4.44), plasterMat);
    roomBackWall.position.set(-5.09, yN + 1.16, 9.41);
    const roomSouthWall = new THREE.Mesh(new THREE.BoxGeometry(1.82, 2.32, 0.14), plasterMat);
    roomSouthWall.position.set(-4.25, yN + 1.16, 11.55);
    const roomNorthWall = new THREE.Mesh(new THREE.BoxGeometry(1.82, 2.32, 0.14), plasterMat);
    roomNorthWall.position.set(-4.25, yN + 1.16, 7.27);
    const roomRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.14, 4.58), parapetCapMat);
    roomRoofSlab.position.set(-4.25, yN + 2.35, 9.41);
    // East front facade piers + header lintel framing the big Xingfa sliding glass balcony door (`Z=8.35..11.15`)
    const eastPierN = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.32, 1.12), plasterMat);
    eastPierN.position.set(-3.41, yN + 1.16, 7.78);
    const eastPierS = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.32, 0.46), plasterMat);
    eastPierS.position.set(-3.41, yN + 1.16, 11.39);
    const eastLintel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 2.86), plasterMat);
    eastLintel.position.set(-3.41, yN + 2.17, 9.75);
    nbGroup.add(roomBackWall, roomSouthWall, roomNorthWall, roomRoofSlab, eastPierN, eastPierS, eastLintel);

    // Warm household interior visible RIGHT THROUGH the open sliding glass door!
    const warmWallMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0x925518,
      emissiveIntensity: 0.65,
      roughness: 0.78,
    });
    const innerBack = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.2), warmWallMat);
    innerBack.position.set(-5.0, yN + 1.12, 9.41);
    innerBack.rotation.y = Math.PI / 2;
    const innerSouth = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 2.2), warmWallMat);
    innerSouth.position.set(-4.2, yN + 1.12, 11.46);
    innerSouth.rotation.y = Math.PI;
    const innerNorth = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 2.2), warmWallMat);
    innerNorth.position.set(-4.2, yN + 1.12, 7.36);
    const innerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(1.68, 4.18),
      new THREE.MeshStandardMaterial({
        color: 0xd6b88d,
        emissive: 0x5c3a14,
        emissiveIntensity: 0.35,
        roughness: 0.65,
      }),
    );
    innerFloor.rotation.x = -Math.PI / 2;
    innerFloor.position.set(-4.2, yN + 0.025, 9.41);
    // Warm ceiling fluorescent tube + wooden wall cabinet inside the room
    const innerCeilingLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.05, 1.35),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfde68a,
        emissiveIntensity: 2.5,
      }),
    );
    innerCeilingLamp.position.set(-4.15, yN + 2.24, 9.8);
    const innerCabinet = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.95, 1.45),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.72 }),
    );
    innerCabinet.position.set(-4.78, yN + 0.49, 9.2);
    nbGroup.add(innerBack, innerSouth, innerNorth, innerFloor, innerCeilingLamp, innerCabinet);

    // Xingfa Black-Aluminum Sliding Glass Balcony Door (`Z = 8.35..11.15, Y = yN + 0.02..2.02`)
    const trackTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 2.82), xingfaMat);
    trackTop.position.set(-3.39, yN + 2.0, 9.75);
    const trackBot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 2.82), xingfaMat);
    trackBot.position.set(-3.39, yN + 0.02, 9.75);
    nbGroup.add(trackTop, trackBot);

    const glassPaneMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    // Left fixed glass panel (`Z = 8.36..9.74`)
    const fixedGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 1.9), glassPaneMat);
    fixedGlass.position.set(-3.4, yN + 1.01, 9.05);
    fixedGlass.rotation.y = Math.PI / 2;
    const fixedStileL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.96, 0.055), xingfaMat);
    fixedStileL.position.set(-3.4, yN + 1.01, 8.38);
    const fixedStileR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.96, 0.055), xingfaMat);
    fixedStileR.position.set(-3.4, yN + 1.01, 9.72);
    // Soft translucent sheer white curtain visible inside the fixed glass panel
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xfef9ee,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.65,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.86), curtainMat);
    curtain.position.set(-3.48, yN + 1.02, 8.98);
    curtain.rotation.y = Math.PI / 2;
    nbGroup.add(fixedGlass, fixedStileL, fixedStileR, curtain);

    // Right sliding glass leaf slid HALF-OPEN (`Z = 8.90..10.16`), leaving warm open doorway (`Z = 10.16..11.15`)!
    const slideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.88), glassPaneMat);
    slideGlass.position.set(-3.35, yN + 1.01, 9.53);
    slideGlass.rotation.y = Math.PI / 2;
    const slideStileN = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.94, 0.055), xingfaMat);
    slideStileN.position.set(-3.35, yN + 1.01, 8.92);
    const slideStileS = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.94, 0.055), xingfaMat);
    slideStileS.position.set(-3.35, yN + 1.01, 10.14);
    const slideHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.025), inoxMat);
    slideHandle.position.set(-3.31, yN + 0.98, 10.09);
    nbGroup.add(slideGlass, slideStileN, slideStileS, slideHandle);

    // 2d. Architectural Sloped Porch Eave Awning (`mái hiên tôn sáng khung sắt hộp`, compact 1.1m overhang
    // leaving `X = -2.22..-0.18` WIDE OPEN SKY TILED TERRACE for clean rooftop leap landing!)
    const awningMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.36,
      metalness: 0.38,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
    });
    const awningRoof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.03, 4.74), awningMat);
    awningRoof.position.set(-2.82, yN + 2.34, 9.52);
    awningRoof.rotation.z = -0.15;
    nbGroup.add(awningRoof);

    // Slim galvanized steel eave brackets & posts tucked neatly at `X = -2.26`
    for (const pz of [7.35, 9.55, 11.76]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.048, 2.24, 0.048), steelMat);
      post.position.set(-2.26, yN + 1.12, pz);
      nbGroup.add(post);
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.036, 0.036), steelMat);
      rafter.position.set(-2.82, yN + 2.3, pz);
      rafter.rotation.z = -0.15;
      nbGroup.add(rafter);
    }
    const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.052, 4.48), steelMat);
    frontBeam.position.set(-2.26, yN + 2.22, 9.56);
    nbGroup.add(frontBeam);

    // 2e. Warm Wall Porch Sconce + Main Golden Rescue Light bathing neighbor terrace & parapet gap!
    const sconceBase = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), xingfaMat);
    sconceBase.position.set(-3.31, yN + 2.12, 10.62);
    const sconceBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xffc864,
        emissiveIntensity: 3.0,
      }),
    );
    sconceBulb.position.set(-3.24, yN + 2.1, 10.62);
    nbGroup.add(sconceBase, sconceBulb);

    const porchLight = new THREE.PointLight(0xffcb74, 4.1, 16.0, 1.35);
    porchLight.position.set(-2.35, yN + 1.98, 10.55);
    nbGroup.add(porchLight);

    // 2f. REAL SCULPTED RIGGED 3D HUMAN NEIGHBOR (`/horror/models/teammate-2.glb`) standing in the open doorway!
    const neighborAsset = await assets.loadMonster('/horror/models/teammate-2.glb', 1.72);
    if (neighborAsset) {
      const neighborRoot = new THREE.Group();
      neighborRoot.position.set(-3.04, yN, 10.62);
      // Quaternius GLB faces +Z -> rotate +PI/2 so neighbor faces EAST (+X) directly toward VietProDev's parapet!
      neighborRoot.rotation.y = Math.PI / 2;
      neighborAsset.scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std && 'roughness' in std) {
            std.color.multiplyScalar(0.92);
            std.roughness = Math.max(0.55, std.roughness ?? 0.72);
          }
        }
      });
      neighborRoot.add(neighborAsset.scene);
      neighborRoot.updateMatrixWorld(true);

      // Bind real shoulder/elbow bones cleanly so the neighbor waves urgently & holds a glowing phone/flashlight!
      const rootWorldQ = new THREE.Quaternion();
      neighborRoot.getWorldQuaternion(rootWorldQ);
      const rootWorldQInv = rootWorldQ.clone().invert();
      const bindBone = (bone: THREE.Bone | null) => {
        if (!bone || !bone.parent) return null;
        const pW = new THREE.Quaternion();
        bone.parent.getWorldQuaternion(pW);
        const pRel = rootWorldQInv.clone().multiply(pW);
        return { bone, restQ: bone.quaternion.clone(), pRel, pRelInv: pRel.clone().invert() };
      };
      let bUpperL: THREE.Bone | null = null;
      let bLowerL: THREE.Bone | null = null;
      let bUpperR: THREE.Bone | null = null;
      let bLowerR: THREE.Bone | null = null;
      neighborAsset.scene.traverse((obj) => {
        if (!(obj as THREE.Bone).isBone) return;
        const b = obj as THREE.Bone;
        const k = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (k === 'upperarml') bUpperL = b;
        else if (k === 'lowerarml') bLowerL = b;
        else if (k === 'upperarmr') bUpperR = b;
        else if (k === 'lowerarmr') bLowerR = b;
      });
      const upperL = bindBone(bUpperL);
      const lowerL = bindBone(bLowerL);
      const upperR = bindBone(bUpperR);
      const lowerR = bindBone(bLowerR);

      const tmpQ1 = new THREE.Quaternion();
      const tmpQ2 = new THREE.Quaternion();
      const tmpQ3 = new THREE.Quaternion();
      const axX = new THREE.Vector3(1, 0, 0);
      const axZ = new THREE.Vector3(0, 0, 1);
      const poseBone = (
        bb: {
          bone: THREE.Bone;
          restQ: THREE.Quaternion;
          pRel: THREE.Quaternion;
          pRelInv: THREE.Quaternion;
        } | null,
        rx: number,
        rz: number,
      ) => {
        if (!bb) return;
        tmpQ1.identity();
        if (rx !== 0) {
          tmpQ2.setFromAxisAngle(axX, rx);
          tmpQ1.premultiply(tmpQ2);
        }
        if (rz !== 0) {
          tmpQ2.setFromAxisAngle(axZ, rz);
          tmpQ1.premultiply(tmpQ2);
        }
        tmpQ3.copy(bb.pRelInv).multiply(tmpQ1).multiply(bb.pRel).multiply(bb.restQ);
        bb.bone.quaternion.copy(tmpQ3);
      };

      // Left arm lowered naturally beside torso; right arm raised UP & OUTWARD waving cleanly (never crossing chin!)
      poseBone(upperL, 0.14, -1.26);
      poseBone(lowerL, -0.22, 0.08);
      poseBone(upperR, -0.18, -0.82);
      poseBone(lowerR, -0.16, -0.45);

      roofNeighborWave = (nowMs: number) => {
        const w = Math.sin(nowMs * 0.0085);
        poseBone(upperR, -0.18 + w * 0.08, -0.82 + w * 0.2);
        poseBone(lowerR, -0.16, -0.45 + w * 0.32);
      };

      nbGroup.add(neighborRoot);
    }

    // 2g. Authentic Vietnamese Rooftop Props on `nb_w1` Terrace (Laundry Rack, Folding Table + Stools, Planters)
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-2.25, yN, 13.35);
    for (const rx of [-0.72, 0.72]) {
      const legA = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.38, 8), inoxMat);
      legA.position.set(rx, 0.68, -0.18);
      legA.rotation.x = 0.22;
      const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.38, 8), inoxMat);
      legB.position.set(rx, 0.68, 0.18);
      legB.rotation.x = -0.22;
      rackGroup.add(legA, legB);
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.56, 8), inoxMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, 1.32, 0);
    rackGroup.add(topBar);

    const clothesPivot = new THREE.Group();
    clothesPivot.position.set(0, 1.31, 0);
    const garmentSpecs: Array<[number, number, number, number]> = [
      [-0.46, 0.32, 0.56, 0xe2e8f0],
      [-0.12, 0.34, 0.62, 0x334155],
      [0.24, 0.28, 0.5, 0x94a3b8],
      [0.52, 0.22, 0.44, 0x7c2d12],
    ];
    for (const [gx, gw, gh, gcol] of garmentSpecs) {
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(gw, gh, 0.035),
        new THREE.MeshStandardMaterial({ color: gcol, roughness: 0.9 }),
      );
      cloth.position.set(gx, -gh * 0.5 - 0.02, 0);
      clothesPivot.add(cloth);
    }
    rackGroup.add(clothesPivot);
    roofClothesGroup = clothesPivot;
    nbGroup.add(rackGroup);

    // Folding table + 2 Vietnamese plastic stools tucked cleanly under veranda eave (`-2.68, yN, 8.45`)
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.03, 16), inoxMat);
    tableTop.position.set(-2.68, yN + 0.62, 8.45);
    const tableStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8), steelMat);
    tableStem.position.set(-2.68, yN + 0.31, 8.45);
    const thermos = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.4, metalness: 0.3 }),
    );
    thermos.position.set(-2.62, yN + 0.75, 8.42);
    nbGroup.add(tableTop, tableStem, thermos);

    const stoolMatBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.62 });
    const stoolSpots: Array<[number, number]> = [
      [-2.24, 8.32],
      [-2.96, 8.85],
    ];
    for (const [sx, sz] of stoolSpots) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.42, 10), stoolMatBlue);
      stool.position.set(sx, yN + 0.21, sz);
      nbGroup.add(stool);
    }

    // 3 Terracotta Rooftop Planters with lush dark shrubs on `nb_w1`
    const potMat = new THREE.MeshStandardMaterial({ color: 0x9a482d, roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1f3a26, roughness: 0.88 });
    const planterSpots: Array<[number, number, number]> = [
      [-0.78, 14.55, 1.05],
      [-4.42, 14.35, 1.15],
      [-0.74, 7.95, 0.88],
    ];
    for (const [px, pz, scale] of planterSpots) {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24 * scale, 0.16 * scale, 0.32 * scale, 12),
        potMat,
      );
      pot.position.set(px, yN + 0.16 * scale, pz);
      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36 * scale, 1), leafMat);
      foliage.position.set(px, yN + 0.54 * scale, pz);
      foliage.scale.set(1.0, 1.25, 1.0);
      nbGroup.add(pot, foliage);
    }

    // 2h. Living 2:30 AM KDC Phú Gia 2 Night Streetlamps (mounted on user's REAL `street_pole_0/1/2`!)
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
    for (const poleX of [-10.5, 5.6, 18.5]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.52), xingfaMat);
      head.position.set(poleX, 9.05, 19.22);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.36), lampGlowMat);
      lens.position.set(poleX, 8.98, 19.24);
      nbGroup.add(head, lens);
    }
    const streetLampLight = new THREE.PointLight(0xffbe5c, 3.0, 22, 1.5);
    streetLampLight.position.set(5.6, 8.65, 19.4);
    nbGroup.add(streetLampLight);

    // Subtle late-night lit household windows on real opposite townhouses (`opp_2..5`, Z=30.16) & `nb_e1`
    const dimWarmWin = new THREE.MeshBasicMaterial({ color: 0xd89f4e });
    const dimCoolWin = new THREE.MeshBasicMaterial({ color: 0x6f8fb0 });
    const oppWins: Array<[number, number, number, number, boolean]> = [
      [-7.6, 7.2, 30.15, 1.3, true],
      [-2.4, 4.1, 30.15, 1.4, true],
      [2.8, 7.3, 30.15, 1.2, false],
      [8.2, 7.1, 30.15, 1.35, true],
      [13.4, 4.2, 30.15, 1.2, false],
    ];
    for (const [wx, wy, wz, ww, warm] of oppWins) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, 0.95), warm ? dimWarmWin : dimCoolWin);
      pane.position.set(wx, wy, wz);
      pane.rotation.y = Math.PI;
      nbGroup.add(pane);
    }

    overlayGroup.add(nbGroup);

    // 3. Real 3D Falling Rooftop Storm Rain Streaks (320 wind-slanted droplets animated in engine.ts!)
    const rainCount = 320;
    const rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = -6.2 + ((i * 37.13) % 12.6);
      const ry = floorY + ((i * 19.47) % 6.2);
      const rz = 1.6 + ((i * 53.71) % 14.8);
      const idx = i * 6;
      rainPositions[idx] = rx;
      rainPositions[idx + 1] = ry;
      rainPositions[idx + 2] = rz;
      rainPositions[idx + 3] = rx - 0.08;
      rainPositions[idx + 4] = ry - 0.42;
      rainPositions[idx + 5] = rz + 0.04;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xa4c8eb,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    roofRainLines = new THREE.LineSegments(rainGeo, rainMat);
    roofRainLines.frustumCulled = false;
    overlayGroup.add(roofRainLines);
  }

  const dispose = (): void => {
    builtTour.dispose();
    overlayGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh || (obj as THREE.LineSegments).isLineSegments) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.map instanceof THREE.CanvasTexture) std.map.dispose();
          mat?.dispose();
        }
      }
    });
    overlayGroup.clear();
  };

  return {
    floor,
    builtTour,
    overlayGroup,
    ceilingLights,
    fluorescentEmissives,
    doors,
    propNodes,
    monitorMaterials,
    cursedServerLeds,
    compassNeedle,
    compassLabelSprite,
    compassLabelTex,
    portraitMats,
    mirrorOverlays,
    clockHourHand,
    clockMinuteHand,
    decorClockHand,
    breakerLever,
    breakerLedMat,
    keypadLedMat,
    phoneLedMat,
    portraitMat,
    swivelChairSeat,
    mirrorGhostMesh,
    frostedShadowMesh,
    underDeskEyes,
    sealAltarRing,
    sealAltarLight,
    talismanNode,
    roofRainLines,
    roofDoorPoundLight,
    roofLightningLight,
    roofNeighborWave,
    roofClothesGroup,
    dispose,
  };
}

/** Syncs smooth door leaf swing, deadbolt latch bar, and violent door-pounding shake every frame! */
export function updateHorrorDoors(
  built: HorrorBuiltFloor,
  doorStates: readonly HorrorDoorState[],
  dtSec: number,
  nowMs = Date.now(),
): void {
  const byId = new Map(doorStates.map((s) => [s.id, s]));
  for (const rig of built.doors) {
    const st = byId.get(rig.def.id);
    if (st) {
      rig.open = st.open;
      rig.locked = st.locked;
      rig.bolted = Boolean(st.bolted);
      rig.poundingUntilMs = st.poundingUntilMs ?? 0;
    }
    rig.targetAngle = rig.open ? rig.def.openAngle : rig.def.closedAngle;
    const speed = rig.def.motion === 'slide' || rig.def.motion === 'shutter' ? 2.6 : 5.2;
    rig.currentAngle = stepDoorAngle(rig.currentAngle, rig.targetAngle, speed, dtSec);
    const isPounding = !rig.open && rig.poundingUntilMs > nowMs;
    const poundShake = isPounding ? Math.sin(nowMs * 0.068) * 0.065 : 0;

    if (rig.boltBarMesh && rig.boltLedMat) {
      const boltedVis = !rig.open && rig.bolted;
      rig.boltBarMesh.scale.setScalar(boltedVis ? 1.15 : 0.78);
      if (isPounding) {
        rig.boltLedMat.color.setHex(0xff2233);
        rig.boltLedMat.emissive.setHex(0xef4444);
        rig.boltLedMat.emissiveIntensity = 1.6 + Math.sin(nowMs * 0.04) * 0.8;
      } else if (boltedVis) {
        rig.boltLedMat.color.setHex(0xf59e0b);
        rig.boltLedMat.emissive.setHex(0xd97706);
        rig.boltLedMat.emissiveIntensity = 1.25;
      } else {
        rig.boltLedMat.color.setHex(0x64748b);
        rig.boltLedMat.emissive.setHex(0x0f172a);
        rig.boltLedMat.emissiveIntensity = 0.2;
      }
    }

    if (rig.tourDoorIds && rig.tourDoorIds.length > 0) {
      for (const tid of rig.tourDoorIds) {
        const td = built.builtTour.animatedDoors.find((d) => d.id === tid);
        if (!td) continue;
        td.override = rig.open ? 'open' : 'closed';
        td.targetAngle = rig.open ? rig.def.openAngle : rig.def.closedAngle;
        td.currentAngle = stepDoorAngle(td.currentAngle, td.targetAngle, 6.2, dtSec);
        applyDoorPivotRotation(td);
        if (poundShake !== 0) {
          td.pivotGroup.rotation.y += poundShake;
        }
      }
      if (built.roofDoorPoundLight && rig.def.id === 'door_f4_rooftop_inox') {
        built.roofDoorPoundLight.intensity = isPounding ? 2.2 + Math.abs(Math.sin(nowMs * 0.032)) * 1.9 : 0;
      }
    } else {
      applyHorrorDoorRigTransform(rig, poundShake);
    }
  }
}

/** Updates the floating 3D status plate above the Floor 2 table Brass Compass without creating new textures unnecessarily. */
export function updateFloor2CompassLabel(
  built: HorrorBuiltFloor,
  line1: string,
  line2: string,
  urgent: boolean,
): void {
  if (!built.compassLabelSprite || !built.compassLabelTex) return;
  const key = `${line1}|${line2}|${urgent}`;
  if (built.compassLastLabel === key) return;
  built.compassLastLabel = key;
  const img = built.compassLabelTex.image as HTMLCanvasElement;
  const ctx = img.getContext('2d');
  if (!ctx) return;
  const w = img.width;
  const h = img.height;
  ctx.fillStyle = urgent ? 'rgba(95, 12, 18, 0.94)' : 'rgba(12, 10, 8, 0.88)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = urgent ? '#f87171' : '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = urgent ? '#fecaca' : '#fde68a';
  ctx.font = 'bold 21px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, w / 2, 35, w - 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Inter, sans-serif';
  ctx.fillText(line2, w / 2, 70, w - 24);
  built.compassLabelTex.needsUpdate = true;
}
