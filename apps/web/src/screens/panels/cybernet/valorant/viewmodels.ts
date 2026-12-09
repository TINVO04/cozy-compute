import * as THREE from 'three';
import { VAL_AGENTS, type ValAbilitySlot, type ValAgentId, type ValWeaponId } from '@cozy/game-data';

export interface ViewmodelFrameInput {
  dtSec: number;
  weaponId: ValWeaponId;
  agentId: ValAgentId;
  equippedAbility: ValAbilitySlot | null;
  bladeStormKnives: number;
  huntersFuryActive: boolean;
  adsZoom: number;
  movingSpeed: number;
  grounded: boolean;
  crouch: boolean;
  cameraYaw: number;
  visible: boolean;
}

interface BuiltModel {
  group: THREE.Group;
  muzzlePoint: THREE.Vector3;
  accentMeshes: THREE.Mesh[];
  cylinderMesh?: THREE.Object3D;
}

function addPart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  return mesh;
}

function createGlovedArm(
  side: 'left' | 'right',
  sleeveMat: THREE.MeshStandardMaterial,
  gloveMat: THREE.MeshStandardMaterial,
  cuffMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const s = side === 'right' ? 1 : -1;

  // Forearm sleeve
  addPart(
    g,
    new THREE.BoxGeometry(0.085, 0.082, 0.34),
    sleeveMat,
    [0, -0.02, 0.22],
    [0.14, s * -0.14, s * 0.08],
  );
  // Stylized glowing/colored cuff band
  addPart(g, new THREE.BoxGeometry(0.092, 0.088, 0.042), cuffMat, [0, -0.002, 0.07], [0.12, s * -0.1, 0]);
  // Tactical gloved palm
  addPart(g, new THREE.BoxGeometry(0.072, 0.068, 0.095), gloveMat, [0, 0.006, 0.0]);
  // Thumb & finger knuckles
  addPart(
    g,
    new THREE.BoxGeometry(0.026, 0.03, 0.055),
    gloveMat,
    [s * -0.036, 0.024, -0.02],
    [0.2, s * 0.35, 0],
  );

  return g;
}

export class ValorantViewmodelRig {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly root: THREE.Group;
  private readonly animPivot: THREE.Group;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly muzzleLight: THREE.PointLight;
  private readonly muzzleFlashGroup: THREE.Group;

  private readonly sleeveMat: THREE.MeshStandardMaterial;
  private readonly gloveMat: THREE.MeshStandardMaterial;
  private readonly cuffMat: THREE.MeshStandardMaterial;

  private readonly weaponModels: Record<ValWeaponId, BuiltModel>;
  private readonly abilityModels: Record<ValAgentId, THREE.Group>;
  private readonly kunaiGroup: THREE.Group;
  private readonly kunaiBlades: THREE.Object3D[] = [];
  private readonly bowArrowGlow: THREE.MeshStandardMaterial;
  private readonly abilitySpinners: THREE.Object3D[] = [];

  private currentWeapon: ValWeaponId = 'vandal';
  private currentAgent: ValAgentId = 'jett';
  private currentAbility: ValAbilitySlot | null = null;

  private bobPhase = 0;
  private idleTime = 0;
  private recoilAmount = 0;
  private recoilVel = 0;
  private muzzleTimer = 0;
  private slashTimer = 0;
  private equipProgress = 1;
  private reloadTimer = 0;
  private reloadDuration = 1.5;
  private inspectTimer = 0;
  private inspectDuration = 2.4;
  private currentAdsBlend = 0;
  private lastGrounded = true;
  private landDip = 0;
  private cylinderAngle = 0;

