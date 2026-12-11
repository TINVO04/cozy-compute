import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { DntuFloorId } from '@cozy/game-data';
import type { HorrorAssetManager } from '../../horror/assets';
import { DNTU_VERIFIED_DRESSING_BOUNDS, DntuHorrorSetDressing } from '../DntuHorrorSetDressing';

const ALL_FLOORS: readonly DntuFloorId[] = [
  'khuon-vien-dntu',
  'nt-khu-a',
  'nt-thu-vien-c',
  'nt-khu-g',
  'nt-nha-f',
  'nt-khoi-b',
  'nt-ktx-d',
];

function makeMockAssets() {
  const sharedTextures = new Map<string, THREE.Texture>();
  const disposeSpies = new Map<string, ReturnType<typeof vi.fn>>();

  for (const url of [
    '/dntu-horror/textures/memorial_vy_normal.webp',
    '/dntu-horror/textures/memorial_vy_cursed.webp',
    '/dntu-horror/textures/talisman_chusa.webp',
  ]) {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    tex.name = url;
    const spy = vi.spyOn(tex, 'dispose');
    sharedTextures.set(url, tex);
    disposeSpies.set(url, spy);
  }

  const assets = {
    loadTexture: vi.fn(async (url: string) => sharedTextures.get(url) ?? null),
  } as unknown as HorrorAssetManager;

  return { assets, sharedTextures, disposeSpies };
}

function makeMockBuiltFloorGroup(): {
  group: THREE.Group;
  floorMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const floorGeo = new THREE.PlaneGeometry(20, 20, 4, 4);
  floorGeo.rotateX(-Math.PI / 2);
  const count = floorGeo.getAttribute('position').count;
  const colors = new Float32Array(count * 3).fill(1);
  floorGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.05,
    vertexColors: true,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  group.add(floorMesh);

  return { group, floorMat };
}

