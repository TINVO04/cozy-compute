import * as THREE from 'three';
import type {
  ValFireZone,
  ValIceWallSegment,
  ValMatchSnapshot,
  ValProjectile,
  ValReconBolt,
  ValSlowZone,
  ValSmokeZone,
  ValSpikeState,
  ValTransientEvent,
} from '@cozy/game-data';
import type { ValTextureBundle } from './textures';

export interface ValPlacementPreview {
  kind: 'ice_wall' | 'tp' | 'smoke';
  x: number;
  y: number;
  z: number;
  yaw: number;
  rotated?: boolean;
}

interface SmokeVisual {
  group: THREE.Group;
  outerMat: THREE.MeshStandardMaterial;
  innerMat: THREE.MeshBasicMaterial;
  rings: THREE.Mesh[];
  kind: 'omen' | 'jett';
  radius: number;
  createdAt: number;
  expiresAt: number;
}

interface IceWallVisual {
  group: THREE.Group;
  iceMat: THREE.MeshStandardMaterial;
  crackMat: THREE.MeshBasicMaterial;
  lastHp: number;
  jitterTimer: number;
  basePos: THREE.Vector3;
}

interface FireVisual {
  group: THREE.Group;
  kind: 'molly' | 'wall_seg';
  flames: THREE.Mesh[];
  phaseOffset: number;
}

interface SlowVisual {
  group: THREE.Group;
  crystals: THREE.Mesh[];
}

interface ReconBoltVisual {
  group: THREE.Group;
  beacon: THREE.Mesh;
}

interface ProjectileVisual {
  group: THREE.Group;
  kind: ValProjectile['kind'];
  trailPoints: THREE.Vector3[];
  trailLine: THREE.Line;
  trailGeom: THREE.BufferGeometry;
}

interface TransientEffect {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
  cleanup: () => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVy: number;
  gravity: number;
  age: number;
  maxAge: number;
  mat: THREE.MeshBasicMaterial;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

export class ValorantVfxManager {
  readonly group = new THREE.Group();

  private readonly textures: ValTextureBundle;
  private readonly lowQuality: boolean;

  // Shared reusable geometries
  private readonly sphereGeoOuter: THREE.SphereGeometry;
  private readonly sphereGeoInner: THREE.SphereGeometry;
  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly unitCylinderGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly torusGeo: THREE.TorusGeometry;
  private readonly shardGeo: THREE.OctahedronGeometry;
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly discGeo: THREE.CircleGeometry;
  private readonly flamePlaneGeo: THREE.PlaneGeometry;

  private readonly smokes = new Map<string, SmokeVisual>();
  private readonly iceWalls = new Map<string, IceWallVisual>();
  private readonly fires = new Map<string, FireVisual>();
  private readonly slows = new Map<string, SlowVisual>();
  private readonly reconBolts = new Map<string, ReconBoltVisual>();
  private readonly projectiles = new Map<string, ProjectileVisual>();
  private readonly phoenixAnchors = new Map<string, THREE.Group>();
  private readonly omenShades = new Map<string, THREE.Group>();

  private readonly transients: TransientEffect[] = [];
  private readonly particles: BurstParticle[] = [];

  // 3D Planted / Dropped Spike
  private readonly spikeGroup: THREE.Group;
  private readonly spikeCoreMat: THREE.MeshStandardMaterial;
  private readonly spikeRingA: THREE.Mesh;
  private readonly spikeRingB: THREE.Mesh;
  private readonly spikePulseRing: THREE.Mesh;
  private readonly spikePulseMat: THREE.MeshBasicMaterial;
  private spikePulseTimer = 0;

  // 3D Placement Ghosts (Sage Ice Wall / Omen TP / Omen Smoke)
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostIceWall = new THREE.Group();
  private readonly ghostTp = new THREE.Group();
  private readonly ghostSmoke = new THREE.Group();
  private readonly ghostIceMat: THREE.MeshBasicMaterial;
  private readonly ghostTpMat: THREE.MeshBasicMaterial;
  private readonly ghostSmokeMat: THREE.MeshBasicMaterial;

  private lastProcessedEventId = 0;
  private lastMatchId = '';
  private timeSec = 0;

  private readonly ownMaterials: THREE.Material[] = [];
  private readonly ownGeometries: THREE.BufferGeometry[] = [];