  private readonly disposableGeometries = new Set<THREE.BufferGeometry>();
  private readonly disposableMaterials = new Set<THREE.Material>();

  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.02, 12);

    // Warm golden-hour Ascent viewmodel lighting
    const hemi = new THREE.HemisphereLight(0xcce6ff, 0x7c5f46, 0.95);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    this.sunLight.position.set(2.4, 3.2, 1.6);
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.6);
    rimLight.position.set(-2.5, 1.2, -1.8);
    this.scene.add(rimLight);

    this.root = new THREE.Group();
    this.animPivot = new THREE.Group();
    this.root.add(this.animPivot);
    this.scene.add(this.root);

    // Dynamic agent glove/sleeve materials
    this.sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.72,
      metalness: 0.12,
    });
    this.gloveMat = new THREE.MeshStandardMaterial({
      color: 0x18202c,
      roughness: 0.65,
      metalness: 0.2,
    });
    this.cuffMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.4,
    });

    this.bowArrowGlow = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.2,
    });

    // Build all 9 stylized weapons
    this.weaponModels = {
      knife: this.buildKnife(),
      classic: this.buildClassic(),
      ghost: this.buildGhost(),
      sheriff: this.buildSheriff(),
      spectre: this.buildSpectre(),
      guardian: this.buildGuardian(),
      phantom: this.buildPhantom(),
      vandal: this.buildVandal(),
      operator: this.buildOperator(),
    };
    for (const model of Object.values(this.weaponModels)) {
      model.group.visible = false;
      this.animPivot.add(model.group);
    }

    // Build all 5 agent ability hand rigs + Jett Blade Storm 5-kunai fan
    this.kunaiGroup = this.buildJettKunaiFan();
    this.kunaiGroup.visible = false;
    this.animPivot.add(this.kunaiGroup);

    this.abilityModels = {
      jett: this.buildJettWindHands(),
      phoenix: this.buildPhoenixFlameHands(),
      omen: this.buildOmenShadowHands(),
      sova: this.buildSovaBowHands(),
      sage: this.buildSageOrbHands(),
    };
    for (const g of Object.values(this.abilityModels)) {
      g.visible = false;
      this.animPivot.add(g);
    }

    // 3D Starburst Muzzle Flash + Dynamic Muzzle PointLight
    this.muzzleFlashGroup = this.buildMuzzleFlash();
    this.muzzleFlashGroup.visible = false;
    this.animPivot.add(this.muzzleFlashGroup);

    this.muzzleLight = new THREE.PointLight(0xffb454, 0, 2.8);
    this.animPivot.add(this.muzzleLight);

    // Collect geometries & materials for guaranteed cleanup
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        this.disposableGeometries.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) this.disposableMaterials.add(m);
        } else {
          this.disposableMaterials.add(obj.material);
        }
      }
    });

    this.applyAgentPalette('jett');
  }

  private makeMat(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial(params);
    this.disposableMaterials.add(m);
    return m;
  }

  private buildMuzzleFlash(): THREE.Group {
    const g = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffb74d,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposableMaterials.add(outerMat);
    this.disposableMaterials.add(coreMat);

    // Crossed starburst fins
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 4), outerMat);
      fin.rotation.x = -Math.PI / 2;
      fin.rotation.z = (i * Math.PI) / 3;
      fin.position.z = -0.07;
      g.add(fin);
    }
    const flare = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), coreMat);
    g.add(flare);
    return g;
  }

  private buildKnife(): BuiltModel {
    const group = new THREE.Group();
    const darkCarbon = this.makeMat({ color: 0x161d29, roughness: 0.35, metalness: 0.78 });
    const bladeSteel = this.makeMat({ color: 0xdbe4f0, roughness: 0.22, metalness: 0.92 });
    const crimsonEdge = this.makeMat({
      color: 0xff4655,
      emissive: 0xff2e43,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.6,
    });

    // Right arm holding combat knife forward
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.03, -0.07, 0.08);
    group.add(rightArm);

    // Poised left guard hand
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.46, -0.14, 0.06);
    leftArm.rotation.set(0.2, 0.45, -0.25);
    group.add(leftArm);

    // Handle + finger pommel ring
    const bladeRoot = new THREE.Group();
    bladeRoot.position.set(0.0, -0.02, -0.04);
    bladeRoot.rotation.set(0.18, 0.22, -0.42);
    group.add(bladeRoot);

    addPart(bladeRoot, new THREE.BoxGeometry(0.026, 0.032, 0.13), darkCarbon, [0, 0, 0.06]);
    addPart(
      bladeRoot,
      new THREE.TorusGeometry(0.02, 0.006, 8, 16),
      crimsonEdge,
      [0, 0, 0.135],
      [0, Math.PI / 2, 0],
    );
    // Guard crosspiece
    addPart(bladeRoot, new THREE.BoxGeometry(0.048, 0.016, 0.02), darkCarbon, [0, 0.01, -0.005]);
    // Tapered curved combat blade
    addPart(
      bladeRoot,
      new THREE.BoxGeometry(0.012, 0.036, 0.19),
      darkCarbon,
      [0, 0.012, -0.105],
      [0.06, 0, 0],
    );
    addPart(
      bladeRoot,
      new THREE.BoxGeometry(0.006, 0.014, 0.21),
      bladeSteel,
      [0, 0.029, -0.118],
      [0.08, 0, 0],
    );
    const tip = addPart(
      bladeRoot,
      new THREE.ConeGeometry(0.019, 0.085, 4),
      bladeSteel,
      [0, 0.024, -0.235],
      [-Math.PI / 2 + 0.1, 0, Math.PI / 4],
    );
    const glowStripe = addPart(
      bladeRoot,
      new THREE.BoxGeometry(0.015, 0.008, 0.14),
      crimsonEdge,
      [0, 0.012, -0.095],
      [0.06, 0, 0],
    );

    return { group, muzzlePoint: new THREE.Vector3(0, 0, -0.3), accentMeshes: [glowStripe, tip] };
  }

  private buildClassic(): BuiltModel {
    const group = new THREE.Group();
    const slate = this.makeMat({ color: 0x3b4759, roughness: 0.42, metalness: 0.65 });
    const darkGrip = this.makeMat({ color: 0x161d27, roughness: 0.72, metalness: 0.25 });
    const amberSight = this.makeMat({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.015, -0.11, 0.11);
    group.add(rightArm);

    // Slide & lower frame
    addPart(group, new THREE.BoxGeometry(0.044, 0.044, 0.24), slate, [0, 0.02, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.026, 0.2), darkGrip, [0, -0.012, -0.05]);
    // Angled pistol grip
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.058), darkGrip, [0, -0.072, 0.02], [-0.26, 0, 0]);
    // Barrel bore & tritium amber sights
    addPart(
      group,
      new THREE.CylinderGeometry(0.011, 0.011, 0.04, 10),
      darkGrip,
      [0, 0.02, -0.195],
      [Math.PI / 2, 0, 0],
    );
    const s1 = addPart(group, new THREE.BoxGeometry(0.008, 0.012, 0.01), amberSight, [0, 0.047, -0.175]);
    addPart(group, new THREE.BoxGeometry(0.01, 0.01, 0.01), amberSight, [-0.012, 0.046, 0.035]);
    addPart(group, new THREE.BoxGeometry(0.01, 0.01, 0.01), amberSight, [0.012, 0.046, 0.035]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.02, -0.24), accentMeshes: [s1] };
  }

  private buildGhost(): BuiltModel {
    const group = new THREE.Group();
    const obsidian = this.makeMat({ color: 0x161d29, roughness: 0.36, metalness: 0.72 });
    const suppressorMat = this.makeMat({ color: 0x222c3c, roughness: 0.45, metalness: 0.68 });
    const cyanLed = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.015, -0.11, 0.12);
    group.add(rightArm);

    // Sleek elongated matte black slide
    addPart(group, new THREE.BoxGeometry(0.04, 0.042, 0.27), obsidian, [0, 0.02, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.036, 0.024, 0.22), suppressorMat, [0, -0.01, -0.055]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.115, 0.055), obsidian, [0, -0.072, 0.025], [-0.28, 0, 0]);
    // Long cylindrical tactical suppressor
    addPart(
      group,
      new THREE.CylinderGeometry(0.018, 0.018, 0.22, 14),
      suppressorMat,
      [0, 0.022, -0.31],
      [Math.PI / 2, 0, 0],
    );
    // Cyan accent LED strips on slide
    const led1 = addPart(group, new THREE.BoxGeometry(0.043, 0.007, 0.16), cyanLed, [0, 0.028, -0.08]);
    const led2 = addPart(group, new THREE.TorusGeometry(0.019, 0.003, 6, 14), cyanLed, [0, 0.022, -0.24]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.022, -0.44), accentMeshes: [led1, led2] };
  }

  private buildSheriff(): BuiltModel {
    const group = new THREE.Group();
    const chrome = this.makeMat({ color: 0xd8e0ea, roughness: 0.22, metalness: 0.92 });
    const obsidian = this.makeMat({ color: 0x1a1f2e, roughness: 0.45, metalness: 0.65 });
    const woodGrip = this.makeMat({ color: 0x6b3a22, roughness: 0.72, metalness: 0.08 });
    const violetRune = this.makeMat({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.015, -0.11, 0.11);
    group.add(rightArm);

    // Heavy frame & vent-ribbed barrel
    addPart(group, new THREE.BoxGeometry(0.044, 0.052, 0.25), chrome, [0, 0.026, -0.16]);
    addPart(group, new THREE.BoxGeometry(0.028, 0.018, 0.23), obsidian, [0, 0.056, -0.16]);
    addPart(group, new THREE.BoxGeometry(0.046, 0.084, 0.12), obsidian, [0, 0.008, -0.01]);
    // Fluted 6-shot revolving cylinder
    const cylinder = new THREE.Group();
    cylinder.position.set(0, 0.018, -0.035);
    addPart(
      cylinder,
      new THREE.CylinderGeometry(0.034, 0.034, 0.08, 12),
      chrome,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(
        cylinder,
        new THREE.CylinderGeometry(0.007, 0.007, 0.084, 6),
        obsidian,
        [Math.cos(a) * 0.028, Math.sin(a) * 0.028, 0],
        [Math.PI / 2, 0, 0],
      );
    }
    group.add(cylinder);

    // Grip & glowing violet rune inlays
    addPart(group, new THREE.BoxGeometry(0.038, 0.12, 0.056), woodGrip, [0, -0.07, 0.035], [-0.34, 0, 0]);
    const rune = addPart(group, new THREE.BoxGeometry(0.047, 0.009, 0.14), violetRune, [0, 0.028, -0.18]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.03, -0.31),
      accentMeshes: [rune],
      cylinderMesh: cylinder,
    };
  }

  private buildSpectre(): BuiltModel {
    const group = new THREE.Group();
    const darkBody = this.makeMat({ color: 0x1e293b, roughness: 0.42, metalness: 0.64 });
    const slate = this.makeMat({ color: 0x334155, roughness: 0.48, metalness: 0.55 });
    const tealAccent = this.makeMat({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.02, -0.12, 0.14);
    group.add(rightArm);
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.14, -0.14, -0.12);
    leftArm.rotation.set(0.18, 0.52, -0.2);
    group.add(leftArm);

    // Compact SMG receiver
    addPart(group, new THREE.BoxGeometry(0.056, 0.082, 0.34), darkBody, [0, 0.015, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.048, 0.026, 0.3), slate, [0, 0.062, -0.07]);
    // Angled extended SMG magazine
    addPart(group, new THREE.BoxGeometry(0.03, 0.16, 0.04), darkBody, [0, -0.09, -0.14], [0.18, 0, 0]);
    // Foregrip + rear pistol grip
    addPart(group, new THREE.BoxGeometry(0.034, 0.1, 0.048), darkBody, [0, -0.07, 0.03], [-0.26, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.028, 0.075, 0.034), slate, [0, -0.055, -0.22], [0.24, 0, 0]);
    // Chunky tactical suppressor with glowing teal ring
    addPart(
      group,
      new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14),
      slate,
      [0, 0.02, -0.36],
      [Math.PI / 2, 0, 0],
    );
    const ring = addPart(group, new THREE.TorusGeometry(0.025, 0.004, 8, 16), tealAccent, [0, 0.02, -0.3]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.059, 0.01, 0.2), tealAccent, [0, 0.028, -0.08]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.02, -0.5), accentMeshes: [ring, stripe] };
  }

  private buildGuardian(): BuiltModel {
    const group = new THREE.Group();
    const porcelain = this.makeMat({ color: 0xeef2f7, roughness: 0.3, metalness: 0.38 });
    const gold = this.makeMat({ color: 0xeab308, roughness: 0.24, metalness: 0.88 });
    const obsidian = this.makeMat({ color: 0x1e2533, roughness: 0.5, metalness: 0.6 });
    const holoGlass = this.makeMat({
      color: 0xa78bfa,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.65,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.02, -0.12, 0.15);
    group.add(rightArm);
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.15, -0.14, -0.18);
    leftArm.rotation.set(0.14, 0.48, -0.16);
    group.add(leftArm);

    // Long DMR chassis & white/gold barrel shroud
    addPart(group, new THREE.BoxGeometry(0.052, 0.072, 0.44), obsidian, [0, 0.01, -0.1]);
    addPart(group, new THREE.BoxGeometry(0.056, 0.044, 0.36), porcelain, [0, 0.026, -0.24]);
    addPart(
      group,
      new THREE.CylinderGeometry(0.014, 0.016, 0.32, 12),
      gold,
      [0, 0.028, -0.52],
      [Math.PI / 2, 0, 0],
    );
    // Box DMR mag & stock
    addPart(group, new THREE.BoxGeometry(0.032, 0.1, 0.062), obsidian, [0, -0.07, -0.15]);
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.048), obsidian, [0, -0.075, 0.04], [-0.28, 0, 0]);
    // Elevated holographic reflex sight
    addPart(group, new THREE.BoxGeometry(0.042, 0.016, 0.095), gold, [0, 0.056, -0.06]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.04, 0.055), obsidian, [-0.019, 0.08, -0.06]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.04, 0.055), obsidian, [0.019, 0.08, -0.06]);
    const lens = addPart(group, new THREE.BoxGeometry(0.032, 0.032, 0.005), holoGlass, [0, 0.08, -0.06]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.028, -0.7), accentMeshes: [lens] };
  }

  private buildPhantom(): BuiltModel {
    const group = new THREE.Group();
    const charcoal = this.makeMat({ color: 0x1b2333, roughness: 0.38, metalness: 0.72 });
    const slateTrim = this.makeMat({ color: 0x334155, roughness: 0.42, metalness: 0.65 });
    const cyanGlow = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const holoGlass = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.52,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.02, -0.12, 0.15);
    group.add(rightArm);
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.15, -0.14, -0.18);
    leftArm.rotation.set(0.15, 0.48, -0.18);
    group.add(leftArm);

    // Sleek futuristic silenced assault rifle body
    addPart(group, new THREE.BoxGeometry(0.054, 0.078, 0.46), charcoal, [0, 0.012, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.046, 0.024, 0.42), slateTrim, [0, 0.056, -0.14]);
    // Tapered cylindrical Phantom suppressor
    addPart(
      group,
      new THREE.CylinderGeometry(0.021, 0.024, 0.28, 16),
      slateTrim,
      [0, 0.022, -0.48],
      [Math.PI / 2, 0, 0],
    );
    // Curved mag & ergonomic pistol grip
    addPart(group, new THREE.BoxGeometry(0.032, 0.135, 0.058), charcoal, [0, -0.088, -0.18], [0.2, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.11, 0.05), charcoal, [0, -0.075, 0.04], [-0.28, 0, 0]);
    // Glowing cyan accent stripes along receiver & suppressor collar
    const stripe = addPart(group, new THREE.BoxGeometry(0.058, 0.01, 0.34), cyanGlow, [0, 0.028, -0.16]);
    const collar = addPart(group, new THREE.TorusGeometry(0.024, 0.004, 8, 16), cyanGlow, [0, 0.022, -0.37]);
    // Holographic sight frame
    addPart(group, new THREE.BoxGeometry(0.044, 0.014, 0.09), charcoal, [0, 0.072, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.036, 0.05), slateTrim, [-0.02, 0.094, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.036, 0.05), slateTrim, [0.02, 0.094, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.046, 0.006, 0.05), slateTrim, [0, 0.112, -0.07]);
    const glass = addPart(group, new THREE.BoxGeometry(0.034, 0.03, 0.004), holoGlass, [0, 0.094, -0.07]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.022, -0.64), accentMeshes: [stripe, collar, glass] };
  }

  private buildVandal(): BuiltModel {
    const group = new THREE.Group();
    // Iconic VALORANT Prime Obsidian & Gold Vandal!
    const obsidian = this.makeMat({ color: 0x151b26, roughness: 0.34, metalness: 0.78 });
    const primeWhite = this.makeMat({ color: 0xeef2f7, roughness: 0.28, metalness: 0.45 });
    const goldTrim = this.makeMat({ color: 0xf5b942, roughness: 0.22, metalness: 0.92 });
    const energyRail = this.makeMat({
      color: 0xff4655,
      emissive: 0xff4655,
      emissiveIntensity: 1.3,
      roughness: 0.2,
    });
    const energyGold = this.makeMat({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.02, -0.12, 0.15);
    group.add(rightArm);
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.15, -0.14, -0.18);
    leftArm.rotation.set(0.15, 0.48, -0.18);
    group.add(leftArm);

    // Heavy angular tactical receiver + Prime upper white armor shroud
    addPart(group, new THREE.BoxGeometry(0.058, 0.084, 0.46), obsidian, [0, 0.012, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.052, 0.034, 0.38), primeWhite, [0, 0.048, -0.16]);
    // Gold geometric cheek & forend trims
    addPart(group, new THREE.BoxGeometry(0.062, 0.016, 0.32), goldTrim, [0, 0.036, -0.18]);
    // Glowing Prime energy crystal core rail along top spine
    const rail = addPart(group, new THREE.BoxGeometry(0.02, 0.016, 0.34), energyGold, [0, 0.068, -0.17]);
    // Exposed barrel + aggressive muzzle brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.015, 0.017, 0.24, 12),
      obsidian,
      [0, 0.026, -0.46],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.036, 0.034, 0.065), goldTrim, [0, 0.026, -0.59]);
    // Iconic curved AK/Vandal banana magazine
    addPart(group, new THREE.BoxGeometry(0.034, 0.11, 0.06), obsidian, [0, -0.075, -0.17], [0.16, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.085, 0.055), goldTrim, [0, -0.155, -0.195], [0.36, 0, 0]);
    // Grip
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.052), obsidian, [0, -0.075, 0.04], [-0.28, 0, 0]);
    // Crisp crimson holographic optic
    addPart(group, new THREE.BoxGeometry(0.044, 0.014, 0.085), obsidian, [0, 0.078, -0.05]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.034, 0.045), goldTrim, [-0.019, 0.098, -0.05]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.034, 0.045), goldTrim, [0.019, 0.098, -0.05]);
    const dot = addPart(group, new THREE.SphereGeometry(0.006, 8, 8), energyRail, [0, 0.096, -0.05]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.026, -0.64), accentMeshes: [rail, dot] };
  }

  private buildOperator(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x1c2432, roughness: 0.36, metalness: 0.8 });
    const slate = this.makeMat({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
    const crimsonIon = this.makeMat({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.25,
      roughness: 0.22,
    });
    const lensMat = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.1,
      metalness: 0.9,
    });

    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.025, -0.13, 0.16);
    group.add(rightArm);
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.15, -0.15, -0.22);
    leftArm.rotation.set(0.14, 0.45, -0.16);
    group.add(leftArm);

    // Massive anti-materiel sniper receiver
    addPart(group, new THREE.BoxGeometry(0.064, 0.092, 0.56), gunmetal, [0, 0.012, -0.14]);
    addPart(group, new THREE.BoxGeometry(0.058, 0.032, 0.48), slate, [0, 0.062, -0.18]);
    // Thick long fluted barrel + heavy muzzle brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.02, 0.023, 0.46, 14),
      gunmetal,
      [0, 0.034, -0.64],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.052, 0.044, 0.09), slate, [0, 0.034, -0.9]);
    // Folded bipod rails
    addPart(
      group,
      new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8),
      slate,
      [-0.04, -0.025, -0.45],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8),
      slate,
      [0.04, -0.025, -0.45],
      [Math.PI / 2, 0, 0],
    );
    // Large multi-lens sniper scope tube
    addPart(group, new THREE.BoxGeometry(0.026, 0.035, 0.03), slate, [0, 0.088, -0.04]);
    addPart(group, new THREE.BoxGeometry(0.026, 0.035, 0.03), slate, [0, 0.088, -0.2]);
    addPart(
      group,
      new THREE.CylinderGeometry(0.026, 0.022, 0.34, 16),
      gunmetal,
      [0, 0.118, -0.13],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.034, 0.026, 0.075, 16),
      slate,
      [0, 0.118, -0.32],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.022, 0.022, 0.008, 14),
      lensMat,
      [0, 0.118, 0.04],
      [Math.PI / 2, 0, 0],
    );
    // Glowing crimson-ion side rails
    const ion = addPart(group, new THREE.BoxGeometry(0.068, 0.012, 0.42), crimsonIon, [0, 0.034, -0.18]);
    // Heavy mag & grip
    addPart(group, new THREE.BoxGeometry(0.042, 0.085, 0.09), gunmetal, [0, -0.068, -0.18]);
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.052), gunmetal, [0, -0.078, 0.05], [-0.28, 0, 0]);

    return { group, muzzlePoint: new THREE.Vector3(0, 0.034, -0.96), accentMeshes: [ion] };
  }

  private buildJettKunaiFan(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.34, -0.16, 0.08);
    leftArm.rotation.set(0.2, 0.42, -0.32);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.18, -0.16, 0.08);
    rightArm.rotation.set(0.2, -0.36, 0.28);
    group.add(rightArm);

    const bladeMat = this.makeMat({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.15,
      metalness: 0.85,
    });
    const ringMat = this.makeMat({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.8 });

    for (let i = 0; i < 5; i++) {
      const k = new THREE.Group();
      const angle = (i - 2) * 0.26;
      k.position.set(-0.08 + Math.sin(angle) * 0.22, -0.02 + Math.cos(angle) * 0.07, -0.14);
      k.rotation.set(-0.25, -angle * 0.4, -angle);
      addPart(
        k,
        new THREE.ConeGeometry(0.015, 0.15, 4),
        bladeMat,
        [0, 0, -0.08],
        [-Math.PI / 2, 0, Math.PI / 4],
      );
      addPart(
        k,
        new THREE.CylinderGeometry(0.005, 0.005, 0.06, 8),
        ringMat,
        [0, 0, 0.02],
        [Math.PI / 2, 0, 0],
      );
      addPart(k, new THREE.TorusGeometry(0.012, 0.003, 6, 12), ringMat, [0, 0, 0.058]);
      group.add(k);
      this.kunaiBlades.push(k);
    }

    return group;
  }

  private buildJettWindHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.28, -0.16, 0.08);
    leftArm.rotation.set(0.26, 0.46, -0.35);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.14, -0.16, 0.08);
    rightArm.rotation.set(0.26, -0.46, 0.35);
    group.add(rightArm);

    const orbGroup = new THREE.Group();
    orbGroup.position.set(-0.07, -0.02, -0.14);
    const coreMat = this.makeMat({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.85,
    });
    const swirlMat = this.makeMat({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.78,
    });
    addPart(orbGroup, new THREE.IcosahedronGeometry(0.072, 1), coreMat, [0, 0, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.105, 0.009, 8, 22), swirlMat, [0, 0, 0], [0.6, 0.4, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.095, 0.007, 8, 22), swirlMat, [0, 0, 0], [-0.8, 0.3, 0.6]);
    group.add(orbGroup);
    this.abilitySpinners.push(orbGroup);
    return group;
  }

  private buildPhoenixFlameHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.32, -0.17, 0.1);
    leftArm.rotation.set(0.24, 0.38, -0.28);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.12, -0.15, 0.08);
    rightArm.rotation.set(0.32, -0.32, 0.22);
    group.add(rightArm);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(-0.04, -0.01, -0.14);
    const hotCore = this.makeMat({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    const outerFire = this.makeMat({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.72,
    });
    addPart(flameGroup, new THREE.DodecahedronGeometry(0.068, 0), hotCore, [0, 0, 0]);
    addPart(flameGroup, new THREE.OctahedronGeometry(0.098, 0), outerFire, [0, 0.015, 0]);
    addPart(flameGroup, new THREE.TorusGeometry(0.115, 0.008, 6, 18), hotCore, [0, 0, 0], [1.1, 0.4, 0]);
    group.add(flameGroup);
    this.abilitySpinners.push(flameGroup);
    return group;
  }

  private buildOmenShadowHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.28, -0.15, 0.08);
    leftArm.rotation.set(0.3, 0.42, -0.3);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.14, -0.15, 0.08);
    rightArm.rotation.set(0.3, -0.42, 0.3);
    group.add(rightArm);

    const voidGroup = new THREE.Group();
    voidGroup.position.set(-0.07, 0.0, -0.14);
    const voidCore = this.makeMat({
      color: 0x0f0a24,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const violetArc = this.makeMat({
      color: 0xa78bfa,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.85,
    });
    addPart(voidGroup, new THREE.SphereGeometry(0.068, 14, 12), voidCore, [0, 0, 0]);
    addPart(voidGroup, new THREE.TorusGeometry(0.105, 0.01, 8, 22), violetArc, [0, 0, 0], [0.5, 0.6, 0]);
    addPart(voidGroup, new THREE.TorusGeometry(0.12, 0.006, 8, 22), violetArc, [0, 0, 0], [-0.7, -0.3, 0.5]);
    group.add(voidGroup);
    this.abilitySpinners.push(voidGroup);
    return group;
  }

  private buildSovaBowHands(): THREE.Group {
    const group = new THREE.Group();
    const titanium = this.makeMat({ color: 0x263449, roughness: 0.32, metalness: 0.85 });
    const cyanLimb = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });

    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.22, -0.14, -0.02);
    leftArm.rotation.set(0.12, 0.32, -0.18);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.08, -0.1, 0.14);
    rightArm.rotation.set(0.1, -0.25, 0.12);
    group.add(rightArm);

    // High-tech curved compound bow in left hand
    const bow = new THREE.Group();
    bow.position.set(-0.14, -0.02, -0.18);
    bow.rotation.set(0, 0.12, -0.18);
    addPart(bow, new THREE.BoxGeometry(0.026, 0.15, 0.042), titanium, [0, 0, 0]);
    addPart(bow, new THREE.BoxGeometry(0.02, 0.22, 0.026), cyanLimb, [0, 0.16, 0.045], [-0.42, 0, 0]);
    addPart(bow, new THREE.BoxGeometry(0.02, 0.22, 0.026), cyanLimb, [0, -0.16, 0.045], [0.42, 0, 0]);
    // Bowstring
    addPart(bow, new THREE.CylinderGeometry(0.0025, 0.0025, 0.44, 6), this.bowArrowGlow, [0, 0, 0.12]);
    // Nocked glowing energy arrow
    addPart(
      bow,
      new THREE.CylinderGeometry(0.006, 0.006, 0.46, 8),
      this.bowArrowGlow,
      [0.015, 0.01, -0.06],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      bow,
      new THREE.ConeGeometry(0.022, 0.075, 4),
      this.bowArrowGlow,
      [0.015, 0.01, -0.31],
      [-Math.PI / 2, 0, Math.PI / 4],
    );
    group.add(bow);
    return group;
  }

  private buildSageOrbHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = createGlovedArm('left', this.sleeveMat, this.gloveMat, this.cuffMat);
    leftArm.position.set(-0.28, -0.16, 0.08);
    leftArm.rotation.set(0.28, 0.44, -0.34);
    group.add(leftArm);
    const rightArm = createGlovedArm('right', this.sleeveMat, this.gloveMat, this.cuffMat);
    rightArm.position.set(0.14, -0.16, 0.08);
    rightArm.rotation.set(0.28, -0.44, 0.34);
    group.add(rightArm);

    const orbGroup = new THREE.Group();
    orbGroup.position.set(-0.07, -0.01, -0.14);
    const jadeCore = this.makeMat({
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 1.3,
      roughness: 0.12,
      metalness: 0.35,
    });
    const jadeRing = this.makeMat({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.85,
    });
    addPart(orbGroup, new THREE.OctahedronGeometry(0.074, 1), jadeCore, [0, 0, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.11, 0.008, 8, 24), jadeRing, [0, 0, 0], [0.85, 0.2, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.11, 0.006, 8, 24), jadeRing, [0, 0, 0], [-0.4, 0.9, 0.3]);
    group.add(orbGroup);
    this.abilitySpinners.push(orbGroup);
    return group;
  }

  private applyAgentPalette(agentId: ValAgentId): void {
    const pal = VAL_AGENTS[agentId].palette;
    this.sleeveMat.color.set(pal.hood);
    this.cuffMat.color.set(pal.accent);
    this.cuffMat.emissive.set(pal.accent);
  }

  triggerShot(weaponId: ValWeaponId, recoilKick: number): void {
    if (weaponId === 'knife') {
      this.slashTimer = 0.28;
      return;
    }
    const kick = Math.max(0.012, Math.min(0.1, recoilKick * 2.4 + 0.025));
    this.recoilVel += kick * 12;
    this.recoilAmount = Math.min(0.14, this.recoilAmount + kick * 0.65);
    this.muzzleTimer = 0.058;
    this.inspectTimer = 0;

    if (weaponId === 'sheriff') {
      this.cylinderAngle += Math.PI / 3;
    }

    const model = this.weaponModels[weaponId];
    this.muzzleFlashGroup.position.copy(model.muzzlePoint);
    this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    const scale =
      weaponId === 'operator'
        ? 1.55
        : weaponId === 'phantom' || weaponId === 'ghost' || weaponId === 'spectre'
          ? 0.65
          : 1.05;
    this.muzzleFlashGroup.scale.setScalar(scale);
    this.muzzleLight.position.copy(model.muzzlePoint);
    this.muzzleLight.color.set(weaponId === 'phantom' || weaponId === 'ghost' ? 0x7dd3fc : 0xffbe66);
  }

  triggerReload(durationSec: number): void {
    this.reloadDuration = Math.max(0.4, durationSec);
    this.reloadTimer = this.reloadDuration;
    this.inspectTimer = 0;
  }

  triggerInspect(): void {
    if (this.reloadTimer > 0) return;
    this.inspectTimer = this.inspectDuration;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  update(input: ViewmodelFrameInput): void {
    const dt = Math.min(0.05, Math.max(0, input.dtSec));
    this.idleTime += dt;

    // Hide viewmodel cleanly if dead/spectator or Operator full sniper scope overlay active
    const hideForScope = input.weaponId === 'operator' && input.adsZoom >= 2.2 && !input.equippedAbility;
    this.root.visible = input.visible && !hideForScope;
    if (!this.root.visible) {
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
      return;
    }

    // Rotate viewmodel sun subtly with player yaw so weapon catches golden hour light realistically
    const sunAngle = -input.cameraYaw + 0.7;
    this.sunLight.position.set(Math.cos(sunAngle) * 3.0, 3.2, Math.sin(sunAngle) * 3.0);

    // Sync agent glove colors
    if (input.agentId !== this.currentAgent) {
      this.currentAgent = input.agentId;
      this.applyAgentPalette(input.agentId);
    }

    // Determine active visual rig (Blade Storm > Hunter's Fury > Equipped Ability > Weapon)
    const showBladeStorm = input.agentId === 'jett' && input.bladeStormKnives > 0;
    const showHuntersFury = input.agentId === 'sova' && input.huntersFuryActive;
    const effectiveAbility = showBladeStorm ? 'X' : showHuntersFury ? 'X' : input.equippedAbility;

    if (input.weaponId !== this.currentWeapon || effectiveAbility !== this.currentAbility) {
      this.currentWeapon = input.weaponId;
      this.currentAbility = effectiveAbility;
      this.equipProgress = 0;
      this.reloadTimer = 0;
      this.inspectTimer = 0;
    }

    // Toggle exact visible model
    for (const [id, m] of Object.entries(this.weaponModels) as [ValWeaponId, BuiltModel][]) {
      m.group.visible = effectiveAbility === null && id === input.weaponId;
    }
    this.kunaiGroup.visible = showBladeStorm;
    for (let i = 0; i < this.kunaiBlades.length; i++) {
      const blade = this.kunaiBlades[i];
      if (blade) {
        blade.visible = i < input.bladeStormKnives;
        blade.position.y = -0.02 + Math.cos((i - 2) * 0.26) * 0.07 + Math.sin(this.idleTime * 5 + i) * 0.01;
      }
    }
    for (const [id, g] of Object.entries(this.abilityModels) as [ValAgentId, THREE.Group][]) {
      g.visible = effectiveAbility !== null && !showBladeStorm && id === input.agentId;
    }
    this.bowArrowGlow.emissiveIntensity = showHuntersFury ? 2.4 : 1.25;

    // Spin floating ability orbs
    for (const spinner of this.abilitySpinners) {
      spinner.rotation.y += dt * 2.1;
      spinner.rotation.x = Math.sin(this.idleTime * 2.4) * 0.28;
    }

    // Sheriff cylinder smooth spin
    const sheriffModel = this.weaponModels.sheriff;
    if (sheriffModel.cylinderMesh) {
      sheriffModel.cylinderMesh.rotation.z +=
        (this.cylinderAngle - sheriffModel.cylinderMesh.rotation.z) * Math.min(1, dt * 16);
    }

    // Landing dip
    if (!this.lastGrounded && input.grounded) {
      this.landDip = 0.055;
    }
    this.lastGrounded = input.grounded;
    this.landDip = Math.max(0, this.landDip - dt * 0.28);

    // Equip raise easing
    this.equipProgress = Math.min(1, this.equipProgress + dt * 4.5);
    const equipEase = 1 - Math.pow(1 - this.equipProgress, 3);

    // ADS blend (smooth center-aim on rifles/DMR/SMG)
    const adsTarget = effectiveAbility === null && input.adsZoom > 1.05 ? 1 : 0;
    this.currentAdsBlend += (adsTarget - this.currentAdsBlend) * Math.min(1, dt * 14);

    // Walk bob & breathing
    const moveFactor = input.grounded ? Math.min(1, input.movingSpeed / 5.4) : 0;
    this.bobPhase += dt * (2.2 + moveFactor * 8.4);
    const bobAmp = (0.003 + moveFactor * 0.015) * (1 - this.currentAdsBlend * 0.72);
    const bobX = Math.sin(this.bobPhase) * bobAmp;
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.15;

    // Spring recoil decay
    const springForce = -this.recoilAmount * 140 - this.recoilVel * 18;
    this.recoilVel += springForce * dt;
    this.recoilAmount = Math.max(0, this.recoilAmount + this.recoilVel * dt);

    // Base anchor: hip-fire right-bottom vs ADS centered vs ability centered
    let baseX = 0.255;
    let baseY = -0.225;
    let baseZ = -0.45;
    let baseRotY = 0.045;
    if (effectiveAbility !== null) {
      baseX = 0.06;
      baseY = -0.22;
      baseZ = -0.42;
      baseRotY = 0;
    } else if (this.currentAdsBlend > 0.001) {
      baseX = THREE.MathUtils.lerp(0.255, 0.0, this.currentAdsBlend);
      baseY = THREE.MathUtils.lerp(-0.225, -0.105, this.currentAdsBlend);
      baseZ = THREE.MathUtils.lerp(-0.45, -0.32, this.currentAdsBlend);
      baseRotY = THREE.MathUtils.lerp(0.045, 0.0, this.currentAdsBlend);
    }

    // Crouch subtle tilt
    const crouchRoll = input.crouch && effectiveAbility === null ? 0.06 * (1 - this.currentAdsBlend) : 0;

    // Reload tilt-and-dip choreography
    let reloadDipY = 0;
    let reloadRollZ = 0;
    let reloadPitchX = 0;
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      const t = 1 - this.reloadTimer / this.reloadDuration;
      const curve = Math.sin(t * Math.PI);
      reloadDipY = -curve * 0.14;
      reloadRollZ = curve * 0.58;
      reloadPitchX = -curve * 0.34;
    }

    // Inspect spin-and-admire choreography ([Y])
    let inspectYawY = 0;
    let inspectRollZ = 0;
    let inspectX = 0;
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      const t = 1 - this.inspectTimer / this.inspectDuration;
      const env = Math.sin(t * Math.PI);
      inspectYawY = Math.sin(t * Math.PI * 2) * 0.55;
      inspectRollZ = env * 0.42;
      inspectX = -env * 0.08;
    }

    // Knife slash arc
    let slashX = 0;
    let slashZ = 0;
    let slashRotY = 0;
    let slashRotZ = 0;
    if (this.slashTimer > 0) {
      this.slashTimer = Math.max(0, this.slashTimer - dt);
      const t = 1 - this.slashTimer / 0.28;
      const swing = Math.sin(t * Math.PI);
      slashX = -swing * 0.22;
      slashZ = -swing * 0.16;
      slashRotY = swing * 0.85;
      slashRotZ = swing * 0.65;
    }

    this.root.position.set(
      baseX + bobX + inspectX + slashX,
      baseY + bobY - this.landDip - (1 - equipEase) * 0.26 + reloadDipY,
      baseZ + this.recoilAmount * 0.72 + slashZ,
    );

    this.animPivot.rotation.set(
      this.recoilAmount * 1.45 - (1 - equipEase) * 0.65 + reloadPitchX,
      baseRotY + inspectYawY + slashRotY,
      crouchRoll + reloadRollZ + inspectRollZ + slashRotZ,
    );

    // Muzzle flash decay
    if (this.muzzleTimer > 0) {
      this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
      const alpha = this.muzzleTimer / 0.058;
      this.muzzleFlashGroup.visible = effectiveAbility === null;
      this.muzzleLight.intensity = alpha * 3.5;
    } else {
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
    }
  }

  dispose(): void {
    for (const g of this.disposableGeometries) {
      g.dispose();
    }
    for (const m of this.disposableMaterials) {
      m.dispose();
    }
    this.disposableGeometries.clear();
    this.disposableMaterials.clear();
  }
}
