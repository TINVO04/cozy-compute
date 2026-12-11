import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedMonsterAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  height: number;
  baseScale: number;
  yOffset: number;
}

interface CachedGltf {
  gltf: GLTF;
  targetHeight: number;
}

/**
 * Lazy GLB asset loader & cache for VietProDev "Ca Đêm".
 * Loads real sculpted CC0 3D monster models (`/horror/models/*.glb`) and properly clones
 * skinned skeletons via `SkeletonUtils.clone` while guaranteeing full GPU disposal on exit.
 */
export class HorrorAssetManager {
  private readonly gltfLoader = new GLTFLoader();
  private readonly texLoader = new THREE.TextureLoader();
  private readonly gltfCache = new Map<string, CachedGltf>();
  private readonly texCache = new Map<string, THREE.Texture>();
  private readonly inflightGltf = new Map<string, Promise<CachedGltf | null>>();

  public async loadMonster(url: string, targetHeight: number): Promise<LoadedMonsterAsset | null> {
    let cached = this.gltfCache.get(url);
    if (!cached) {
      let pending = this.inflightGltf.get(url);
      if (!pending) {
        pending = this.gltfLoader
          .loadAsync(url)
          .then((gltf) => {
            const entry: CachedGltf = { gltf, targetHeight };
            this.gltfCache.set(url, entry);
            this.inflightGltf.delete(url);
            return entry;
          })
          .catch((err) => {
            console.warn(`[HorrorAssets] Không tải được model ${url}:`, err);
            this.inflightGltf.delete(url);
            return null;
          });
        this.inflightGltf.set(url, pending);
      }
      const loaded = await pending;
      if (!loaded) return null;
      cached = loaded;
    }

    const cloned = SkeletonUtils.clone(cached.gltf.scene);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const rawH = Math.max(size.y, 0.01);
    const baseScale = targetHeight / rawH;

    // Normalize pivot to bottom-center (Y=0 on floor, centered XZ)
    const wrapper = new THREE.Group();
    cloned.scale.setScalar(baseScale);
    cloned.position.set(-center.x * baseScale, -box.min.y * baseScale, -center.z * baseScale);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // Skinned meshes stay visible during corner peeks & close-ups
      }
    });
    wrapper.add(cloned);

    return {
      scene: wrapper,
      animations: cached.gltf.animations,
      height: targetHeight,
      baseScale,
      yOffset: -box.min.y * baseScale,
    };
  }

  /** Loads animation-only GLB clips (cached) for skeletal AnimationMixer playback. */
  public async loadAnimations(url: string): Promise<THREE.AnimationClip[]> {
    let cached = this.gltfCache.get(url);
    if (!cached) {
      let pending = this.inflightGltf.get(url);
      if (!pending) {
        pending = this.gltfLoader
          .loadAsync(url)
          .then((gltf) => {
            const entry: CachedGltf = { gltf, targetHeight: 1 };
            this.gltfCache.set(url, entry);
            this.inflightGltf.delete(url);
            return entry;
          })
          .catch((err) => {
            console.warn(`[HorrorAssets] Không tải được animation ${url}:`, err);
            this.inflightGltf.delete(url);
            return null;
          });
        this.inflightGltf.set(url, pending);
      }
      const loaded = await pending;
      if (!loaded) return [];
      cached = loaded;
    }
    return cached.gltf.animations.map((clip) => clip.clone());
  }

  public async loadTexture(url: string, nearest = false): Promise<THREE.Texture | null> {
    const key = `${url}|${nearest ? 'n' : 'l'}`;
    const existing = this.texCache.get(key);
    if (existing) return existing;
    try {
      const tex = await this.texLoader.loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
      tex.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      if (!nearest) {
        tex.anisotropy = 4;
      }
      tex.needsUpdate = true;
      this.texCache.set(key, tex);
      return tex;
    } catch {
      return null;
    }
  }

  public dispose(): void {
    for (const cached of this.gltfCache.values()) {
      cached.gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m) continue;
            const std = m as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.normalMap?.dispose();
            std.roughnessMap?.dispose();
            std.metalnessMap?.dispose();
            std.emissiveMap?.dispose();
            m.dispose();
          }
        }
      });
    }
    this.gltfCache.clear();
    for (const tex of this.texCache.values()) {
      tex.dispose();
    }
    this.texCache.clear();
  }
}