describe('DntuHorrorSetDressing — 3D Horror Environment, Lighting & Zero-Leak Lifecycle', () => {
  it('places every prop across all 7 floors strictly inside verified positive room bounds', async () => {
    const dressing = new DntuHorrorSetDressing();
    const scene = new THREE.Scene();
    const { assets } = makeMockAssets();

    for (const floorId of ALL_FLOORS) {
      const { group } = makeMockBuiltFloorGroup();
      await dressing.buildForFloor(floorId, scene, group, assets);

      const root = scene.getObjectByName(`dntu_horror_set_dressing_${floorId}`);
      expect(root).toBeTruthy();

      const boundsList = DNTU_VERIFIED_DRESSING_BOUNDS[floorId];
      for (const child of root!.children) {
        if (child.name === 'dntu_volumetric_flashlight_shaft') continue;
        const { x, y, z } = child.position;
        const insideAnyRoom = boundsList.some(
          (b) =>
            x >= b.minX &&
            x <= b.maxX &&
            z >= b.minZ &&
            z <= b.maxZ &&
            y >= b.floorY - 0.05 &&
            y <= b.ceilingY + 0.05,
        );
        if (!insideAnyRoom) {
          throw new Error(
            `Prop "${child.name || child.type}" on ${floorId} at (${x}, ${y}, ${z}) fell outside verified room bounds`,
          );
        }
        expect(insideAnyRoom).toBe(true);
      }

      // Exactly 1 dynamic flickering PointLight reused per floor (zero shader bloat)
      const pointLights = scene.children.filter((o) => o instanceof THREE.PointLight);
      expect(pointLights).toHaveLength(1);
    }

    dressing.dispose(scene);
    expect(scene.children).toHaveLength(0);
  });

  it('upgrades horizontal floor meshes with wet puddle normal/roughness maps and disposes 100% cleanly without touching shared textures', async () => {
    const dressing = new DntuHorrorSetDressing();
    const scene = new THREE.Scene();
    const { assets, disposeSpies } = makeMockAssets();
    const { group, floorMat } = makeMockBuiltFloorGroup();

    await dressing.buildForFloor('nt-khu-a', scene, group, assets);

    expect(floorMat.normalMap).toBeInstanceOf(THREE.DataTexture);
    expect(floorMat.roughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(floorMat.roughness).toBeCloseTo(0.22, 5);
    expect(floorMat.metalness).toBeCloseTo(0.12, 5);
    expect(floorMat.normalScale.x).toBeCloseTo(0.45, 5);
    expect(floorMat.normalScale.y).toBeCloseTo(0.45, 5);

    const wetNormalSpy = vi.spyOn(floorMat.normalMap!, 'dispose');
    const wetRoughSpy = vi.spyOn(floorMat.roughnessMap!, 'dispose');

    // Collect every geometry & material inside the set-dressing hierarchy + dust points
    const geoDisposes: Array<ReturnType<typeof vi.spyOn>> = [];
    const matDisposes: Array<ReturnType<typeof vi.spyOn>> = [];
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
        seenGeo.add(mesh.geometry);
        geoDisposes.push(vi.spyOn(mesh.geometry, 'dispose'));
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        if (!seenMat.has(m)) {
          seenMat.add(m);
          matDisposes.push(vi.spyOn(m, 'dispose'));
        }
      }
    });

    expect(geoDisposes.length).toBeGreaterThan(10);
    expect(matDisposes.length).toBeGreaterThan(10);

    dressing.dispose(scene);

    // BuiltFloor material restored before wet textures disposed
    expect(floorMat.normalMap).toBeNull();
    expect(floorMat.roughnessMap).toBeNull();
    expect(floorMat.roughness).toBeCloseTo(0.82, 5);
    expect(wetNormalSpy).toHaveBeenCalledTimes(1);
    expect(wetRoughSpy).toHaveBeenCalledTimes(1);

    // 100% of owned geometries & materials disposed
    for (const spy of geoDisposes) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of matDisposes) expect(spy).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);

    // Shared textures from HorrorAssetManager MUST NEVER be disposed by SetDressing
    for (const spy of disposeSpies.values()) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('swaps memorial portraits, tints UV volumetric shaft, twitches body shrouds at high tension, and runs poltergeist bursts', async () => {
    const dressing = new DntuHorrorSetDressing();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 64);
    camera.position.set(4.5, 1.6, 20.0);

    const { assets, sharedTextures } = makeMockAssets();
    const { group } = makeMockBuiltFloorGroup();
    await dressing.buildForFloor('nt-nha-f', scene, group, assets);

    const normalTex = sharedTextures.get('/dntu-horror/textures/memorial_vy_normal.webp')!;
    const cursedTex = sharedTextures.get('/dntu-horror/textures/memorial_vy_cursed.webp')!;

    const altar = scene.getObjectByName('folk_memorial_altar_k17_0')!;
    expect(altar).toBeTruthy();

    let portraitMesh: THREE.Mesh | null = null;
    altar.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.MeshStandardMaterial).map === normalTex) {
        portraitMesh = m;
      }
    });
    expect(portraitMesh).not.toBeNull();

    dressing.setCursedPortraitActive(true);
    expect(((portraitMesh as unknown as THREE.Mesh).material as THREE.MeshStandardMaterial).map).toBe(
      cursedTex,
    );
    dressing.setCursedPortraitActive(false);
    expect(((portraitMesh as unknown as THREE.Mesh).material as THREE.MeshStandardMaterial).map).toBe(
      normalTex,
    );

    // Volumetric flashlight shaft tracks White vs UV (#a855f7) and hides when flashlight is OFF
    const beam = scene.getObjectByName('dntu_volumetric_flashlight_shaft') as THREE.Mesh;
    expect(beam).toBeTruthy();
    const beamMat = beam.material as THREE.MeshBasicMaterial;

    dressing.update(0.016, 1.0, camera, true, false, 0.1, false);
    expect(beam.visible).toBe(true);
    expect(beamMat.color.getHex()).toBe(0xc7e2ff);

    dressing.update(0.016, 1.2, camera, true, true, 0.1, false);
    expect(beamMat.color.getHex()).toBe(0xa855f7);

    dressing.update(0.016, 1.4, camera, false, false, 0.1, false);
    expect(beam.visible).toBe(false);

    // Electrical stutter triggers buzz on hard drops in standard mode
    let sawBuzz = false;
    for (let step = 0; step < 180; step++) {
      const res = dressing.update(0.05, step * 0.05, camera, true, false, 0.85, false);
      expect(res.ceilingFlickerLightIntensity).toBeGreaterThan(0);
      if (res.electricalBuzzTrigger) sawBuzz = true;
    }
    expect(sawBuzz).toBe(true);

    // Body shroud twitches when tension > 0.35
    const body = scene.getObjectByName('sheet_draped_silhouette_0')!;
    expect(body).toBeTruthy();
    let maxBodyRot = 0;
    for (let step = 0; step < 40; step++) {
      dressing.update(0.016, step * 0.03, camera, true, false, 0.92, false);
      for (const child of body.children) {
        maxBodyRot = Math.max(maxBodyRot, Math.abs(child.rotation.z), Math.abs(child.rotation.x));
      }
    }
    expect(maxBodyRot).toBeGreaterThan(0.005);

    // Poltergeist burst turns the dynamic PointLight crimson red (0xef4444)
    dressing.triggerPoltergeistBurst(3.2, 0, 22.8);
    const poltRes = dressing.update(0.016, 12.0, camera, true, false, 0.5, false);
    expect(poltRes.ceilingFlickerLightIntensity).toBeGreaterThan(0);
    const pointLight = scene.children.find((o) => o instanceof THREE.PointLight) as THREE.PointLight;
    expect(pointLight.color.getHex()).toBe(0xef4444);

    dressing.dispose(scene);
  });
});
