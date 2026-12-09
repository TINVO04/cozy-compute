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
  ejectPoint?: THREE.Vector3;
  accentMeshes: THREE.Mesh[];
  cylinderMesh?: THREE.Object3D;
  pumpMesh?: THREE.Object3D;
  pumpBaseZ?: number;
  rotaryBarrels?: THREE.Object3D;
  adsOffset?: [number, number, number];
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  age: number;
  maxAge: number;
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

interface ArmMaterials {
  sleeve: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  cuff: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
}

/**
 * Builds an anatomical sculpted first-person tactical forearm & fingerless gloved hand
 * with tapered cylindrical forearm, agent sleeve & gauntlet cuff, knuckle ridge,
 * articulated thumb & 4 curled fingers gripping the weapon or open for ability casting.
 */
function buildTacticalArm(
  side: 'left' | 'right',
  pose: 'grip' | 'cradle' | 'open',
  mats: ArmMaterials,
): THREE.Group {
  const g = new THREE.Group();
  const s = side === 'right' ? 1 : -1;

  // Tapered anatomical forearm sleeve extending back toward shoulder (+Z)
  addPart(
    g,
    new THREE.CylinderGeometry(0.036, 0.047, 0.36, 12),
    mats.sleeve,
    [s * 0.015, -0.025, 0.24],
    [Math.PI / 2 - 0.14, 0, s * 0.08],
    [1.06, 1.0, 0.88],
  );
  // Subtle tactical sleeve piping / bandage wrap accent along forearm
  addPart(
    g,
    new THREE.CylinderGeometry(0.04, 0.042, 0.038, 12),
    mats.trim,
    [s * 0.01, -0.014, 0.155],
    [Math.PI / 2 - 0.12, 0, s * 0.06],
    [1.08, 1.0, 0.9],
  );
  // Sculpted Agent wrist gauntlet cuff
  addPart(
    g,
    new THREE.CylinderGeometry(0.037, 0.039, 0.048, 12),
    mats.cuff,
    [s * 0.004, -0.004, 0.078],
    [Math.PI / 2 - 0.08, 0, 0],
    [1.08, 1.0, 0.92],
  );
  // Wrist transition inside glove
  addPart(
    g,
    new THREE.CylinderGeometry(0.032, 0.034, 0.042, 10),
    mats.glove,
    [0, 0.0, 0.042],
    [Math.PI / 2, 0, 0],
    [1.06, 1.0, 0.84],
  );

  // Contoured gloved palm + rounded dorsal knuckle pad
  addPart(g, new THREE.BoxGeometry(0.064, 0.046, 0.084), mats.glove, [0, 0.004, -0.008], [0.06, 0, 0]);
  addPart(
    g,
    new THREE.CylinderGeometry(0.018, 0.018, 0.064, 8),
    mats.trim,
    [0, 0.018, -0.042],
    [0, 0, Math.PI / 2],
    [1, 1, 0.85],
  );

  if (pose === 'grip') {
    // Right trigger hand: curled fingers wrapping pistol grip + thumb bracing side
    for (let i = 0; i < 4; i++) {
      const fy = -0.002 - i * 0.015;
      const fz = -0.042 + i * 0.005;
      addPart(
        g,
        new THREE.CapsuleGeometry(0.0072, 0.026, 4, 6),
        mats.glove,
        [s * -0.016, fy, fz],
        [0.12, 0, Math.PI / 2 - s * 0.35],
      );
      addPart(g, new THREE.SphereGeometry(0.0068, 6, 6), mats.skin, [s * -0.032, fy - 0.003, fz + 0.002]);
    }
    // Articulated thumb wrapping upper side of grip
    addPart(
      g,
      new THREE.CapsuleGeometry(0.0085, 0.03, 4, 6),
      mats.glove,
      [s * -0.032, 0.02, -0.022],
      [Math.PI / 2 - 0.25, 0, s * 0.42],
    );
    addPart(g, new THREE.SphereGeometry(0.0078, 6, 6), mats.skin, [s * -0.036, 0.024, -0.042]);
  } else if (pose === 'cradle') {
    // Left support hand cradling the barrel handguard/foregrip from underneath
    for (let i = 0; i < 4; i++) {
      const fx = -0.022 + i * 0.015;
      addPart(
        g,
        new THREE.CapsuleGeometry(0.0072, 0.028, 4, 6),
        mats.glove,
        [fx, 0.014, -0.056],
        [0.65, 0, 0],
      );
      addPart(g, new THREE.SphereGeometry(0.0068, 6, 6), mats.skin, [fx, 0.026, -0.07]);
    }
    // Thumb braced smoothly along handguard side
    addPart(
      g,
      new THREE.CapsuleGeometry(0.0085, 0.034, 4, 6),
      mats.glove,
      [s * -0.036, 0.024, -0.028],
      [Math.PI / 2 - 0.12, 0, s * 0.2],
    );
    addPart(g, new THREE.SphereGeometry(0.0078, 6, 6), mats.skin, [s * -0.039, 0.028, -0.05]);
  } else {
    // Open poised ability-channeling fingers splayed slightly around orb/kunai
    for (let i = 0; i < 4; i++) {
      const spread = (i - 1.5) * 0.016;
      addPart(
        g,
        new THREE.CapsuleGeometry(0.0068, 0.034, 4, 6),
        mats.glove,
        [spread, 0.006 + Math.abs(spread) * 0.2, -0.06],
        [Math.PI / 2 - 0.28, 0, -spread * 3.5],
      );
      addPart(g, new THREE.SphereGeometry(0.0064, 6, 6), mats.skin, [spread * 1.18, 0.016, -0.082]);
    }
    addPart(
      g,
      new THREE.CapsuleGeometry(0.0082, 0.032, 4, 6),
      mats.glove,
      [s * -0.038, 0.018, -0.028],
      [Math.PI / 2 - 0.18, 0, s * 0.45],
    );
    addPart(g, new THREE.SphereGeometry(0.0076, 6, 6), mats.skin, [s * -0.048, 0.024, -0.046]);
  }

  return g;
}

export class ValorantViewmodelRig {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly root: THREE.Group;
  private readonly swayPivot: THREE.Group;
  private readonly animPivot: THREE.Group;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly muzzleLight: THREE.PointLight;
  private readonly muzzleFlashGroup: THREE.Group;

  private readonly armMats: ArmMaterials;
  private readonly weaponModels: Record<ValWeaponId, BuiltModel>;
  private readonly abilityModels: Record<ValAgentId, THREE.Group>;
  private readonly kunaiGroup: THREE.Group;
  private readonly kunaiBlades: THREE.Object3D[] = [];
  private readonly bowArrowGlow: THREE.MeshStandardMaterial;
  private readonly abilitySpinners: THREE.Object3D[] = [];

  // 3D Spinning Brass Shell Casings
  private readonly shellGroup: THREE.Group;
  private readonly shellGeo: THREE.CylinderGeometry;
  private readonly shellMat: THREE.MeshStandardMaterial;
  private readonly shells: ShellCasing[] = [];

  private currentWeapon: ValWeaponId = 'vandal';
  private currentAgent: ValAgentId = 'jett';
  private currentAbility: ValAbilitySlot | null = null;

  private bobPhase = 0;
  private idleTime = 0;
  private recoilAmount = 0;
  private recoilVel = 0;
  private muzzleTimer = 0;
  private slashTimer = 0;
  private pumpTimer = 0;
  private odinSpinVel = 0;
  private equipProgress = 1;
  private reloadTimer = 0;
  private reloadDuration = 1.5;
  private inspectTimer = 0;
  private inspectDuration = 2.4;
  private currentAdsBlend = 0;
  private lastGrounded = true;
  private landDip = 0;
  private cylinderAngle = 0;

  // Silky VALORANT mouse look-sway state
  private swayTargetX = 0;
  private swayTargetY = 0;
  private swayCurrentX = 0;
  private swayCurrentY = 0;