  constructor(textures: ValTextureBundle, lowQuality: boolean) {
    this.textures = textures;
    this.lowQuality = lowQuality;

    const segs = lowQuality ? 16 : 24;
    const rings = lowQuality ? 12 : 18;
    this.sphereGeoOuter = this.trackGeo(new THREE.SphereGeometry(1, segs, rings));
    this.sphereGeoInner = this.trackGeo(new THREE.SphereGeometry(0.94, segs, rings));
    this.unitBoxGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    this.unitCylinderGeo = this.trackGeo(new THREE.CylinderGeometry(1, 1, 1, lowQuality ? 8 : 14));
    this.ringGeo = this.trackGeo(new THREE.RingGeometry(0.76, 1.0, lowQuality ? 20 : 32));
    this.torusGeo = this.trackGeo(new THREE.TorusGeometry(1, 0.032, 8, lowQuality ? 20 : 32));
    this.shardGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    this.sparkGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.14));
    this.discGeo = this.trackGeo(new THREE.CircleGeometry(1, lowQuality ? 20 : 32));
    this.flamePlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));

    // ---- Build 3D Spike ----
    this.spikeGroup = new THREE.Group();
    this.spikeGroup.visible = false;
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 }),
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.3, metalness: 0.9 }),
    );
    this.spikeCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.8,
        roughness: 0.15,
      }),
    );

    // Base tripod fins
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const fin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 0.24, 0.32)), steelMat);
      fin.position.set(Math.sin(a) * 0.16, 0.12, Math.cos(a) * 0.16);
      fin.rotation.y = a;
      fin.rotation.x = 0.22;
      this.spikeGroup.add(fin);
    }
    // Lower + upper armored cylinder caps
    const lowerCap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 12)),
      steelMat,
    );
    lowerCap.position.y = 0.14;
    this.spikeGroup.add(lowerCap);

    const upperCap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 0.24, 12)),
      steelMat,
    );
    upperCap.position.y = 0.58;
    this.spikeGroup.add(upperCap);

    // Luminous Radianite core column
    const core = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.36, 12)),
      this.spikeCoreMat,
    );
    core.position.y = 0.38;
    this.spikeGroup.add(core);

    // Spinning stabilizer rings
    this.spikeRingA = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.165, 0.018, 8, 20)), trimMat);
    this.spikeRingA.position.y = 0.38;
    this.spikeRingA.rotation.x = Math.PI / 2;
    this.spikeGroup.add(this.spikeRingA);

    this.spikeRingB = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.19, 0.014, 8, 20)),
      this.spikeCoreMat,
    );
    this.spikeRingB.position.y = 0.38;
    this.spikeRingB.rotation.x = 0.55;
    this.spikeGroup.add(this.spikeRingB);

    // Expanding floor beep pulse ring
    this.spikePulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b54,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.spikePulseRing = new THREE.Mesh(this.ringGeo, this.spikePulseMat);
    this.spikePulseRing.rotation.x = -Math.PI / 2;
    this.spikePulseRing.position.y = 0.05;
    this.spikeGroup.add(this.spikePulseRing);

    this.group.add(this.spikeGroup);

    // ---- Build 3D Placement Ghosts ----
    this.ghostIceMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    const iceEdgeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    // Exact 4 Sage ice segments (segW = 1.3, segT = 0.75, segH = 2.8)
    for (let i = 0; i < 4; i++) {
      const offset = (i - 1.5) * 1.3;
      const seg = new THREE.Mesh(this.unitBoxGeo, this.ghostIceMat);
      seg.scale.set(1.26, 2.8, 0.75);
      seg.position.set(offset, 1.4, 0);
      this.ghostIceWall.add(seg);

      const wire = new THREE.Mesh(this.unitBoxGeo, iceEdgeMat);
      wire.scale.set(1.27, 2.81, 0.76);
      wire.position.set(offset, 1.4, 0);
      this.ghostIceWall.add(wire);
    }

    this.ghostTpMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const tpRing = new THREE.Mesh(this.ringGeo, this.ghostTpMat);
    tpRing.rotation.x = -Math.PI / 2;
    tpRing.scale.setScalar(0.65);
    tpRing.position.y = 0.06;
    this.ghostTp.add(tpRing);
    const tpPillar = new THREE.Mesh(this.unitCylinderGeo, this.ghostTpMat);
    tpPillar.scale.set(0.36, 1.85, 0.36);
    tpPillar.position.y = 0.92;
    this.ghostTp.add(tpPillar);

    this.ghostSmokeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7c3aed,
        transparent: true,
        opacity: 0.28,
        wireframe: false,
        depthWrite: false,
      }),
    );
    const smokeGhostSphere = new THREE.Mesh(this.sphereGeoOuter, this.ghostSmokeMat);
    smokeGhostSphere.scale.setScalar(3.75);
    smokeGhostSphere.position.y = 3.75 * 0.52;
    this.ghostSmoke.add(smokeGhostSphere);
    const smokeGhostRing = new THREE.Mesh(this.ringGeo, this.ghostTpMat);
    smokeGhostRing.rotation.x = -Math.PI / 2;
    smokeGhostRing.scale.setScalar(3.75);
    smokeGhostRing.position.y = 0.06;
    this.ghostSmoke.add(smokeGhostRing);

    this.ghostIceWall.visible = false;
    this.ghostTp.visible = false;
    this.ghostSmoke.visible = false;
    this.ghostRoot.add(this.ghostIceWall, this.ghostTp, this.ghostSmoke);
    this.group.add(this.ghostRoot);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownMaterials.push(m);
    return m;
  }

  setPlacementPreview(preview: ValPlacementPreview | null): void {
    this.ghostIceWall.visible = false;
    this.ghostTp.visible = false;
    this.ghostSmoke.visible = false;
    if (!preview) return;

    if (preview.kind === 'ice_wall') {
      this.ghostIceWall.visible = true;
      this.ghostIceWall.position.set(preview.x, preview.y, preview.z);
      // Match simulation.ts exact axis snap orientation
      const facingNS = Math.abs(Math.cos(preview.yaw)) >= Math.abs(Math.sin(preview.yaw));
      const runAlongX = preview.rotated ? !facingNS : facingNS;
      this.ghostIceWall.rotation.y = runAlongX ? 0 : Math.PI / 2;
    } else if (preview.kind === 'tp') {
      this.ghostTp.visible = true;
      this.ghostTp.position.set(preview.x, preview.y, preview.z);
    } else if (preview.kind === 'smoke') {
      this.ghostSmoke.visible = true;
      this.ghostSmoke.position.set(preview.x, preview.y, preview.z);
    }
  }

  syncSnapshot(snapshot: ValMatchSnapshot): ValTransientEvent[] {
    if (snapshot.matchId !== this.lastMatchId) {
      this.lastMatchId = snapshot.matchId;
      this.lastProcessedEventId = 0;
    }

    this.syncSmokes(snapshot.smokes, snapshot.now);
    this.syncIceWalls(snapshot.iceWalls);
    this.syncFires(snapshot.fires);
    this.syncSlows(snapshot.slows);
    this.syncReconBolts(snapshot.reconBolts);
    this.syncProjectiles(snapshot.projectiles);
    this.syncSpike(snapshot.spike, snapshot.now);
    this.syncSpecialUltEntities(snapshot);

    // Collect newly arrived transient events
    const freshEvents: ValTransientEvent[] = [];
    for (const ev of snapshot.events) {
      if (ev.id > this.lastProcessedEventId) {
        freshEvents.push(ev);
      }
    }
    if (freshEvents.length > 0) {
      const last = freshEvents[freshEvents.length - 1];
      if (last) this.lastProcessedEventId = last.id;
      for (const ev of freshEvents) {
        this.spawnEventVfx(ev);
      }
    }
    return freshEvents;
  }

  private syncSmokes(smokes: readonly ValSmokeZone[], nowMs: number): void {
    const aliveIds = new Set<string>();
    for (const s of smokes) {
      aliveIds.add(s.id);
      let vis = this.smokes.get(s.id);
      if (!vis) {
        vis = this.createSmokeVisual(s);
        this.smokes.set(s.id, vis);
        this.group.add(vis.group);
      }
      vis.createdAt = s.createdAt;
      vis.expiresAt = s.expiresAt;
      vis.group.position.set(s.x, s.y + s.radius * 0.52, s.z);

      // Expand-in (0.25s) & dissolve-out (0.4s)
      const ageSec = Math.max(0, (nowMs - s.createdAt) / 1000);
      const remSec = Math.max(0, (s.expiresAt - nowMs) / 1000);
      const growT = Math.min(1, ageSec / 0.25);
      const easeGrow = 1 - Math.pow(1 - growT, 3);
      const fadeOut = remSec < 0.4 ? Math.max(0, remSec / 0.4) : 1;
      const scale = s.radius * (0.15 + easeGrow * 0.85) * (0.75 + fadeOut * 0.25);

      vis.group.scale.setScalar(scale);
      vis.outerMat.opacity = 0.96 * fadeOut;
      vis.innerMat.opacity = 0.72 * fadeOut;
    }

    for (const [id, vis] of this.smokes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.outerMat.dispose();
        vis.innerMat.dispose();
        for (const r of vis.rings) {
          if (r.material instanceof THREE.Material) r.material.dispose();
        }
        this.smokes.delete(id);
      }
    }
  }

  private createSmokeVisual(s: ValSmokeZone): SmokeVisual {
    const group = new THREE.Group();
    const isOmen = s.kind === 'omen';
    const tex = isOmen ? this.textures.smokeSwirlOmen : this.textures.smokeSwirlJett;

    const outerMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: isOmen ? 0x6d28d9 : 0xe0f2fe,
      emissive: isOmen ? 0x2e1065 : 0x38bdf8,
      emissiveIntensity: isOmen ? 0.55 : 0.22,
      roughness: 0.9,
      metalness: 0.05,
      transparent: true,
      opacity: 0.96,
      side: THREE.FrontSide,
    });
    const outerMesh = new THREE.Mesh(this.sphereGeoOuter, outerMat);
    group.add(outerMesh);

    // Hollow shadowy interior dome when player steps INSIDE smoke
    const innerMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: isOmen ? 0x311068 : 0x94a3b8,
      transparent: true,
      opacity: 0.72,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(this.sphereGeoInner, innerMat);
    group.add(innerMesh);

    const rings: THREE.Mesh[] = [];
    if (isOmen) {
      for (let i = 0; i < 2; i++) {
        const rMat = new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xa78bfa : 0x60a5fa,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(this.torusGeo, rMat);
        ring.scale.setScalar(1.02);
        ring.rotation.x = i === 0 ? Math.PI / 2 + 0.22 : Math.PI / 2 - 0.35;
        group.add(ring);
        rings.push(ring);
      }
    } else {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.torusGeo, rMat);
      ring.scale.setScalar(1.01);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      rings.push(ring);
    }

    return {
      group,
      outerMat,
      innerMat,
      rings,
      kind: s.kind,
      radius: s.radius,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    };
  }

  private syncIceWalls(segments: readonly ValIceWallSegment[]): void {
    const aliveIds = new Set<string>();
    for (const seg of segments) {
      if (seg.hp <= 0) continue;
      aliveIds.add(seg.id);
      const w = Math.max(0.2, seg.x2 - seg.x1);
      const h = Math.max(0.2, seg.y2 - seg.y1);
      const d = Math.max(0.2, seg.z2 - seg.z1);
      const cx = (seg.x1 + seg.x2) * 0.5;
      const cy = (seg.y1 + seg.y2) * 0.5;
      const cz = (seg.z1 + seg.z2) * 0.5;

      let vis = this.iceWalls.get(seg.id);
      if (!vis) {
        const group = new THREE.Group();
        const iceMat = new THREE.MeshStandardMaterial({
          map: this.textures.iceWall,
          color: 0xbef8ff,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.35,
          roughness: 0.18,
          metalness: 0.15,
          transparent: true,
          opacity: 0.9,
        });
        const block = new THREE.Mesh(this.unitBoxGeo, iceMat);
        block.scale.set(w, h, d);
        block.castShadow = !this.lowQuality;
        block.receiveShadow = !this.lowQuality;
        group.add(block);

        const crackMat = new THREE.MeshBasicMaterial({
          map: this.textures.iceCrack,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const crackOverlay = new THREE.Mesh(this.unitBoxGeo, crackMat);
        crackOverlay.scale.set(w + 0.025, h + 0.025, d + 0.025);
        group.add(crackOverlay);

        group.position.set(cx, cy, cz);
        this.group.add(group);
        vis = {
          group,
          iceMat,
          crackMat,
          lastHp: seg.hp,
          jitterTimer: 0,
          basePos: new THREE.Vector3(cx, cy, cz),
        };
        this.iceWalls.set(seg.id, vis);
      }

      // Detect bullet damage to trigger fracture jitter & crystal chips
      if (seg.hp < vis.lastHp) {
        vis.jitterTimer = 0.12;
        this.spawnParticleBurst(cx, cy, cz, 5, 0x67e8f9, 3.2, 0.35, true);
      }
      vis.lastHp = seg.hp;

      const dmgRatio = 1 - Math.max(0, Math.min(1, seg.hp / Math.max(1, seg.maxHp)));
      vis.crackMat.opacity = dmgRatio * 0.95;
      vis.iceMat.color.setRGB(
        THREE.MathUtils.lerp(0.75, 0.42, dmgRatio),
        THREE.MathUtils.lerp(0.97, 0.72, dmgRatio),
        THREE.MathUtils.lerp(1.0, 0.85, dmgRatio),
      );
    }

    for (const [id, vis] of this.iceWalls.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.iceMat.dispose();
        vis.crackMat.dispose();
        this.iceWalls.delete(id);
      }
    }
  }

  private syncFires(fires: readonly ValFireZone[]): void {
    const aliveIds = new Set<string>();
    for (const f of fires) {
      aliveIds.add(f.id);
      let vis = this.fires.get(f.id);
      if (!vis) {
        vis = this.createFireVisual(f);
        this.fires.set(f.id, vis);
        this.group.add(vis.group);
      }
      vis.group.position.set(f.x, f.y, f.z);
    }

    for (const [id, vis] of this.fires.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.fires.delete(id);
      }
    }
  }

  private createFireVisual(f: ValFireZone): FireVisual {
    const group = new THREE.Group();
    const flames: THREE.Mesh[] = [];
    const flameMat = new THREE.MeshBasicMaterial({
      map: this.textures.flameSheet,
      color: 0xffb347,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const pool = new THREE.Mesh(this.discGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.045;
    pool.scale.setScalar(f.radius);
    group.add(pool);

    if (f.kind === 'wall_seg') {
      // Crossed vertical rising blaze sheets
      for (let i = 0; i < 3; i++) {
        const plane = new THREE.Mesh(this.flamePlaneGeo, flameMat);
        plane.scale.set(f.radius * 2.05, f.height, 1);
        plane.position.y = f.height * 0.5;
        plane.rotation.y = (i * Math.PI) / 3;
        group.add(plane);
        flames.push(plane);
      }
    } else {
      // Hot Hands Molly: ring of dancing tongues around molten pool
      const count = this.lowQuality ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const plane = new THREE.Mesh(this.flamePlaneGeo, flameMat);
        const h = Math.max(1.2, f.height * 0.9);
        plane.scale.set(f.radius * 0.95, h, 1);
        plane.position.set(Math.cos(a) * f.radius * 0.36, h * 0.45, Math.sin(a) * f.radius * 0.36);
        plane.rotation.y = a + Math.PI / 2;
        group.add(plane);
        flames.push(plane);
      }
    }

    return { group, kind: f.kind, flames, phaseOffset: Math.random() * Math.PI * 2 };
  }

  private syncSlows(slows: readonly ValSlowZone[]): void {
    const aliveIds = new Set<string>();
    for (const s of slows) {
      aliveIds.add(s.id);
      let vis = this.slows.get(s.id);
      if (!vis) {
        const group = new THREE.Group();
        const patchMat = new THREE.MeshBasicMaterial({
          map: this.textures.iceFloor,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const disc = new THREE.Mesh(this.discGeo, patchMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.04;
        disc.scale.setScalar(s.radius);
        group.add(disc);

        const crystalMat = new THREE.MeshStandardMaterial({
          color: 0xa5f3fc,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.65,
          roughness: 0.15,
          transparent: true,
          opacity: 0.78,
        });
        const crystals: THREE.Mesh[] = [];
        const numCrystals = this.lowQuality ? 4 : 6;
        for (let i = 0; i < numCrystals; i++) {
          const a = (i / numCrystals) * Math.PI * 2 + 0.4;
          const dist = s.radius * (0.45 + (i % 2) * 0.32);
          const c = new THREE.Mesh(this.shardGeo, crystalMat);
          c.position.set(Math.cos(a) * dist, 0.12, Math.sin(a) * dist);
          c.scale.set(1.2, 2.2, 1.2);
          c.rotation.set(0.25, a, 0.18);
          group.add(c);
          crystals.push(c);
        }

        group.position.set(s.x, s.y, s.z);
        this.group.add(group);
        vis = { group, crystals };
        this.slows.set(s.id, vis);
      }
    }

    for (const [id, vis] of this.slows.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.slows.delete(id);
      }
    }
  }

  private syncReconBolts(bolts: readonly ValReconBolt[]): void {
    const aliveIds = new Set<string>();
    for (const b of bolts) {
      aliveIds.add(b.id);
      let vis = this.reconBolts.get(b.id);
      if (!vis) {
        const group = new THREE.Group();
        const shaftMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, metalness: 0.7, roughness: 0.3 });
        const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const shaft = new THREE.Mesh(this.unitCylinderGeo, shaftMat);
        shaft.scale.set(0.032, 0.55, 0.032);
        group.add(shaft);
        const beacon = new THREE.Mesh(this.shardGeo, glowMat);
        beacon.scale.setScalar(1.3);
        beacon.position.y = 0.25;
        group.add(beacon);
        group.position.set(b.x, b.y, b.z);
        this.group.add(group);
        vis = { group, beacon };
        this.reconBolts.set(b.id, vis);
      }
      vis.group.position.set(b.x, b.y, b.z);
    }

    for (const [id, vis] of this.reconBolts.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.reconBolts.delete(id);
      }
    }
  }

  private syncProjectiles(projs: readonly ValProjectile[]): void {
    const aliveIds = new Set<string>();
    for (const p of projs) {
      aliveIds.add(p.id);
      let vis = this.projectiles.get(p.id);
      if (!vis) {
        vis = this.createProjectileVisual(p);
        this.projectiles.set(p.id, vis);
        this.group.add(vis.group);
        this.group.add(vis.trailLine);
      }
      vis.group.position.set(p.x, p.y, p.z);

      // Orient along velocity vector
      const spd = Math.hypot(p.vx, p.vy, p.vz);
      if (spd > 0.1) {
        vis.group.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      }

      // Append trail point
      vis.trailPoints.push(new THREE.Vector3(p.x, p.y, p.z));
      if (vis.trailPoints.length > 10) {
        vis.trailPoints.shift();
      }
      vis.trailGeom.setFromPoints(vis.trailPoints);
    }

    for (const [id, vis] of this.projectiles.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(vis.group);
        this.group.remove(vis.trailLine);
        vis.trailGeom.dispose();
        if (vis.trailLine.material instanceof THREE.Material) vis.trailLine.material.dispose();
        vis.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        });
        this.projectiles.delete(id);
      }
    }
  }

  private createProjectileVisual(p: ValProjectile): ProjectileVisual {
    const group = new THREE.Group();
    let trailColor = 0x38bdf8;

    if (p.kind === 'phoenix_flash' || p.kind === 'phoenix_molly') {
      trailColor = 0xfb923c;
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(this.shardGeo, coreMat);
      core.scale.setScalar(1.3);
      group.add(core);
      const aura = new THREE.Mesh(this.sphereGeoOuter, glowMat);
      aura.scale.setScalar(p.kind === 'phoenix_flash' ? 0.34 : 0.28);
      group.add(aura);
    } else if (p.kind === 'omen_paranoia') {
      trailColor = 0x8b5cf6;
      const voidMat = new THREE.MeshBasicMaterial({
        color: 0x3b0764,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const cloud = new THREE.Mesh(this.sphereGeoOuter, voidMat);
      cloud.scale.set(1.25, 1.05, 1.5);
      group.add(cloud);
      const r1 = new THREE.Mesh(this.torusGeo, ringMat);
      r1.scale.setScalar(1.45);
      group.add(r1);
    } else if (p.kind === 'sova_recon' || p.kind === 'sova_shock' || p.kind === 'sova_drone') {
      trailColor = p.kind === 'sova_shock' ? 0x60a5fa : 0x22d3ee;
      const arrowMat = new THREE.MeshBasicMaterial({ color: trailColor });
      const shaft = new THREE.Mesh(this.unitCylinderGeo, arrowMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.scale.set(0.032, 0.72, 0.032);
      group.add(shaft);
      if (p.kind === 'sova_drone') {
        const wing = new THREE.Mesh(this.unitBoxGeo, arrowMat);
        wing.scale.set(0.75, 0.06, 0.25);
        group.add(wing);
      }
    } else if (p.kind === 'sage_slow') {
      trailColor = 0x34d399;
      const orbMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7 });
      const orb = new THREE.Mesh(this.shardGeo, orbMat);
      orb.scale.setScalar(1.5);
      group.add(orb);
    } else {
      // jett_smoke / jett_knife
      trailColor = 0xbae6fd;
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
      const orb = new THREE.Mesh(this.sphereGeoOuter, orbMat);
      orb.scale.setScalar(p.kind === 'jett_smoke' ? 0.22 : 0.11);
      group.add(orb);
    }

    const trailPoints = [new THREE.Vector3(p.x, p.y, p.z)];
    const trailGeom = new THREE.BufferGeometry().setFromPoints(trailPoints);
    const trailMat = new THREE.LineBasicMaterial({
      color: trailColor,
      transparent: true,
      opacity: 0.75,
    });
    const trailLine = new THREE.Line(trailGeom, trailMat);

    return { group, kind: p.kind, trailPoints, trailLine, trailGeom };
  }

  private syncSpike(spike: ValSpikeState, nowMs: number): void {
    const showInWorld =
      spike.status === 'dropped' ||
      spike.status === 'planting' ||
      spike.status === 'planted' ||
      spike.status === 'defusing' ||
      spike.status === 'defused';

    this.spikeGroup.visible = showInWorld;
    if (!showInWorld) return;

    this.spikeGroup.position.set(spike.x, spike.y, spike.z);

    if (spike.status === 'defusing') {
      this.spikeCoreMat.color.setHex(0x34d399);
      this.spikeCoreMat.emissive.setHex(0x10b981);
      this.spikeCoreMat.emissiveIntensity = 2.1;
    } else if (spike.status === 'planted') {
      const timeLeftSec = Math.max(0, (spike.detonateAt - nowMs) / 1000);
      const urgent = timeLeftSec < 10;
      this.spikeCoreMat.color.setHex(urgent ? 0xff334b : 0xff6b4a);
      this.spikeCoreMat.emissive.setHex(0xff2644);
      this.spikeCoreMat.emissiveIntensity = urgent ? 2.4 : 1.75;
    } else if (spike.status === 'defused') {
      this.spikeCoreMat.color.setHex(0x38bdf8);
      this.spikeCoreMat.emissive.setHex(0x0284c7);
      this.spikeCoreMat.emissiveIntensity = 0.7;
    } else {
      this.spikeCoreMat.color.setHex(0xfbbf24);
      this.spikeCoreMat.emissive.setHex(0xf59e0b);
      this.spikeCoreMat.emissiveIntensity = 1.25;
    }
  }

  private syncSpecialUltEntities(snapshot: ValMatchSnapshot): void {
    const aliveAnchors = new Set<string>();
    const aliveShades = new Set<string>();

    for (const p of snapshot.participants) {
      if (p.alive && p.runItBackAnchor && snapshot.now <= p.runItBackAnchor.expiresAt) {
        aliveAnchors.add(p.id);
        let anchorGroup = this.phoenixAnchors.get(p.id);
        if (!anchorGroup) {
          anchorGroup = this.createPhoenixAnchorVisual();
          this.phoenixAnchors.set(p.id, anchorGroup);
          this.group.add(anchorGroup);
        }
        anchorGroup.position.set(p.runItBackAnchor.x, p.runItBackAnchor.y, p.runItBackAnchor.z);
      }

      if (p.alive && p.omenUltTarget && snapshot.now <= p.omenUltTarget.finishAt) {
        aliveShades.add(p.id);
        let shadeGroup = this.omenShades.get(p.id);
        if (!shadeGroup) {
          shadeGroup = this.createOmenShadeVisual();
          this.omenShades.set(p.id, shadeGroup);
          this.group.add(shadeGroup);
        }
        shadeGroup.position.set(p.omenUltTarget.x, p.omenUltTarget.y, p.omenUltTarget.z);
      }
    }

    for (const [id, g] of this.phoenixAnchors.entries()) {
      if (!aliveAnchors.has(id)) {
        this.group.remove(g);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.phoenixAnchors.delete(id);
      }
    }
    for (const [id, g] of this.omenShades.entries()) {
      if (!aliveShades.has(id)) {
        this.group.remove(g);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.omenShades.delete(id);
      }
    }
  }

  private createPhoenixAnchorVisual(): THREE.Group {
    const g = new THREE.Group();
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, coreMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    ring.scale.setScalar(0.82);
    g.add(ring);

    const pillar = new THREE.Mesh(this.unitCylinderGeo, pillarMat);
    pillar.scale.set(0.32, 2.2, 0.32);
    pillar.position.y = 1.1;
    g.add(pillar);

    const emblem = new THREE.Mesh(this.shardGeo, coreMat);
    emblem.scale.set(1.5, 2.2, 1.5);
    emblem.position.y = 1.25;
    g.add(emblem);
    return g;
  }

  private createOmenShadeVisual(): THREE.Group {
    const g = new THREE.Group();
    const shadeMat = new THREE.MeshBasicMaterial({
      color: 0x3b0764,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    const vortexMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const torso = new THREE.Mesh(this.unitBoxGeo, shadeMat);
    torso.scale.set(0.55, 1.35, 0.32);
    torso.position.y = 0.85;
    g.add(torso);

    const head = new THREE.Mesh(this.unitBoxGeo, shadeMat);
    head.scale.set(0.28, 0.32, 0.28);
    head.position.y = 1.66;
    g.add(head);

    // 3 glowing blue Omen slits
    for (let i = -1; i <= 1; i++) {
      const slit = new THREE.Mesh(this.unitBoxGeo, eyeMat);
      slit.scale.set(0.028, 0.12, 0.04);
      slit.position.set(i * 0.065, 1.67, -0.14);
      g.add(slit);
    }

    const vortex = new THREE.Mesh(this.ringGeo, vortexMat);
    vortex.rotation.x = -Math.PI / 2;
    vortex.position.y = 0.06;
    vortex.scale.setScalar(1.0);
    g.add(vortex);
    return g;
  }

  private spawnEventVfx(ev: ValTransientEvent): void {
    const x = ev.x ?? 0;
    const y = ev.y ?? 1;
    const z = ev.z ?? 0;

    if (ev.kind === 'shot' && ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
      if (ev.weaponId !== 'knife') {
        const isCyan =
          ev.weaponId === 'phantom' ||
          ev.weaponId === 'ghost' ||
          ev.weaponId === 'spectre' ||
          ev.abilitySlot === 'X';
        this.spawnBulletTracer(
          x,
          y,
          z,
          ev.x2,
          ev.y2,
          ev.z2,
          isCyan ? 0x7dd3fc : 0xfde047,
          ev.weaponId === 'operator' ? 0.032 : 0.014,
        );
        this.spawnParticleBurst(ev.x2, ev.y2, ev.z2, 5, 0xffd166, 3.6, 0.24, false);
      }
      return;
    }

    if (ev.kind === 'hit' || ev.kind === 'kill') {
      const color = ev.headshot ? 0xfef08a : 0xff3b54;
      const count = ev.kind === 'kill' ? 12 : ev.headshot ? 9 : 5;
      this.spawnParticleBurst(x, y, z, count, color, 4.2, 0.36, false);
      return;
    }

    if (ev.kind === 'hunters_beam' && ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
      this.spawnHuntersFuryBeam(x, y, z, ev.x2, ev.y2, ev.z2);
      return;
    }

    if (ev.kind === 'recon_pulse') {
      this.spawnExpandingSphere(x, y, z, Math.min(26, ev.radius ?? 22), 0x38bdf8, 0.85, true);
      return;
    }

    if (ev.kind === 'flash_pop') {
      this.spawnExpandingSphere(x, y, z, 3.2, 0xfff3b0, 0.35, false);
      this.spawnParticleBurst(x, y, z, 10, 0xfbbf24, 5.5, 0.32, false);
      return;
    }

    if (ev.kind === 'shock_blast') {
      this.spawnExpandingSphere(x, y, z, ev.radius ?? 3.8, 0x60a5fa, 0.42, true);
      this.spawnParticleBurst(x, y, z, 12, 0x93c5fd, 6.0, 0.38, false);
      return;
    }

    if (ev.kind === 'ice_break') {
      this.spawnParticleBurst(x, y, z, 14, 0x67e8f9, 5.2, 0.62, true);
      return;
    }

    if (ev.kind === 'tp') {
      this.spawnExpandingSphere(x, y + 1.0, z, 1.8, 0x8b5cf6, 0.45, false);
      this.spawnParticleBurst(x, y + 1.0, z, 10, 0xa78bfa, 3.8, 0.45, false);
      if (ev.x2 !== undefined && ev.y2 !== undefined && ev.z2 !== undefined) {
        this.spawnExpandingSphere(ev.x2, ev.y2 + 1.0, ev.z2, 2.0, 0x8b5cf6, 0.5, false);
      }
      return;
    }

    if (ev.kind === 'dash') {
      this.spawnParticleBurst(x, y, z, 10, 0x7dd3fc, 4.5, 0.35, false);
      return;
    }

    if (ev.kind === 'heal' || ev.kind === 'resurrect') {
      this.spawnExpandingSphere(x, y + 0.9, z, ev.kind === 'resurrect' ? 2.6 : 1.5, 0x34d399, 0.6, false);
      this.spawnParticleBurst(x, y + 0.9, z, 12, 0x6ee7b7, 3.4, 0.55, false);
      return;
    }

    if (ev.kind === 'spike_beep') {
      this.spikePulseTimer = 0.42;
      return;
    }
  }

  private spawnBulletTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color: number,
    radius: number,
  ): void {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const delta = new THREE.Vector3().subVectors(end, start);
    const dist = delta.length();
    if (dist < 0.25) return;

    // Offset slightly forward so tracer doesn't blind camera center
    const dir = delta.clone().divideScalar(dist);
    const offsetStart = start.clone().addScaledVector(dir, Math.min(0.65, dist * 0.25));
    const segLen = offsetStart.distanceTo(end);
    if (segLen < 0.1) return;

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.unitCylinderGeo, mat);
    mesh.position.copy(offsetStart).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
    mesh.scale.set(radius, segLen, radius);
    this.group.add(mesh);

    this.transients.push({
      mesh,
      age: 0,
      duration: 0.11,
      update: (t) => {
        mat.opacity = 0.9 * (1 - t);
      },
      cleanup: () => {
        this.group.remove(mesh);
        mat.dispose();
      },
    });
  }

  private spawnHuntersFuryBeam(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const delta = new THREE.Vector3().subVectors(end, start);
    const len = delta.length();
    if (len < 0.5) return;
    const dir = delta.clone().divideScalar(len);

    const beamGroup = new THREE.Group();
    beamGroup.position.copy(start).add(end).multiplyScalar(0.5);
    beamGroup.quaternion.setFromUnitVectors(UP_VEC, dir);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const core = new THREE.Mesh(this.unitCylinderGeo, coreMat);
    core.scale.set(0.28, len, 0.28);
    beamGroup.add(core);

    const outer = new THREE.Mesh(this.unitCylinderGeo, outerMat);
    outer.scale.set(0.86, len, 0.86);
    beamGroup.add(outer);

    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(this.torusGeo, coreMat);
      r.rotation.x = Math.PI / 2;
      r.position.y = (i / 5 - 0.5) * Math.min(len * 0.75, 28);
      r.scale.setScalar(0.95);
      beamGroup.add(r);
      rings.push(r);
    }

    this.group.add(beamGroup);

    this.transients.push({
      mesh: beamGroup,
      age: 0,
      duration: 0.95,
      update: (t, dt) => {
        const fade = 1 - t;
        coreMat.opacity = 0.95 * fade;
        outerMat.opacity = 0.52 * fade;
        const pinch = Math.max(0.08, 1 - t * 0.78);
        core.scale.set(0.28 * pinch, len, 0.28 * pinch);
        outer.scale.set(0.86 * (1 + t * 0.35), len, 0.86 * (1 + t * 0.35));
        for (const r of rings) {
          r.position.y += dt * 12;
          r.scale.setScalar(0.95 + t * 0.9);
        }
      },
      cleanup: () => {
        this.group.remove(beamGroup);
        coreMat.dispose();
        outerMat.dispose();
      },
    });
  }

  private spawnExpandingSphere(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    color: number,
    duration: number,
    wireframe: boolean,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: wireframe ? 0.58 : 0.72,
      wireframe,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sphereGeoOuter, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.25);
    this.group.add(mesh);

    this.transients.push({
      mesh,
      age: 0,
      duration,
      update: (t) => {
        const ease = 1 - Math.pow(1 - t, 2);
        mesh.scale.setScalar(0.25 + ease * maxRadius);
        mat.opacity = (wireframe ? 0.58 : 0.72) * (1 - t);
      },
      cleanup: () => {
        this.group.remove(mesh);
        mat.dispose();
      },
    });
  }

  private spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speed: number,
    maxAge: number,
    useShards: boolean,
  ): void {
    const actualCount = this.lowQuality ? Math.max(2, Math.ceil(count * 0.55)) : count;
    // Cap particle pool for rock-solid 60 FPS
    if (this.particles.length > 90) return;

    for (let i = 0; i < actualCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(useShards ? this.shardGeo : this.sparkGeo, mat);
      mesh.position.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.65;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.4,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        rotVx: (Math.random() - 0.5) * 14,
        rotVy: (Math.random() - 0.5) * 14,
        gravity: useShards ? -14 : -9,
        age: 0,
        maxAge: maxAge * (0.75 + Math.random() * 0.45),
        mat,
      });
    }
  }

  update(dtSec: number): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    this.timeSec += dt;

    // Swirl smoke textures & rotate equatorial rings
    this.textures.smokeSwirlOmen.offset.x = (this.textures.smokeSwirlOmen.offset.x + dt * 0.08) % 1;
    this.textures.smokeSwirlOmen.offset.y = (this.textures.smokeSwirlOmen.offset.y + dt * 0.04) % 1;
    this.textures.smokeSwirlJett.offset.x = (this.textures.smokeSwirlJett.offset.x - dt * 0.07) % 1;

    for (const vis of this.smokes.values()) {
      vis.group.rotation.y += dt * (vis.kind === 'omen' ? 0.35 : -0.42);
      for (let i = 0; i < vis.rings.length; i++) {
        const ring = vis.rings[i];
        if (ring) {
          ring.rotation.z += dt * (i % 2 === 0 ? 1.1 : -0.9);
        }
      }
    }

    // Ice wall bullet impact jitter
    for (const vis of this.iceWalls.values()) {
      if (vis.jitterTimer > 0) {
        vis.jitterTimer = Math.max(0, vis.jitterTimer - dt);
        const amp = (vis.jitterTimer / 0.12) * 0.045;
        vis.group.position.set(
          vis.basePos.x + (Math.random() - 0.5) * amp,
          vis.basePos.y,
          vis.basePos.z + (Math.random() - 0.5) * amp,
        );
      } else {
        vis.group.position.copy(vis.basePos);
      }
    }

    // Animate Phoenix flames flickering
    for (const vis of this.fires.values()) {
      for (let i = 0; i < vis.flames.length; i++) {
        const f = vis.flames[i];
        if (f) {
          const flick = 0.88 + Math.sin(this.timeSec * 14 + vis.phaseOffset + i * 1.3) * 0.14;
          f.scale.y = (vis.kind === 'wall_seg' ? 2.8 : 1.25) * flick;
        }
      }
    }

    // Pulse Sova recon bolt beacons
    for (const vis of this.reconBolts.values()) {
      vis.beacon.rotation.y += dt * 3.5;
      const s = 1.15 + Math.sin(this.timeSec * 9) * 0.28;
      vis.beacon.scale.setScalar(s);
    }

    // Animate Phoenix Run It Back anchors & Omen Shades
    for (const g of this.phoenixAnchors.values()) {
      g.rotation.y += dt * 2.2;
    }
    for (const g of this.omenShades.values()) {
      g.rotation.y += dt * 1.4;
    }

    // Animate Spike rings & floor beep shockwave
    if (this.spikeGroup.visible) {
      this.spikeRingA.rotation.z += dt * 2.8;
      this.spikeRingB.rotation.y -= dt * 3.6;
      if (this.spikePulseTimer > 0) {
        this.spikePulseTimer = Math.max(0, this.spikePulseTimer - dt);
        const t = 1 - this.spikePulseTimer / 0.42;
        this.spikePulseRing.scale.setScalar(0.35 + t * 2.8);
        this.spikePulseMat.opacity = (1 - t) * 0.85;
      } else {
        this.spikePulseMat.opacity = 0;
      }
    }

    // Pulse placement ghosts subtly
    const ghostPulse = 0.28 + Math.sin(this.timeSec * 5.5) * 0.08;
    this.ghostIceMat.opacity = ghostPulse;
    this.ghostSmokeMat.opacity = ghostPulse * 0.85;
    this.ghostTp.rotation.y += dt * 2.0;

    // Update transient effects
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const fx = this.transients[i];
      if (!fx) continue;
      fx.age += dt;
      if (fx.age >= fx.duration) {
        fx.cleanup();
        this.transients.splice(i, 1);
      } else {
        fx.update(fx.age / fx.duration, dt);
      }
    }

    // Update burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      if (!pt) continue;
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.group.remove(pt.mesh);
        pt.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.04, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += pt.rotVx * dt;
      pt.mesh.rotation.y += pt.rotVy * dt;
      pt.mat.opacity = 1 - pt.age / pt.maxAge;
    }
  }

  dispose(): void {
    for (const vis of this.smokes.values()) {
      vis.outerMat.dispose();
      vis.innerMat.dispose();
      for (const r of vis.rings) {
        if (r.material instanceof THREE.Material) r.material.dispose();
      }
    }
    this.smokes.clear();

    for (const vis of this.iceWalls.values()) {
      vis.iceMat.dispose();
      vis.crackMat.dispose();
    }
    this.iceWalls.clear();

    const disposeGroupMats = (map: Map<string, { group: THREE.Group } | THREE.Group>) => {
      for (const item of map.values()) {
        const g = item instanceof THREE.Group ? item : item.group;
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
      }
      map.clear();
    };
    disposeGroupMats(this.fires);
    disposeGroupMats(this.slows);
    disposeGroupMats(this.reconBolts);
    disposeGroupMats(this.phoenixAnchors);
    disposeGroupMats(this.omenShades);

    for (const vis of this.projectiles.values()) {
      vis.trailGeom.dispose();
      if (vis.trailLine.material instanceof THREE.Material) vis.trailLine.material.dispose();
      vis.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
      });
    }
    this.projectiles.clear();

    for (const fx of this.transients) fx.cleanup();
    this.transients.length = 0;

    for (const pt of this.particles) {
      this.group.remove(pt.mesh);
      pt.mat.dispose();
    }
    this.particles.length = 0;

    for (const g of this.ownGeometries) g.dispose();
    for (const m of this.ownMaterials) m.dispose();
  }
}