  private readonly disposableGeometries = new Set<THREE.BufferGeometry>();
  private readonly disposableMaterials = new Set<THREE.Material>();

  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.02, 12);

    // Rich golden-hour Ascent viewmodel 3-point lighting
    const hemi = new THREE.HemisphereLight(0xbce0ff, 0x9b7e5c, 1.02);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
    this.sunLight.position.set(2.4, 3.4, 1.8);
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x7cc4ff, 0.72);
    rimLight.position.set(-2.6, 1.4, -1.6);
    this.scene.add(rimLight);

    this.root = new THREE.Group();
    this.swayPivot = new THREE.Group();
    this.animPivot = new THREE.Group();
    this.swayPivot.add(this.animPivot);
    this.root.add(this.swayPivot);
    this.scene.add(this.root);

    // Shell casings container in camera space so shells tumble past smoothly
    this.shellGroup = new THREE.Group();
    this.scene.add(this.shellGroup);
    this.shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.024, 8);
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      roughness: 0.24,
      metalness: 0.92,
    });
    this.disposableGeometries.add(this.shellGeo);
    this.disposableMaterials.add(this.shellMat);

    // Dynamic Agent first-person arm/glove materials
    this.armMats = {
      sleeve: new THREE.MeshStandardMaterial({ color: 0xdcebf7, roughness: 0.65, metalness: 0.1 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.55, metalness: 0.22 }),
      cuff: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.42,
      }),
      glove: new THREE.MeshStandardMaterial({ color: 0x19212e, roughness: 0.62, metalness: 0.2 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xf3cbb0, roughness: 0.68, metalness: 0.04 }),
    };

    this.bowArrowGlow = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.2,
    });

    // Build ALL 18 authentic VALORANT weapons!
    this.weaponModels = {
      knife: this.buildKnife(),
      classic: this.buildClassic(),
      shorty: this.buildShorty(),
      frenzy: this.buildFrenzy(),
      ghost: this.buildGhost(),
      sheriff: this.buildSheriff(),
      stinger: this.buildStinger(),
      spectre: this.buildSpectre(),
      bucky: this.buildBucky(),
      judge: this.buildJudge(),
      bulldog: this.buildBulldog(),
      guardian: this.buildGuardian(),
      phantom: this.buildPhantom(),
      vandal: this.buildVandal(),
      marshal: this.buildMarshal(),
      operator: this.buildOperator(),
      ares: this.buildAres(),
      odin: this.buildOdin(),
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

    // Sharp 3D Cross-Starburst Muzzle Flash + Dynamic Muzzle PointLight
    this.muzzleFlashGroup = this.buildMuzzleFlash();
    this.muzzleFlashGroup.visible = false;
    this.animPivot.add(this.muzzleFlashGroup);

    this.muzzleLight = new THREE.PointLight(0xffb454, 0, 3.2);
    this.animPivot.add(this.muzzleLight);

    // Collect every geometry & material for guaranteed zero-leak disposal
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

  private addHoloReflexSight(
    group: THREE.Group,
    yBase: number,
    zPos: number,
    frameMat: THREE.Material,
    accentColor: number,
  ): THREE.Mesh {
    const lensMat = this.makeMat({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.2,
    });
    const dotMat = this.makeMat({
      color: 0xffffff,
      emissive: accentColor,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    });
    // Low picatinny optic mount + beveled shroud pillars + translucent holo glass + crisp glowing reticle dot
    addPart(group, new THREE.BoxGeometry(0.038, 0.012, 0.088), frameMat, [0, yBase, zPos]);
    addPart(
      group,
      new THREE.BoxGeometry(0.0055, 0.032, 0.042),
      frameMat,
      [-0.018, yBase + 0.02, zPos],
      [0, 0, 0.12],
    );
    addPart(
      group,
      new THREE.BoxGeometry(0.0055, 0.032, 0.042),
      frameMat,
      [0.018, yBase + 0.02, zPos],
      [0, 0, -0.12],
    );
    addPart(group, new THREE.BoxGeometry(0.036, 0.0055, 0.042), frameMat, [0, yBase + 0.036, zPos]);
    const lens = addPart(group, new THREE.BoxGeometry(0.03, 0.026, 0.003), lensMat, [0, yBase + 0.02, zPos]);
    addPart(group, new THREE.SphereGeometry(0.0028, 6, 6), dotMat, [0, yBase + 0.02, zPos]);
    return lens;
  }

  private addTwoHandedArms(
    group: THREE.Group,
    rightPos: [number, number, number],
    leftPos: [number, number, number],
    leftRot: [number, number, number] = [0.16, 0.46, -0.22],
  ): void {
    const rightArm = buildTacticalArm('right', 'grip', this.armMats);
    rightArm.position.set(rightPos[0], rightPos[1], rightPos[2]);
    rightArm.rotation.set(0.06, -0.04, 0.04);
    group.add(rightArm);

    const leftArm = buildTacticalArm('left', 'cradle', this.armMats);
    leftArm.position.set(leftPos[0], leftPos[1], leftPos[2]);
    leftArm.rotation.set(leftRot[0], leftRot[1], leftRot[2]);
    group.add(leftArm);
  }

  private addPistolArms(group: THREE.Group, rightZ = 0.06): void {
    const rightArm = buildTacticalArm('right', 'grip', this.armMats);
    rightArm.position.set(0.018, -0.072, rightZ);
    rightArm.rotation.set(0.08, -0.06, 0.05);
    group.add(rightArm);

    // Classic Weaver/Isosceles left support hand cupped smoothly around right pistol grip
    const leftArm = buildTacticalArm('left', 'cradle', this.armMats);
    leftArm.position.set(-0.048, -0.092, rightZ + 0.01);
    leftArm.rotation.set(0.18, 0.48, -0.32);
    group.add(leftArm);
  }

  private buildMuzzleFlash(): THREE.Group {
    const g = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffb74d,
      transparent: true,
      opacity: 0.94,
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

    // Sharp 4-point radial starburst fins + forward flame cone + blinding core
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.16, 4), outerMat);
      fin.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      fin.position.set(
        Math.cos((i * Math.PI) / 2 + Math.PI / 4) * 0.05,
        Math.sin((i * Math.PI) / 2 + Math.PI / 4) * 0.05,
        -0.02,
      );
      g.add(fin);
    }
    const forwardPlume = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 5), outerMat);
    forwardPlume.rotation.x = -Math.PI / 2;
    forwardPlume.position.z = -0.1;
    g.add(forwardPlume);

    const flare = new THREE.Mesh(new THREE.OctahedronGeometry(0.044, 0), coreMat);
    g.add(flare);
    return g;
  }

  // ==================== 1. MELEE: TACTICAL KARAMBIT / COMBAT KNIFE ====================
  private buildKnife(): BuiltModel {
    const group = new THREE.Group();
    const darkCarbon = this.makeMat({ color: 0x161d29, roughness: 0.34, metalness: 0.78 });
    const titanium = this.makeMat({ color: 0xd9e3ef, roughness: 0.2, metalness: 0.94 });
    const crimsonEdge = this.makeMat({
      color: 0xff4655,
      emissive: 0xff2e43,
      emissiveIntensity: 0.95,
      roughness: 0.22,
      metalness: 0.65,
    });

    const rightArm = buildTacticalArm('right', 'grip', this.armMats);
    rightArm.position.set(0.02, -0.068, 0.075);
    rightArm.rotation.set(0.14, -0.1, -0.18);
    group.add(rightArm);

    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.42, -0.14, 0.05);
    leftArm.rotation.set(0.24, 0.48, -0.28);
    group.add(leftArm);

    const bladeRoot = new THREE.Group();
    bladeRoot.position.set(-0.015, -0.02, -0.03);
    bladeRoot.rotation.set(0.2, 0.26, -0.46);
    group.add(bladeRoot);

    // Ergonomic contoured grip + crimson finger pommel ring
    addPart(
      bladeRoot,
      new THREE.CapsuleGeometry(0.014, 0.105, 5, 8),
      darkCarbon,
      [0, 0, 0.055],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      bladeRoot,
      new THREE.TorusGeometry(0.021, 0.0055, 8, 18),
      crimsonEdge,
      [0, 0, 0.132],
      [0, Math.PI / 2, 0],
    );
    // Angular cross-guard + curved razor-beveled blade with fuller & glowing crimson inlay
    addPart(bladeRoot, new THREE.BoxGeometry(0.044, 0.015, 0.022), titanium, [0, 0.01, -0.005]);
    addPart(
      bladeRoot,
      new THREE.BoxGeometry(0.01, 0.032, 0.175),
      darkCarbon,
      [0, 0.012, -0.098],
      [0.06, 0, 0],
    );
    addPart(bladeRoot, new THREE.BoxGeometry(0.005, 0.014, 0.195), titanium, [0, 0.028, -0.11], [0.08, 0, 0]);
    const tip = addPart(
      bladeRoot,
      new THREE.ConeGeometry(0.018, 0.092, 4),
      titanium,
      [0, 0.025, -0.228],
      [-Math.PI / 2 + 0.12, 0, Math.PI / 4],
    );
    const glowStripe = addPart(
      bladeRoot,
      new THREE.BoxGeometry(0.013, 0.007, 0.135),
      crimsonEdge,
      [0, 0.012, -0.09],
      [0.06, 0, 0],
    );

    return { group, muzzlePoint: new THREE.Vector3(0, 0, -0.3), accentMeshes: [glowStripe, tip] };
  }

  // ==================== 2. SIDEARM: CLASSIC ====================
  private buildClassic(): BuiltModel {
    const group = new THREE.Group();
    const slideMat = this.makeMat({ color: 0x3b485b, roughness: 0.36, metalness: 0.72 });
    const frameMat = this.makeMat({ color: 0x1a2230, roughness: 0.64, metalness: 0.35 });
    const barrelMat = this.makeMat({ color: 0x111824, roughness: 0.3, metalness: 0.85 });
    const tritium = this.makeMat({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.25 });

    this.addPistolArms(group, 0.06);

    // Beveled slide + serration ribs + lower frame + under-rail
    addPart(group, new THREE.BoxGeometry(0.036, 0.036, 0.235), slideMat, [0, 0.022, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.03, 0.01, 0.22), slideMat, [0, 0.042, -0.07]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.022, 0.2), frameMat, [0, -0.008, -0.055]);
    // Trigger guard + angled pistol grip
    addPart(group, new THREE.BoxGeometry(0.014, 0.006, 0.055), frameMat, [0, -0.04, -0.042]);
    addPart(group, new THREE.BoxGeometry(0.014, 0.026, 0.008), frameMat, [0, -0.026, -0.068]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.105, 0.052), frameMat, [0, -0.064, 0.015], [-0.26, 0, 0]);
    // Cylindrical barrel crown & tritium 3-dot iron sights
    addPart(
      group,
      new THREE.CylinderGeometry(0.01, 0.01, 0.035, 10),
      barrelMat,
      [0, 0.022, -0.194],
      [Math.PI / 2, 0, 0],
    );
    const s1 = addPart(group, new THREE.BoxGeometry(0.006, 0.01, 0.009), tritium, [0, 0.05, -0.174]);
    addPart(group, new THREE.BoxGeometry(0.008, 0.009, 0.009), tritium, [-0.011, 0.049, 0.032]);
    addPart(group, new THREE.BoxGeometry(0.008, 0.009, 0.009), tritium, [0.011, 0.049, 0.032]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.022, -0.23),
      ejectPoint: new THREE.Vector3(0.022, 0.032, -0.055),
      accentMeshes: [s1],
    };
  }

  // ==================== 3. SIDEARM: SHORTY (DOUBLE-BARREL SAW-OFF) ====================
  private buildShorty(): BuiltModel {
    const group = new THREE.Group();
    const steel = this.makeMat({ color: 0x263140, roughness: 0.4, metalness: 0.78 });
    const walnut = this.makeMat({ color: 0x5c3621, roughness: 0.72, metalness: 0.1 });
    const orangeAccent = this.makeMat({
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    });
    const brass = this.makeMat({ color: 0xeab308, roughness: 0.25, metalness: 0.9 });

    this.addTwoHandedArms(group, [0.02, -0.072, 0.08], [-0.075, -0.068, -0.14], [0.14, 0.48, -0.22]);

    // Twin side-by-side cylindrical sawed-off shotgun barrels!
    addPart(
      group,
      new THREE.CylinderGeometry(0.017, 0.018, 0.28, 12),
      steel,
      [-0.017, 0.024, -0.18],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.017, 0.018, 0.28, 12),
      steel,
      [0.017, 0.024, -0.18],
      [Math.PI / 2, 0, 0],
    );
    // Center sight rib & bright orange bead
    addPart(group, new THREE.BoxGeometry(0.01, 0.008, 0.26), steel, [0, 0.04, -0.18]);
    const bead = addPart(group, new THREE.SphereGeometry(0.0055, 8, 6), orangeAccent, [0, 0.048, -0.31]);
    // Wooden forend + break-action receiver + swept sawed-off pistol grip
    addPart(group, new THREE.BoxGeometry(0.064, 0.032, 0.14), walnut, [0, -0.002, -0.15]);
    addPart(group, new THREE.BoxGeometry(0.066, 0.056, 0.11), steel, [0, 0.008, -0.015]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.095, 0.058), walnut, [0, -0.052, 0.055], [-0.48, 0, 0]);
    // 2 spare red/brass shotgun shells mounted on side saddle!
    for (let i = 0; i < 2; i++) {
      addPart(
        group,
        new THREE.CylinderGeometry(0.007, 0.007, 0.045, 8),
        orangeAccent,
        [-0.038, 0.01, -0.02 - i * 0.02],
        [0, 0, 0],
      );
      addPart(group, new THREE.CylinderGeometry(0.0074, 0.0074, 0.012, 8), brass, [
        -0.038,
        -0.014,
        -0.02 - i * 0.02,
      ]);
    }

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.024, -0.34),
      ejectPoint: new THREE.Vector3(0.03, 0.03, -0.02),
      accentMeshes: [bead],
    };
  }

  // ==================== 4. SIDEARM: FRENZY (COMPACT MACHINE PISTOL) ====================
  private buildFrenzy(): BuiltModel {
    const group = new THREE.Group();
    const body = this.makeMat({ color: 0x222c3c, roughness: 0.42, metalness: 0.68 });
    const slate = this.makeMat({ color: 0x3b495e, roughness: 0.45, metalness: 0.58 });
    const yellowTrim = this.makeMat({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });

    this.addPistolArms(group, 0.075);

    // Compact chunky angular machine-pistol receiver + vented shroud
    addPart(group, new THREE.BoxGeometry(0.044, 0.062, 0.23), body, [0, 0.022, -0.075]);
    addPart(group, new THREE.BoxGeometry(0.036, 0.014, 0.21), slate, [0, 0.056, -0.075]);
    // Barrel + aggressive slotted compensator
    addPart(
      group,
      new THREE.CylinderGeometry(0.012, 0.013, 0.085, 10),
      slate,
      [0, 0.028, -0.22],
      [Math.PI / 2, 0, 0],
    );
    // Ergonomic grip + long extended high-capacity magazine sticking out beneath!
    addPart(group, new THREE.BoxGeometry(0.034, 0.1, 0.052), body, [0, -0.058, 0.005], [-0.22, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.026, 0.11, 0.036), slate, [0, -0.145, 0.022], [-0.22, 0, 0]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.048, 0.012, 0.16), yellowTrim, [0, 0.032, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.01, 0.012, 0.012), yellowTrim, [0, 0.067, -0.17]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.028, -0.275),
      ejectPoint: new THREE.Vector3(0.026, 0.034, -0.06),
      accentMeshes: [stripe],
    };
  }

  // ==================== 5. SIDEARM: GHOST (SUPPRESSED TACTICAL PISTOL) ====================
  private buildGhost(): BuiltModel {
    const group = new THREE.Group();
    const obsidian = this.makeMat({ color: 0x161d29, roughness: 0.34, metalness: 0.76 });
    const suppressorMat = this.makeMat({ color: 0x243042, roughness: 0.42, metalness: 0.72 });
    const cyanLed = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.35,
      roughness: 0.18,
    });

    this.addPistolArms(group, 0.075);

    // Sleek elongated matte-black slide + bevel top + grip
    addPart(group, new THREE.BoxGeometry(0.036, 0.038, 0.26), obsidian, [0, 0.022, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.028, 0.009, 0.24), suppressorMat, [0, 0.044, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.022, 0.21), suppressorMat, [0, -0.008, -0.058]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.108, 0.05), obsidian, [0, -0.066, 0.018], [-0.27, 0, 0]);
    // Long cylindrical tactical suppressor + collar ring
    addPart(
      group,
      new THREE.CylinderGeometry(0.016, 0.017, 0.24, 14),
      suppressorMat,
      [0, 0.022, -0.325],
      [Math.PI / 2, 0, 0],
    );
    const led1 = addPart(group, new THREE.BoxGeometry(0.04, 0.007, 0.17), cyanLed, [0, 0.028, -0.085]);
    const led2 = addPart(group, new THREE.TorusGeometry(0.0175, 0.003, 6, 14), cyanLed, [0, 0.022, -0.24]);
    addPart(group, new THREE.BoxGeometry(0.006, 0.009, 0.009), cyanLed, [0, 0.052, -0.195]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.022, -0.46),
      ejectPoint: new THREE.Vector3(0.022, 0.032, -0.06),
      accentMeshes: [led1, led2],
    };
  }

  // ==================== 6. SIDEARM: SHERIFF (HEAVY FLUTED 6-SHOT REVOLVER) ====================
  private buildSheriff(): BuiltModel {
    const group = new THREE.Group();
    const chrome = this.makeMat({ color: 0xd8e1ec, roughness: 0.2, metalness: 0.94 });
    const obsidian = this.makeMat({ color: 0x1a202f, roughness: 0.42, metalness: 0.68 });
    const woodGrip = this.makeMat({ color: 0x6b3a22, roughness: 0.68, metalness: 0.08 });
    const amberInlay = this.makeMat({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    this.addPistolArms(group, 0.075);

    // Heavy vent-ribbed long revolver barrel + underlug
    addPart(group, new THREE.BoxGeometry(0.036, 0.048, 0.26), chrome, [0, 0.028, -0.175]);
    addPart(group, new THREE.BoxGeometry(0.022, 0.016, 0.24), obsidian, [0, 0.056, -0.172]);
    addPart(group, new THREE.BoxGeometry(0.04, 0.078, 0.115), obsidian, [0, 0.01, -0.015]);
    // Trigger guard + exposed hammer
    addPart(group, new THREE.BoxGeometry(0.014, 0.006, 0.052), obsidian, [0, -0.042, -0.024]);
    addPart(group, new THREE.BoxGeometry(0.01, 0.024, 0.018), chrome, [0, 0.054, 0.035], [-0.45, 0, 0]);

    // Spinning fluted 6-chamber revolving cylinder!
    const cylinder = new THREE.Group();
    cylinder.position.set(0, 0.02, -0.042);
    addPart(
      cylinder,
      new THREE.CylinderGeometry(0.032, 0.032, 0.078, 14),
      chrome,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(
        cylinder,
        new THREE.CylinderGeometry(0.0068, 0.0068, 0.082, 6),
        obsidian,
        [Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0],
        [Math.PI / 2, 0, 0],
      );
    }
    group.add(cylinder);

    // Ergonomic walnut revolver grip + glowing amber barrel inlay
    addPart(group, new THREE.BoxGeometry(0.034, 0.115, 0.054), woodGrip, [0, -0.068, 0.032], [-0.34, 0, 0]);
    const rune = addPart(group, new THREE.BoxGeometry(0.04, 0.008, 0.15), amberInlay, [0, 0.03, -0.19]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.03, -0.32),
      accentMeshes: [rune],
      cylinderMesh: cylinder,
    };
  }

  // ==================== 7. SMG: STINGER (COMPACT HIGH-ROF SMG) ====================
  private buildStinger(): BuiltModel {
    const group = new THREE.Group();
    const darkBody = this.makeMat({ color: 0x1e2838, roughness: 0.4, metalness: 0.68 });
    const slate = this.makeMat({ color: 0x3b4a5e, roughness: 0.44, metalness: 0.6 });
    const roseTrim = this.makeMat({
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.0,
      roughness: 0.24,
    });

    this.addTwoHandedArms(group, [0.022, -0.088, 0.08], [-0.075, -0.086, -0.19], [0.16, 0.48, -0.22]);

    // Compact skeletal SMG receiver + top picatinny rail
    addPart(group, new THREE.BoxGeometry(0.048, 0.072, 0.31), darkBody, [0, 0.016, -0.08]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.016, 0.28), slate, [0, 0.056, -0.075]);
    // Short exposed barrel + perforated shroud
    addPart(
      group,
      new THREE.CylinderGeometry(0.013, 0.015, 0.14, 12),
      slate,
      [0, 0.022, -0.295],
      [Math.PI / 2, 0, 0],
    );
    // Extended straight 20-round magazine + vertical foregrip + rear pistol grip
    addPart(group, new THREE.BoxGeometry(0.026, 0.17, 0.038), darkBody, [0, -0.095, -0.125], [0.12, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.024, 0.09, 0.028), slate, [0, -0.058, -0.215], [0.1, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.1, 0.046), darkBody, [0, -0.068, 0.025], [-0.26, 0, 0]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.052, 0.009, 0.18), roseTrim, [0, 0.028, -0.085]);
    const lens = this.addHoloReflexSight(group, 0.066, -0.055, slate, 0xfb7185);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.022, -0.38),
      ejectPoint: new THREE.Vector3(0.03, 0.026, -0.07),
      accentMeshes: [stripe, lens],
      adsOffset: [0, -0.086, -0.28],
    };
  }

  // ==================== 8. SMG: SPECTRE (SUPPRESSED MODERN SMG) ====================
  private buildSpectre(): BuiltModel {
    const group = new THREE.Group();
    const darkBody = this.makeMat({ color: 0x1c2636, roughness: 0.38, metalness: 0.7 });
    const slate = this.makeMat({ color: 0x334256, roughness: 0.44, metalness: 0.62 });
    const tealAccent = this.makeMat({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.05,
      roughness: 0.22,
    });

    this.addTwoHandedArms(group, [0.022, -0.09, 0.09], [-0.08, -0.088, -0.2], [0.16, 0.48, -0.22]);

    // Bevel-cut tactical SMG receiver + angled stock stub
    addPart(group, new THREE.BoxGeometry(0.05, 0.076, 0.35), darkBody, [0, 0.015, -0.085]);
    addPart(group, new THREE.BoxGeometry(0.042, 0.02, 0.31), slate, [0, 0.056, -0.075]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.062, 0.14), darkBody, [0, 0.002, 0.145]);
    // Forward-angled 30-round SMG mag + stubby foregrip + pistol grip
    addPart(group, new THREE.BoxGeometry(0.028, 0.16, 0.04), darkBody, [0, -0.09, -0.145], [0.22, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.026, 0.068, 0.032), slate, [0, -0.05, -0.23], [0.24, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.1, 0.048), darkBody, [0, -0.068, 0.03], [-0.26, 0, 0]);
    // Ribbed cylindrical suppressor + glowing teal collar ring
    addPart(
      group,
      new THREE.CylinderGeometry(0.022, 0.023, 0.25, 14),
      slate,
      [0, 0.02, -0.37],
      [Math.PI / 2, 0, 0],
    );
    const ring = addPart(group, new THREE.TorusGeometry(0.0235, 0.0038, 8, 16), tealAccent, [0, 0.02, -0.31]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.054, 0.009, 0.22), tealAccent, [0, 0.028, -0.085]);
    const lens = this.addHoloReflexSight(group, 0.07, -0.06, darkBody, 0x22d3ee);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.02, -0.51),
      ejectPoint: new THREE.Vector3(0.032, 0.026, -0.07),
      accentMeshes: [ring, stripe, lens],
      adsOffset: [0, -0.09, -0.29],
    };
  }

  // ==================== 9. SHOTGUN: BUCKY (PUMP-ACTION TACTICAL SHOTGUN) ====================
  private buildBucky(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x222c3a, roughness: 0.4, metalness: 0.76 });
    const slate = this.makeMat({ color: 0x3b485a, roughness: 0.48, metalness: 0.58 });
    const orangeTrim = this.makeMat({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.85,
      roughness: 0.28,
    });
    const shellRed = this.makeMat({ color: 0xdc2626, roughness: 0.45, metalness: 0.2 });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.1], [-0.082, -0.085, -0.25], [0.14, 0.46, -0.2]);

    // Sleek shotgun receiver + tactical stock
    addPart(group, new THREE.BoxGeometry(0.052, 0.074, 0.34), gunmetal, [0, 0.014, -0.06]);
    addPart(group, new THREE.BoxGeometry(0.042, 0.068, 0.18), slate, [0, -0.004, 0.165]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.1, 0.05), gunmetal, [0, -0.068, 0.045], [-0.32, 0, 0]);
    // Long top cylindrical barrel + parallel under-barrel tubular magazine!
    addPart(
      group,
      new THREE.CylinderGeometry(0.016, 0.017, 0.48, 12),
      gunmetal,
      [0, 0.034, -0.42],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.014, 0.014, 0.42, 12),
      slate,
      [0, 0.004, -0.39],
      [Math.PI / 2, 0, 0],
    );
    // Sliding ribbed pump-action forend (slides back after every shot!)
    const pumpGroup = new THREE.Group();
    pumpGroup.position.set(0, 0.004, -0.31);
    addPart(
      pumpGroup,
      new THREE.CylinderGeometry(0.026, 0.026, 0.17, 12),
      slate,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    for (let i = -3; i <= 3; i++) {
      addPart(pumpGroup, new THREE.TorusGeometry(0.0265, 0.003, 6, 12), gunmetal, [0, 0, i * 0.022]);
    }
    group.add(pumpGroup);

    // Side shell saddle holding 4 red shotgun shells!
    for (let i = 0; i < 4; i++) {
      addPart(group, new THREE.CylinderGeometry(0.0065, 0.0065, 0.046, 8), shellRed, [
        -0.031,
        0.016,
        -0.01 - i * 0.018,
      ]);
    }
    const stripe = addPart(group, new THREE.BoxGeometry(0.055, 0.01, 0.22), orangeTrim, [0, 0.032, -0.06]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.034, -0.68),
      ejectPoint: new THREE.Vector3(0.032, 0.03, -0.05),
      accentMeshes: [stripe],
      pumpMesh: pumpGroup,
      pumpBaseZ: -0.31,
    };
  }

  // ==================== 10. SHOTGUN: JUDGE (DRUM-MAG AUTO SHOTGUN) ====================
  private buildJudge(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x1b2331, roughness: 0.38, metalness: 0.76 });
    const slate = this.makeMat({ color: 0x364356, roughness: 0.45, metalness: 0.62 });
    const crimson = this.makeMat({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });

    this.addTwoHandedArms(group, [0.024, -0.095, 0.11], [-0.088, -0.088, -0.25], [0.14, 0.45, -0.2]);

    // Heavy angular tactical auto-shotgun chassis + top rail
    addPart(group, new THREE.BoxGeometry(0.06, 0.086, 0.44), gunmetal, [0, 0.018, -0.11]);
    addPart(group, new THREE.BoxGeometry(0.048, 0.02, 0.4), slate, [0, 0.066, -0.12]);
    // Perforated barrel shroud + heavy muzzle choke
    addPart(
      group,
      new THREE.CylinderGeometry(0.024, 0.026, 0.28, 12),
      slate,
      [0, 0.028, -0.45],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.044, 0.042, 0.06), gunmetal, [0, 0.028, -0.6]);
    // MASSIVE cylindrical drum magazine beneath receiver!
    addPart(
      group,
      new THREE.CylinderGeometry(0.072, 0.072, 0.082, 18),
      gunmetal,
      [0, -0.082, -0.175],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.TorusGeometry(0.062, 0.006, 6, 18), crimson, [0, -0.082, -0.132]);
    // Pistol grip + crimson trim
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.052), gunmetal, [0, -0.072, 0.045], [-0.28, 0, 0]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.064, 0.011, 0.3), crimson, [0, 0.034, -0.12]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.028, -0.65),
      ejectPoint: new THREE.Vector3(0.036, 0.036, -0.09),
      accentMeshes: [stripe],
    };
  }

  // ==================== 11. RIFLE: BULLDOG (BULLPUP CARRY-HANDLE RIFLE) ====================
  private buildBulldog(): BuiltModel {
    const group = new THREE.Group();
    const darkBody = this.makeMat({ color: 0x1e2736, roughness: 0.4, metalness: 0.72 });
    const slate = this.makeMat({ color: 0x3b4a5e, roughness: 0.44, metalness: 0.62 });
    const emerald = this.makeMat({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.05,
      roughness: 0.22,
    });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.07], [-0.084, -0.09, -0.22], [0.15, 0.46, -0.2]);

    // Compact bullpup chassis extending further back over wrist
    addPart(group, new THREE.BoxGeometry(0.054, 0.082, 0.46), darkBody, [0, 0.016, -0.04]);
    addPart(group, new THREE.BoxGeometry(0.046, 0.028, 0.38), slate, [0, 0.052, -0.1]);
    // Authentic bullpup rear magazine seated BEHIND the pistol grip!
    addPart(group, new THREE.BoxGeometry(0.03, 0.135, 0.058), slate, [0, -0.075, 0.115], [0.14, 0, 0]);
    // Forward pistol grip + trigger guard
    addPart(group, new THREE.BoxGeometry(0.034, 0.105, 0.048), darkBody, [0, -0.07, -0.025], [-0.26, 0, 0]);
    // Exposed barrel + slotted angular brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.014, 0.016, 0.22, 12),
      darkBody,
      [0, 0.026, -0.37],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.034, 0.03, 0.055), slate, [0, 0.026, -0.49]);
    // Signature Bulldog elevated carry-handle bridge + integrated holographic optic
    addPart(group, new THREE.BoxGeometry(0.038, 0.034, 0.03), darkBody, [0, 0.082, -0.01]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.034, 0.03), darkBody, [0, 0.082, -0.21]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.018, 0.24), slate, [0, 0.102, -0.11]);
    const lens = this.addHoloReflexSight(group, 0.114, -0.09, darkBody, 0x34d399);
    const stripe = addPart(group, new THREE.BoxGeometry(0.058, 0.01, 0.28), emerald, [0, 0.032, -0.1]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.026, -0.54),
      ejectPoint: new THREE.Vector3(0.032, 0.034, 0.08),
      accentMeshes: [stripe, lens],
      adsOffset: [0, -0.132, -0.29],
    };
  }

  // ==================== 12. RIFLE: GUARDIAN (PRECISION SEMI-AUTO DMR) ====================
  private buildGuardian(): BuiltModel {
    const group = new THREE.Group();
    const porcelain = this.makeMat({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.36 });
    const gold = this.makeMat({ color: 0xeab308, roughness: 0.22, metalness: 0.9 });
    const obsidian = this.makeMat({ color: 0x1b2332, roughness: 0.46, metalness: 0.65 });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.11], [-0.082, -0.09, -0.23], [0.14, 0.46, -0.18]);

    // Long refined DMR chassis + white porcelain/gold barrel shroud
    addPart(group, new THREE.BoxGeometry(0.048, 0.072, 0.46), obsidian, [0, 0.012, -0.1]);
    addPart(group, new THREE.BoxGeometry(0.052, 0.042, 0.38), porcelain, [0, 0.028, -0.25]);
    addPart(group, new THREE.BoxGeometry(0.056, 0.01, 0.34), gold, [0, 0.032, -0.25]);
    // Long precision match barrel + gold compensator
    addPart(
      group,
      new THREE.CylinderGeometry(0.013, 0.015, 0.34, 12),
      gold,
      [0, 0.03, -0.55],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.03, 0.028, 0.06), obsidian, [0, 0.03, -0.73]);
    // Straight DMR 12-round mag & pistol grip
    addPart(group, new THREE.BoxGeometry(0.03, 0.1, 0.062), obsidian, [0, -0.072, -0.16]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.108, 0.048), obsidian, [0, -0.072, 0.042], [-0.28, 0, 0]);
    const lens = this.addHoloReflexSight(group, 0.058, -0.06, gold, 0xa78bfa);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.03, -0.78),
      ejectPoint: new THREE.Vector3(0.03, 0.034, -0.09),
      accentMeshes: [lens],
      adsOffset: [0, -0.078, -0.3],
    };
  }

  // ==================== 13. RIFLE: PHANTOM (STEALTH SUPPRESSED RIFLE) ====================
  private buildPhantom(): BuiltModel {
    const group = new THREE.Group();
    const charcoal = this.makeMat({ color: 0x192130, roughness: 0.36, metalness: 0.74 });
    const slateTrim = this.makeMat({ color: 0x334257, roughness: 0.4, metalness: 0.68 });
    const cyanGlow = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.3,
      roughness: 0.18,
    });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.11], [-0.084, -0.092, -0.23], [0.14, 0.46, -0.18]);

    // Sleek stealth matte-black beveled assault rifle receiver + stock cheek-piece
    addPart(group, new THREE.BoxGeometry(0.05, 0.076, 0.46), charcoal, [0, 0.014, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.042, 0.024, 0.42), slateTrim, [0, 0.056, -0.14]);
    addPart(group, new THREE.BoxGeometry(0.04, 0.065, 0.16), charcoal, [0, 0.002, 0.16]);
    // Tapered cylindrical Phantom suppressor + glowing cyan collar
    addPart(
      group,
      new THREE.CylinderGeometry(0.019, 0.023, 0.3, 16),
      slateTrim,
      [0, 0.024, -0.49],
      [Math.PI / 2, 0, 0],
    );
    const collar = addPart(
      group,
      new THREE.TorusGeometry(0.0225, 0.0038, 8, 16),
      cyanGlow,
      [0, 0.024, -0.38],
    );
    // Curved 30-round mag + ergonomic pistol grip + trigger guard
    addPart(group, new THREE.BoxGeometry(0.03, 0.135, 0.056), charcoal, [0, -0.088, -0.185], [0.22, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.032, 0.108, 0.048), charcoal, [0, -0.072, 0.04], [-0.28, 0, 0]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.054, 0.009, 0.35), cyanGlow, [0, 0.03, -0.16]);
    const lens = this.addHoloReflexSight(group, 0.072, -0.065, charcoal, 0x38bdf8);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.024, -0.66),
      ejectPoint: new THREE.Vector3(0.03, 0.034, -0.1),
      accentMeshes: [stripe, collar, lens],
      adsOffset: [0, -0.092, -0.3],
    };
  }

  // ==================== 14. RIFLE: VANDAL (ICONIC PRIME OBSIDIAN & GOLD) ====================
  private buildVandal(): BuiltModel {
    const group = new THREE.Group();
    const obsidian = this.makeMat({ color: 0x151c28, roughness: 0.32, metalness: 0.8 });
    const primeIvory = this.makeMat({ color: 0xf0f4f8, roughness: 0.26, metalness: 0.44 });
    const goldTrim = this.makeMat({ color: 0xf5b942, roughness: 0.2, metalness: 0.94 });
    const energyGold = this.makeMat({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.18,
    });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.11], [-0.084, -0.092, -0.23], [0.14, 0.46, -0.18]);

    // Angular faceted Prime Obsidian receiver + ivory upper shroud + stock
    addPart(group, new THREE.BoxGeometry(0.054, 0.08, 0.46), obsidian, [0, 0.012, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.048, 0.032, 0.38), primeIvory, [0, 0.048, -0.16]);
    addPart(group, new THREE.BoxGeometry(0.04, 0.068, 0.16), obsidian, [0, 0.0, 0.16]);
    // Brushed gold geometric side cheek trims + luminous gold energy spine rail
    addPart(group, new THREE.BoxGeometry(0.058, 0.014, 0.34), goldTrim, [0, 0.036, -0.18]);
    const rail = addPart(group, new THREE.BoxGeometry(0.018, 0.014, 0.34), energyGold, [0, 0.068, -0.18]);
    // Gas tube + exposed cylindrical barrel + aggressive gold muzzle brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.01, 0.01, 0.18, 10),
      goldTrim,
      [0, 0.044, -0.41],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.014, 0.016, 0.25, 12),
      obsidian,
      [0, 0.024, -0.465],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.036, 0.032, 0.066), goldTrim, [0, 0.024, -0.6]);
    // Iconic curved 25-round AK/Vandal banana magazine!
    addPart(group, new THREE.BoxGeometry(0.032, 0.105, 0.058), obsidian, [0, -0.072, -0.175], [0.16, 0, 0]);
    addPart(group, new THREE.BoxGeometry(0.03, 0.088, 0.054), goldTrim, [0, -0.152, -0.2], [0.38, 0, 0]);
    // Trigger guard + pistol grip
    addPart(group, new THREE.BoxGeometry(0.014, 0.006, 0.058), goldTrim, [0, -0.042, -0.03]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.108, 0.05), obsidian, [0, -0.072, 0.042], [-0.28, 0, 0]);
    const lens = this.addHoloReflexSight(group, 0.078, -0.055, goldTrim, 0xff4655);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.024, -0.65),
      ejectPoint: new THREE.Vector3(0.032, 0.034, -0.1),
      accentMeshes: [rail, lens],
      adsOffset: [0, -0.098, -0.3],
    };
  }

  // ==================== 15. SNIPER: MARSHAL (LEVER-ACTION SCOUT SNIPER) ====================
  private buildMarshal(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x222c3c, roughness: 0.34, metalness: 0.82 });
    const walnutStock = this.makeMat({ color: 0x5d3924, roughness: 0.62, metalness: 0.14 });
    const cobaltLens = this.makeMat({
      color: 0x60a5fa,
      emissive: 0x2563eb,
      emissiveIntensity: 1.0,
      roughness: 0.1,
      metalness: 0.9,
    });

    this.addTwoHandedArms(group, [0.024, -0.092, 0.12], [-0.08, -0.088, -0.25], [0.14, 0.46, -0.18]);

    // Slim streamlined lever-action scout rifle chassis + walnut stock & forend
    addPart(group, new THREE.BoxGeometry(0.044, 0.064, 0.44), gunmetal, [0, 0.014, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.048, 0.042, 0.32), walnutStock, [0, -0.002, -0.22]);
    addPart(group, new THREE.BoxGeometry(0.038, 0.066, 0.2), walnutStock, [0, -0.012, 0.16]);
    // Signature under-grip lever-action loop!
    addPart(
      group,
      new THREE.TorusGeometry(0.036, 0.0055, 6, 14),
      gunmetal,
      [0, -0.048, 0.02],
      [0, Math.PI / 2, 0],
      [1.45, 0.72, 1],
    );
    // Long slim tapered precision barrel + slim muzzle crown
    addPart(
      group,
      new THREE.CylinderGeometry(0.012, 0.015, 0.44, 12),
      gunmetal,
      [0, 0.03, -0.54],
      [Math.PI / 2, 0, 0],
    );
    // Compact low-mounted scout scope tube
    addPart(group, new THREE.BoxGeometry(0.022, 0.024, 0.024), gunmetal, [0, 0.06, -0.06]);
    addPart(group, new THREE.BoxGeometry(0.022, 0.024, 0.024), gunmetal, [0, 0.06, -0.19]);
    addPart(
      group,
      new THREE.CylinderGeometry(0.02, 0.018, 0.24, 14),
      gunmetal,
      [0, 0.082, -0.13],
      [Math.PI / 2, 0, 0],
    );
    const lens = addPart(
      group,
      new THREE.CylinderGeometry(0.017, 0.017, 0.008, 12),
      cobaltLens,
      [0, 0.082, -0.01],
      [Math.PI / 2, 0, 0],
    );

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.03, -0.78),
      ejectPoint: new THREE.Vector3(0.028, 0.034, -0.09),
      accentMeshes: [lens],
    };
  }

  // ==================== 16. SNIPER: OPERATOR (ANTI-MATERIEL SNIPER RIFLE) ====================
  private buildOperator(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x1a2230, roughness: 0.34, metalness: 0.82 });
    const slate = this.makeMat({ color: 0x354459, roughness: 0.4, metalness: 0.74 });
    const crimsonIon = this.makeMat({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const lensMat = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
      roughness: 0.08,
      metalness: 0.92,
    });

    this.addTwoHandedArms(group, [0.026, -0.098, 0.12], [-0.086, -0.098, -0.26], [0.14, 0.44, -0.16]);

    // Massive beveled anti-materiel chassis + heavy cheek rest
    addPart(group, new THREE.BoxGeometry(0.06, 0.088, 0.56), gunmetal, [0, 0.014, -0.14]);
    addPart(group, new THREE.BoxGeometry(0.054, 0.03, 0.48), slate, [0, 0.06, -0.18]);
    addPart(group, new THREE.BoxGeometry(0.048, 0.082, 0.2), gunmetal, [0, -0.002, 0.2]);
    // Long thick fluted sniper barrel + huge heavy rectangular muzzle brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.019, 0.022, 0.48, 14),
      gunmetal,
      [0, 0.034, -0.65],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.052, 0.044, 0.095), slate, [0, 0.034, -0.92]);
    // Folded twin bipod legs along forend
    addPart(
      group,
      new THREE.CylinderGeometry(0.0075, 0.0075, 0.26, 8),
      slate,
      [-0.038, -0.024, -0.46],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.0075, 0.0075, 0.26, 8),
      slate,
      [0.038, -0.024, -0.46],
      [Math.PI / 2, 0, 0],
    );
    // Right-side tactical bolt handle
    addPart(
      group,
      new THREE.CylinderGeometry(0.005, 0.005, 0.045, 8),
      slate,
      [0.046, 0.026, -0.04],
      [0, 0, Math.PI / 2],
    );
    addPart(group, new THREE.SphereGeometry(0.011, 8, 6), slate, [0.072, 0.022, -0.04]);
    // Large multi-stage precision sniper scope tube + objective bell + ocular lens
    addPart(group, new THREE.BoxGeometry(0.026, 0.032, 0.028), slate, [0, 0.086, -0.04]);
    addPart(group, new THREE.BoxGeometry(0.026, 0.032, 0.028), slate, [0, 0.086, -0.21]);
    addPart(
      group,
      new THREE.CylinderGeometry(0.024, 0.021, 0.34, 16),
      gunmetal,
      [0, 0.114, -0.135],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.033, 0.025, 0.08, 16),
      slate,
      [0, 0.114, -0.335],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.021, 0.021, 0.008, 14),
      lensMat,
      [0, 0.114, 0.036],
      [Math.PI / 2, 0, 0],
    );
    // Glowing crimson-ion side energy rails + oversized sniper box mag
    const ion = addPart(group, new THREE.BoxGeometry(0.064, 0.011, 0.44), crimsonIon, [0, 0.034, -0.18]);
    addPart(group, new THREE.BoxGeometry(0.042, 0.085, 0.092), gunmetal, [0, -0.068, -0.18]);
    addPart(group, new THREE.BoxGeometry(0.034, 0.108, 0.052), gunmetal, [0, -0.076, 0.048], [-0.28, 0, 0]);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.034, -0.98),
      ejectPoint: new THREE.Vector3(0.04, 0.036, -0.08),
      accentMeshes: [ion],
    };
  }

  // ==================== 17. HEAVY: ARES (BOX-FED SQUAD LMG) ====================
  private buildAres(): BuiltModel {
    const group = new THREE.Group();
    const gunmetal = this.makeMat({ color: 0x202a38, roughness: 0.38, metalness: 0.78 });
    const slate = this.makeMat({ color: 0x3f4e63, roughness: 0.44, metalness: 0.65 });
    const amber = this.makeMat({
      color: 0xeab308,
      emissive: 0xca8a04,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });

    this.addTwoHandedArms(group, [0.026, -0.1, 0.12], [-0.095, -0.098, -0.24], [0.14, 0.44, -0.18]);

    // Wide industrial LMG receiver + feed cover + top rail
    addPart(group, new THREE.BoxGeometry(0.068, 0.092, 0.48), gunmetal, [0, 0.014, -0.12]);
    addPart(group, new THREE.BoxGeometry(0.058, 0.026, 0.42), slate, [0, 0.066, -0.14]);
    // Perforated cylindrical barrel cooling shroud + heavy barrel + muzzle brake
    addPart(
      group,
      new THREE.CylinderGeometry(0.028, 0.03, 0.3, 14),
      slate,
      [0, 0.024, -0.48],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.015, 0.016, 0.16, 10),
      gunmetal,
      [0, 0.024, -0.68],
      [Math.PI / 2, 0, 0],
    );
    // Heavy trapezoidal 50-round ammo box mag underneath receiver!
    addPart(group, new THREE.BoxGeometry(0.086, 0.105, 0.115), slate, [0, -0.078, -0.17]);
    addPart(group, new THREE.BoxGeometry(0.09, 0.018, 0.09), amber, [0, -0.072, -0.17]);
    // Folded front bipod + pistol grip + holo sight
    addPart(
      group,
      new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8),
      gunmetal,
      [-0.042, -0.028, -0.44],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      group,
      new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8),
      gunmetal,
      [0.042, -0.028, -0.44],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.BoxGeometry(0.036, 0.11, 0.052), gunmetal, [0, -0.076, 0.05], [-0.28, 0, 0]);
    const stripe = addPart(group, new THREE.BoxGeometry(0.072, 0.012, 0.32), amber, [0, 0.034, -0.14]);
    const lens = this.addHoloReflexSight(group, 0.082, -0.06, gunmetal, 0xeab308);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.024, -0.78),
      ejectPoint: new THREE.Vector3(0.042, 0.036, -0.1),
      accentMeshes: [stripe, lens],
      adsOffset: [0, -0.102, -0.3],
    };
  }

  // ==================== 18. HEAVY: ODIN (ROTARY-BARREL MINIGUN HEAVY MG) ====================
  private buildOdin(): BuiltModel {
    const group = new THREE.Group();
    const obsidian = this.makeMat({ color: 0x161c28, roughness: 0.34, metalness: 0.84 });
    const steel = this.makeMat({ color: 0x3b485e, roughness: 0.38, metalness: 0.78 });
    const amethyst = this.makeMat({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    this.addTwoHandedArms(group, [0.028, -0.108, 0.13], [-0.11, -0.092, -0.23], [0.18, 0.42, -0.25]);

    // Massive armored heavy machine gun body
    addPart(group, new THREE.BoxGeometry(0.084, 0.105, 0.46), obsidian, [0, 0.01, -0.11]);
    addPart(group, new THREE.BoxGeometry(0.072, 0.028, 0.38), steel, [0, 0.072, -0.12]);
    // Forward twin-handle stabilizer bar over barrel shroud
    addPart(group, new THREE.BoxGeometry(0.092, 0.016, 0.018), steel, [0, 0.106, -0.26]);
    addPart(group, new THREE.BoxGeometry(0.014, 0.05, 0.018), steel, [-0.042, 0.08, -0.26]);
    addPart(group, new THREE.BoxGeometry(0.014, 0.05, 0.018), steel, [0.042, 0.08, -0.26]);

    // Spinning 4-barrel rotary minigun cluster!
    const rotary = new THREE.Group();
    rotary.position.set(0, 0.02, -0.52);
    const barrelGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.42, 8);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addPart(rotary, barrelGeo, steel, [Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0], [Math.PI / 2, 0, 0]);
    }
    // Cooling muzzle clamp rings around rotary barrels
    addPart(rotary, new THREE.TorusGeometry(0.032, 0.006, 6, 16), obsidian, [0, 0, -0.14]);
    addPart(rotary, new THREE.TorusGeometry(0.032, 0.005, 6, 16), amethyst, [0, 0, 0.04]);
    group.add(rotary);

    // Giant cylindrical 100-round Odin drum magazine!
    addPart(
      group,
      new THREE.CylinderGeometry(0.084, 0.084, 0.115, 18),
      obsidian,
      [0, -0.095, -0.165],
      [Math.PI / 2, 0, 0],
    );
    addPart(group, new THREE.TorusGeometry(0.072, 0.007, 6, 18), amethyst, [0, -0.095, -0.105]);
    // Rear pistol grip + glowing violet cooling strips + rail sight
    addPart(group, new THREE.BoxGeometry(0.038, 0.112, 0.054), obsidian, [0, -0.08, 0.055], [-0.28, 0, 0]);
    const glow = addPart(group, new THREE.BoxGeometry(0.088, 0.014, 0.3), amethyst, [0, 0.034, -0.12]);
    const lens = this.addHoloReflexSight(group, 0.088, -0.045, obsidian, 0xc084fc);

    return {
      group,
      muzzlePoint: new THREE.Vector3(0, 0.02, -0.75),
      ejectPoint: new THREE.Vector3(0.048, 0.036, -0.08),
      accentMeshes: [glow, lens],
      rotaryBarrels: rotary,
      adsOffset: [0, -0.108, -0.29],
    };
  }

  // ==================== ALL 5 AGENT ABILITY FIRST-PERSON HAND RIGS ====================

  private buildJettKunaiFan(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.3, -0.14, 0.07);
    leftArm.rotation.set(0.24, 0.44, -0.34);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'open', this.armMats);
    rightArm.position.set(0.15, -0.14, 0.07);
    rightArm.rotation.set(0.24, -0.4, 0.3);
    group.add(rightArm);

    const bladeMat = this.makeMat({
      color: 0xe6f7ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.25,
      roughness: 0.14,
      metalness: 0.9,
    });
    const ringMat = this.makeMat({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.9 });

    for (let i = 0; i < 5; i++) {
      const k = new THREE.Group();
      const angle = (i - 2) * 0.25;
      k.position.set(-0.075 + Math.sin(angle) * 0.22, -0.01 + Math.cos(angle) * 0.07, -0.14);
      k.rotation.set(-0.24, -angle * 0.42, -angle);
      addPart(
        k,
        new THREE.ConeGeometry(0.014, 0.16, 4),
        bladeMat,
        [0, 0, -0.08],
        [-Math.PI / 2, 0, Math.PI / 4],
      );
      addPart(
        k,
        new THREE.CylinderGeometry(0.0045, 0.0045, 0.06, 8),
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
    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.25, -0.14, 0.07);
    leftArm.rotation.set(0.28, 0.48, -0.36);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'open', this.armMats);
    rightArm.position.set(0.11, -0.14, 0.07);
    rightArm.rotation.set(0.28, -0.48, 0.36);
    group.add(rightArm);

    const orbGroup = new THREE.Group();
    orbGroup.position.set(-0.07, -0.01, -0.14);
    const coreMat = this.makeMat({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.86,
    });
    const swirlMat = this.makeMat({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.45,
      transparent: true,
      opacity: 0.8,
    });
    addPart(orbGroup, new THREE.IcosahedronGeometry(0.068, 1), coreMat, [0, 0, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.105, 0.008, 8, 22), swirlMat, [0, 0, 0], [0.6, 0.4, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.095, 0.006, 8, 22), swirlMat, [0, 0, 0], [-0.8, 0.3, 0.6]);
    group.add(orbGroup);
    this.abilitySpinners.push(orbGroup);
    return group;
  }

  private buildPhoenixFlameHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.26, -0.15, 0.08);
    leftArm.rotation.set(0.26, 0.42, -0.3);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'open', this.armMats);
    rightArm.position.set(0.11, -0.13, 0.07);
    rightArm.rotation.set(0.32, -0.36, 0.24);
    group.add(rightArm);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(-0.055, -0.005, -0.14);
    const hotCore = this.makeMat({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.75,
      roughness: 0.14,
    });
    const outerFire = this.makeMat({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.72,
    });
    addPart(flameGroup, new THREE.DodecahedronGeometry(0.064, 0), hotCore, [0, 0, 0]);
    addPart(flameGroup, new THREE.OctahedronGeometry(0.096, 0), outerFire, [0, 0.015, 0]);
    addPart(flameGroup, new THREE.TorusGeometry(0.112, 0.008, 6, 18), hotCore, [0, 0, 0], [1.1, 0.4, 0]);
    group.add(flameGroup);
    this.abilitySpinners.push(flameGroup);
    return group;
  }

  private buildOmenShadowHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.25, -0.13, 0.07);
    leftArm.rotation.set(0.32, 0.44, -0.32);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'open', this.armMats);
    rightArm.position.set(0.11, -0.13, 0.07);
    rightArm.rotation.set(0.32, -0.44, 0.32);
    group.add(rightArm);

    const voidGroup = new THREE.Group();
    voidGroup.position.set(-0.07, 0.005, -0.14);
    const voidCore = this.makeMat({
      color: 0x0a061c,
      emissive: 0x4c1d95,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    });
    const violetArc = this.makeMat({
      color: 0xc4b5fd,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.65,
      transparent: true,
      opacity: 0.85,
    });
    addPart(voidGroup, new THREE.SphereGeometry(0.066, 16, 12), voidCore, [0, 0, 0]);
    addPart(voidGroup, new THREE.TorusGeometry(0.105, 0.009, 8, 22), violetArc, [0, 0, 0], [0.5, 0.6, 0]);
    addPart(voidGroup, new THREE.TorusGeometry(0.12, 0.0055, 8, 22), violetArc, [0, 0, 0], [-0.7, -0.3, 0.5]);
    group.add(voidGroup);
    this.abilitySpinners.push(voidGroup);
    return group;
  }

  private buildSovaBowHands(): THREE.Group {
    const group = new THREE.Group();
    const titanium = this.makeMat({ color: 0x223045, roughness: 0.3, metalness: 0.86 });
    const cyanLimb = this.makeMat({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.22,
    });

    const leftArm = buildTacticalArm('left', 'grip', this.armMats);
    leftArm.position.set(-0.18, -0.11, -0.02);
    leftArm.rotation.set(0.12, 0.32, -0.18);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'grip', this.armMats);
    rightArm.position.set(0.07, -0.08, 0.14);
    rightArm.rotation.set(0.1, -0.28, 0.14);
    group.add(rightArm);

    // Sleek angled compound holographic Bow + cam pulleys + glowing cyan Arrow
    const bow = new THREE.Group();
    bow.position.set(-0.13, -0.015, -0.17);
    bow.rotation.set(0, 0.12, -0.2);
    addPart(bow, new THREE.BoxGeometry(0.024, 0.15, 0.042), titanium, [0, 0, 0]);
    addPart(bow, new THREE.BoxGeometry(0.018, 0.22, 0.024), cyanLimb, [0, 0.16, 0.045], [-0.42, 0, 0]);
    addPart(bow, new THREE.BoxGeometry(0.018, 0.22, 0.024), cyanLimb, [0, -0.16, 0.045], [0.42, 0, 0]);
    addPart(
      bow,
      new THREE.CylinderGeometry(0.018, 0.018, 0.014, 10),
      titanium,
      [0, 0.24, 0.11],
      [0, 0, Math.PI / 2],
    );
    addPart(
      bow,
      new THREE.CylinderGeometry(0.018, 0.018, 0.014, 10),
      titanium,
      [0, -0.24, 0.11],
      [0, 0, Math.PI / 2],
    );
    addPart(bow, new THREE.CylinderGeometry(0.0022, 0.0022, 0.46, 6), this.bowArrowGlow, [0, 0, 0.12]);
    addPart(
      bow,
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.48, 8),
      this.bowArrowGlow,
      [0.014, 0.01, -0.06],
      [Math.PI / 2, 0, 0],
    );
    addPart(
      bow,
      new THREE.ConeGeometry(0.022, 0.08, 4),
      this.bowArrowGlow,
      [0.014, 0.01, -0.32],
      [-Math.PI / 2, 0, Math.PI / 4],
    );
    group.add(bow);
    return group;
  }

  private buildSageOrbHands(): THREE.Group {
    const group = new THREE.Group();
    const leftArm = buildTacticalArm('left', 'open', this.armMats);
    leftArm.position.set(-0.25, -0.14, 0.07);
    leftArm.rotation.set(0.28, 0.46, -0.34);
    group.add(leftArm);
    const rightArm = buildTacticalArm('right', 'open', this.armMats);
    rightArm.position.set(0.11, -0.14, 0.07);
    rightArm.rotation.set(0.28, -0.46, 0.34);
    group.add(rightArm);

    const orbGroup = new THREE.Group();
    orbGroup.position.set(-0.07, -0.005, -0.14);
    const jadeCore = this.makeMat({
      color: 0xd1fae5,
      emissive: 0x10b981,
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.35,
    });
    const jadeRing = this.makeMat({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.85,
    });
    addPart(orbGroup, new THREE.OctahedronGeometry(0.07, 1), jadeCore, [0, 0, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.108, 0.0075, 8, 24), jadeRing, [0, 0, 0], [0.85, 0.2, 0]);
    addPart(orbGroup, new THREE.TorusGeometry(0.108, 0.0055, 8, 24), jadeRing, [0, 0, 0], [-0.4, 0.9, 0.3]);
    group.add(orbGroup);
    this.abilitySpinners.push(orbGroup);
    return group;
  }

  private applyAgentPalette(agentId: ValAgentId): void {
    const pal = VAL_AGENTS[agentId].palette;
    if (agentId === 'jett') {
      this.armMats.sleeve.color.setHex(0xdcebf7);
      this.armMats.trim.color.setHex(0x1d3557);
      this.armMats.cuff.color.setHex(0x38bdf8);
      this.armMats.cuff.emissive.setHex(0x0ea5e9);
      this.armMats.glove.color.setHex(0x1b2638);
      this.armMats.skin.color.set(pal.skin);
    } else if (agentId === 'phoenix') {
      this.armMats.sleeve.color.setHex(0x20242c);
      this.armMats.trim.color.setHex(0xf97316);
      this.armMats.cuff.color.setHex(0xfb923c);
      this.armMats.cuff.emissive.setHex(0xea580c);
      this.armMats.glove.color.setHex(0x1b1e25);
      this.armMats.skin.color.set(pal.skin);
    } else if (agentId === 'omen') {
      this.armMats.sleeve.color.setHex(0x222048);
      this.armMats.trim.color.setHex(0x94a3b8); // Wrapped metallic shadow bandages
      this.armMats.cuff.color.setHex(0x7c3aed);
      this.armMats.cuff.emissive.setHex(0x6d28d9);
      this.armMats.glove.color.setHex(0x141230);
      this.armMats.skin.color.setHex(0x2e1f60);
    } else if (agentId === 'sova') {
      this.armMats.sleeve.color.setHex(0x1e3a6e);
      this.armMats.trim.color.setHex(0xe8eef5);
      this.armMats.cuff.color.setHex(0x38bdf8);
      this.armMats.cuff.emissive.setHex(0x0284c7);
      this.armMats.glove.color.setHex(0x1e2c40);
      this.armMats.skin.color.set(pal.skin);
    } else {
      // Sage
      this.armMats.sleeve.color.setHex(0xf2f0e8);
      this.armMats.trim.color.setHex(0x0f5f4c);
      this.armMats.cuff.color.setHex(0x10b981);
      this.armMats.cuff.emissive.setHex(0x059669);
      this.armMats.glove.color.setHex(0x19262b);
      this.armMats.skin.color.set(pal.skin);
    }
  }

  /**
   * Feeds pointer mouse delta into damped VALORANT weapon look-sway.
   */
  feedMouseDelta(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.swayTargetX = THREE.MathUtils.clamp(this.swayTargetX - dx * 0.00055, -0.055, 0.055);
    this.swayTargetY = THREE.MathUtils.clamp(this.swayTargetY + dy * 0.00045, -0.042, 0.042);
  }

  private spawnShellCasing(model: BuiltModel): void {
    if (!model.ejectPoint) return;
    // Cap active casings for buttery 60+ FPS
    if (this.shells.length >= 16) {
      const oldest = this.shells.shift();
      if (oldest) this.shellGroup.remove(oldest.mesh);
    }
    const worldEject = model.ejectPoint.clone();
    this.animPivot.localToWorld(worldEject);

    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position.copy(worldEject);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    this.shellGroup.add(mesh);

    this.shells.push({
      mesh,
      vx: 0.72 + Math.random() * 0.35,
      vy: 0.45 + Math.random() * 0.28,
      vz: 0.14 + Math.random() * 0.18,
      rx: (Math.random() - 0.5) * 28,
      ry: (Math.random() - 0.5) * 28,
      rz: 18 + Math.random() * 14,
      age: 0,
      maxAge: 0.52,
    });
  }

  triggerShot(weaponId: ValWeaponId, recoilKick: number): void {
    if (weaponId === 'knife') {
      this.slashTimer = 0.28;
      return;
    }
    const kick = Math.max(0.012, Math.min(0.105, recoilKick * 2.4 + 0.026));
    this.recoilVel += kick * 13;
    this.recoilAmount = Math.min(0.145, this.recoilAmount + kick * 0.68);
    this.muzzleTimer = 0.056;
    this.inspectTimer = 0;

    if (weaponId === 'sheriff') {
      this.cylinderAngle += Math.PI / 3;
    } else if (weaponId === 'bucky') {
      this.pumpTimer = 0.38;
    } else if (weaponId === 'odin') {
      this.odinSpinVel = 24;
    }

    const model = this.weaponModels[weaponId];
    this.muzzleFlashGroup.position.copy(model.muzzlePoint);
    this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    const isSuppressed = weaponId === 'phantom' || weaponId === 'ghost' || weaponId === 'spectre';
    const scale =
      weaponId === 'operator' || weaponId === 'odin'
        ? 1.55
        : weaponId === 'bucky' || weaponId === 'judge' || weaponId === 'shorty'
          ? 1.3
          : isSuppressed
            ? 0.62
            : 1.05;
    this.muzzleFlashGroup.scale.setScalar(scale);
    this.muzzleLight.position.copy(model.muzzlePoint);
    this.muzzleLight.color.set(isSuppressed ? 0x7dd3fc : 0xffbe66);

    // Eject spinning 3D brass shell casing!
    this.spawnShellCasing(model);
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

    // Update flying 3D brass shell casings
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      if (!sh) continue;
      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        this.shellGroup.remove(sh.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      sh.vy -= 4.2 * dt;
      sh.mesh.position.x += sh.vx * dt;
      sh.mesh.position.y += sh.vy * dt;
      sh.mesh.position.z += sh.vz * dt;
      sh.mesh.rotation.x += sh.rx * dt;
      sh.mesh.rotation.y += sh.ry * dt;
      sh.mesh.rotation.z += sh.rz * dt;
    }

    // Hide viewmodel cleanly if dead/spectator or full sniper scope overlay active
    const hideForScope =
      (input.weaponId === 'operator' || input.weaponId === 'marshal') &&
      input.adsZoom >= 2.2 &&
      !input.equippedAbility;
    this.root.visible = input.visible && !hideForScope;
    if (!this.root.visible) {
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
      return;
    }

    // Track golden-hour Ascent sunlight dynamically with camera yaw
    const sunAngle = -input.cameraYaw + 0.7;
    this.sunLight.position.set(Math.cos(sunAngle) * 3.0, 3.4, Math.sin(sunAngle) * 3.0);

    // Sync Agent first-person arms & sleeves
    if (input.agentId !== this.currentAgent) {
      this.currentAgent = input.agentId;
      this.applyAgentPalette(input.agentId);
    }

    // Active visual rig priority: Blade Storm > Hunter's Fury > Equipped Ability > Weapon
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

    for (const [id, m] of Object.entries(this.weaponModels) as [ValWeaponId, BuiltModel][]) {
      m.group.visible = effectiveAbility === null && id === input.weaponId;
    }
    this.kunaiGroup.visible = showBladeStorm;
    for (let i = 0; i < this.kunaiBlades.length; i++) {
      const blade = this.kunaiBlades[i];
      if (blade) {
        blade.visible = i < input.bladeStormKnives;
        blade.position.y = -0.01 + Math.cos((i - 2) * 0.25) * 0.07 + Math.sin(this.idleTime * 5 + i) * 0.01;
      }
    }
    for (const [id, g] of Object.entries(this.abilityModels) as [ValAgentId, THREE.Group][]) {
      g.visible = effectiveAbility !== null && !showBladeStorm && id === input.agentId;
    }
    this.bowArrowGlow.emissiveIntensity = showHuntersFury ? 2.5 : 1.35;

    for (const spinner of this.abilitySpinners) {
      spinner.rotation.y += dt * 2.2;
      spinner.rotation.x = Math.sin(this.idleTime * 2.5) * 0.28;
    }

    // Weapon mechanical animations (Sheriff cylinder, Bucky pump action, Odin rotary barrels)
    const sheriffModel = this.weaponModels.sheriff;
    if (sheriffModel.cylinderMesh) {
      sheriffModel.cylinderMesh.rotation.z +=
        (this.cylinderAngle - sheriffModel.cylinderMesh.rotation.z) * Math.min(1, dt * 16);
    }
    const buckyModel = this.weaponModels.bucky;
    if (buckyModel.pumpMesh && buckyModel.pumpBaseZ !== undefined) {
      if (this.pumpTimer > 0) {
        this.pumpTimer = Math.max(0, this.pumpTimer - dt);
        const t = 1 - this.pumpTimer / 0.38;
        buckyModel.pumpMesh.position.z = buckyModel.pumpBaseZ + Math.sin(t * Math.PI) * 0.085;
      } else {
        buckyModel.pumpMesh.position.z = buckyModel.pumpBaseZ;
      }
    }
    const odinModel = this.weaponModels.odin;
    if (odinModel.rotaryBarrels && this.odinSpinVel > 0.01) {
      odinModel.rotaryBarrels.rotation.z += this.odinSpinVel * dt;
      this.odinSpinVel *= Math.exp(-5.5 * dt);
    }

    // Landing dip
    if (!this.lastGrounded && input.grounded) {
      this.landDip = 0.055;
    }
    this.lastGrounded = input.grounded;
    this.landDip = Math.max(0, this.landDip - dt * 0.28);

    // Smooth weapon draw/equip raise
    this.equipProgress = Math.min(1, this.equipProgress + dt * 4.5);
    const equipEase = 1 - Math.pow(1 - this.equipProgress, 3);

    // True ADS centering transition
    const adsTarget = effectiveAbility === null && input.adsZoom > 1.05 ? 1 : 0;
    this.currentAdsBlend += (adsTarget - this.currentAdsBlend) * Math.min(1, dt * 15);

    // Silky damped mouse look-sway
    const swayDecay = Math.exp(-10 * dt);
    this.swayTargetX *= swayDecay;
    this.swayTargetY *= swayDecay;
    const swayFollow = 1 - Math.exp(-14 * dt);
    this.swayCurrentX += (this.swayTargetX - this.swayCurrentX) * swayFollow;
    this.swayCurrentY += (this.swayTargetY - this.swayCurrentY) * swayFollow;
    const swayScale = 1 - this.currentAdsBlend * 0.78;
    this.swayPivot.position.set(
      this.swayCurrentX * swayScale * 0.65,
      this.swayCurrentY * swayScale * 0.55,
      0,
    );
    this.swayPivot.rotation.set(
      -this.swayCurrentY * swayScale * 1.45,
      this.swayCurrentX * swayScale * 1.6,
      -this.swayCurrentX * swayScale * 2.1,
    );

    // Walk bob & subtle idle breathing
    const moveFactor = input.grounded ? Math.min(1, input.movingSpeed / 5.4) : 0;
    this.bobPhase += dt * (2.2 + moveFactor * 8.4);
    const bobAmp = (0.0028 + moveFactor * 0.014) * (1 - this.currentAdsBlend * 0.75);
    const bobX = Math.sin(this.bobPhase) * bobAmp;
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * bobAmp * 1.15;

    // Punchy spring recoil kickback
    const springForce = -this.recoilAmount * 145 - this.recoilVel * 18.5;
    this.recoilVel += springForce * dt;
    this.recoilAmount = Math.max(0, this.recoilAmount + this.recoilVel * dt);

    // Base anchor: hip-fire right-bottom vs ADS holographic sight centered vs ability centered
    let baseX = 0.245;
    let baseY = -0.215;
    let baseZ = -0.44;
    let baseRotY = 0.045;
    if (effectiveAbility !== null) {
      baseX = 0.06;
      baseY = -0.21;
      baseZ = -0.41;
      baseRotY = 0;
    } else if (this.currentAdsBlend > 0.001) {
      const adsOff = this.weaponModels[input.weaponId].adsOffset ?? [0, -0.098, -0.3];
      baseX = THREE.MathUtils.lerp(0.245, adsOff[0], this.currentAdsBlend);
      baseY = THREE.MathUtils.lerp(-0.215, adsOff[1], this.currentAdsBlend);
      baseZ = THREE.MathUtils.lerp(-0.44, adsOff[2], this.currentAdsBlend);
      baseRotY = THREE.MathUtils.lerp(0.045, 0.0, this.currentAdsBlend);
    }

    const crouchRoll = input.crouch && effectiveAbility === null ? 0.055 * (1 - this.currentAdsBlend) : 0;

    // Reload choreography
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

    // [Y] Weapon inspect flourish
    let inspectYawY = 0;
    let inspectRollZ = 0;
    let inspectX = 0;
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      const t = 1 - this.inspectTimer / this.inspectDuration;
      const env = Math.sin(t * Math.PI);
      inspectYawY = Math.sin(t * Math.PI * 2) * 0.58;
      inspectRollZ = env * 0.44;
      inspectX = -env * 0.085;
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
      slashX = -swing * 0.23;
      slashZ = -swing * 0.17;
      slashRotY = swing * 0.88;
      slashRotZ = swing * 0.68;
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
      const alpha = this.muzzleTimer / 0.056;
      this.muzzleFlashGroup.visible = effectiveAbility === null;
      this.muzzleLight.intensity = alpha * 3.8;
    } else {
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
    }
  }

  dispose(): void {
    for (const sh of this.shells) {
      this.shellGroup.remove(sh.mesh);
    }
    this.shells.length = 0;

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
