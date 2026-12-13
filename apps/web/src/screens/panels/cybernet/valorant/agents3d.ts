import * as THREE from 'three';
import { VAL_AGENTS, type ValAgentId, type ValParticipantState, type ValWeaponId } from '@cozy/game-data';

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

export interface ValAgentRigHandle {
  group: THREE.Group;
  agentId: ValAgentId;
  isEnemy: boolean;
  updateState: (params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    speed: number;
    crouch: boolean;
    alive: boolean;
    revealed: boolean;
    weaponId: ValWeaponId;
    dtSec: number;
    timeSec: number;
    showcase?: boolean;
    shroudedStepProgress?: number;
    dismissActive?: boolean;
    dismissInvisible?: boolean;
    empressActive?: boolean;
    customWeapon?: 'headhunter' | 'tour_de_force' | null;
  }) => void;
  triggerMuzzleFlash: () => void;
  triggerHitFlash: () => void;
  dispose: () => void;
}

const INVERTED_HULL_VERT_SHADER = /* glsl */ `
  uniform float uThickness;
  void main() {
    vec3 n = length(normal) > 0.0001 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
    vec3 extruded = position + n * uThickness;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
  }
`;

const INVERTED_HULL_FRAG_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity);
  }
`;

export interface CreateAgentRigOptions {
  showcase?: boolean;
}

function getParticipantWeaponId(p: ValParticipantState): ValWeaponId {
  if (p.activeSlot === 'melee') return 'knife';
  if (p.activeSlot === 'primary' && p.primary) return p.primary;
  return p.secondary;
}

export { getParticipantWeaponId };

interface AgentStyleColors {
  jacket: number;
  vest: number;
  pants: number;
  accent: number;
  trim: number;
  boot: number;
  glove: number;
  skin: number;
  hair: number;
  glow: number;
}

function getAgentStyleColors(agentId: ValAgentId): AgentStyleColors {
  switch (agentId) {
    case 'jett':
      return {
        jacket: 0xdcebf7, // Crisp icy-white & pale sky windbreaker
        vest: 0x1d3557, // Deep aerodynamic navy chest vest
        pants: 0x1e293b,
        accent: 0x38bdf8, // Radiant sky-cyan wind trim
        trim: 0xf8fafc,
        boot: 0x162133,
        glove: 0x1c2738,
        skin: 0xf3cbb0,
        hair: 0xf4f7fb,
        glow: 0x7dd3fc,
      };
    case 'phoenix':
      return {
        jacket: 0x20242c, // Athletic charcoal-obsidian streetwear bomber
        vest: 0x2c303a,
        pants: 0x1a1e26,
        accent: 0xf97316, // Blazing Phoenix amber-orange
        trim: 0xfbbf24, // Luminous gold collar/seam accent
        boot: 0x181a20,
        glove: 0x22262e,
        skin: 0x7c4a2d,
        hair: 0x1b1614,
        glow: 0xfb923c,
      };
    case 'omen':
      return {
        jacket: 0x252452, // Deep shadowy indigo cowl & mantle
        vest: 0x181938,
        pants: 0x13152a,
        accent: 0x7c3aed, // Arcane shadow-violet
        trim: 0x94a3b8, // Metallic silver-violet forearm bandages
        boot: 0x101324,
        glove: 0x1e1b4b,
        skin: 0x070614, // Pitch-black shadow void face
        hair: 0x18173c,
        glow: 0x60a5fa, // Razor-sharp electric-blue eye slits
      };
    case 'sova':
      return {
        jacket: 0x1e3a6e, // Deep Baltic-blue armored hunter coat
        vest: 0x2a457a,
        pants: 0x1e293b,
        accent: 0x38bdf8, // Electric hunter cyan
        trim: 0xe8eef5, // White furred tactical shoulder cape
        boot: 0x192230,
        glove: 0x223045,
        skin: 0xefc3a3,
        hair: 0xf3d478, // Sculpted golden-blond
        glow: 0x38bdf8,
      };
    case 'sage':
      return {
        jacket: 0xf2f0e8, // Crisp ivory-white martial sentinel coat
        vest: 0x0f5f4c, // Deep jade-teal inner tunic
        pants: 0x1b262c,
        accent: 0x10b981, // Radiant emerald Radianite
        trim: 0x34d399,
        boot: 0x182328,
        glove: 0x1e2b30,
        skin: 0xf4cfb6,
        hair: 0x141820, // Sleek jet-black
        glow: 0x34d399,
      };
    case 'reyna':
      return {
        jacket: 0x2e1047, // Regal royal plum-violet tactical suit
        vest: 0x170a29, // Matte obsidian waist corset & harness
        pants: 0x140921,
        accent: 0xc084fc, // Radiant soul-violet trim
        trim: 0xe879f9, // Luminous magenta energy highlights
        boot: 0x160a22,
        glove: 0x1f0d36,
        skin: 0xd9a07b,
        hair: 0x191130, // Deep raven-violet sweeping locks
        glow: 0xe879f9, // Intense magenta-violet Soul glow
      };
    case 'brimstone':
      return {
        jacket: 0x273547, // Rugged navy-slate tactical combat shirt
        vest: 0x45505c, // Heavy ballistic steel-olive plate carrier
        pants: 0x242c36,
        accent: 0xf97316, // Iconic Brimstone tactical orange
        trim: 0xfbbf24, // Brass commander insignia & chevrons
        boot: 0x1c1917,
        glove: 0x292524,
        skin: 0xd6a481,
        hair: 0x57534e, // Salt-and-pepper veteran hair & beard
        glow: 0xfb923c, // Glowing tactical amber orbital HUD
      };
    case 'chamber':
      return {
        jacket: 0x1b2c49, // Tailored Parisian midnight-navy blazer
        vest: 0xf1ece1, // Crisp ivory waistcoat & dress shirt
        pants: 0x152033,
        accent: 0xeab308, // Polished 24k gold filigree & tattoos
        trim: 0xfde047, // Champagne gold piping & silk tie
        boot: 0x1d1613,
        glove: 0x191f2b,
        skin: 0xecc5a8,
        hair: 0x29211c, // Sharp swept-back dark brunette
        glow: 0xfacc15, // Radiant golden Rendezvous aura
      };
  }
}

export function createAgentRig(
  agentId: ValAgentId,
  isEnemy: boolean,
  options: CreateAgentRigOptions = {},
): ValAgentRigHandle {
  const showcaseInit = Boolean(options.showcase);
  const spec = VAL_AGENTS[agentId];
  const colors = getAgentStyleColors(agentId);

  const disposableGeoms: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeoms.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Subtle VALORANT crimson enemy rim ONLY on armor trim (keep base agent colors crisp & authentic!)
  const enemyRimColor = new THREE.Color(0xff3048);

  const makeMat = (
    color: number,
    roughness = 0.62,
    metalness = 0.14,
    isArmorTrim = false,
  ): THREE.MeshStandardMaterial =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: isEnemy && isArmorTrim ? enemyRimColor : 0x000000,
        emissiveIntensity: isEnemy && isArmorTrim ? 0.24 : 0,
        roughness,
        metalness,
      }),
    );

  const jacketMat = makeMat(colors.jacket, 0.56, 0.14, true);
  const vestMat = makeMat(colors.vest, 0.52, 0.24, true);
  const pantsMat = makeMat(colors.pants, 0.72, 0.1, false);
  const bootMat = makeMat(colors.boot, 0.6, 0.24, false);
  const gloveMat = makeMat(colors.glove, 0.58, 0.18, false);
  const trimMat = makeMat(colors.trim, 0.48, 0.22, true);
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: colors.accent,
      emissive: isEnemy
        ? new THREE.Color(colors.accent).lerp(enemyRimColor, 0.45)
        : new THREE.Color(colors.accent),
      emissiveIntensity: isEnemy ? 0.36 : 0.22,
      roughness: 0.38,
      metalness: 0.28,
    }),
  );
  const glowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: colors.glow,
      emissive: colors.glow,
      emissiveIntensity: 1.65,
      roughness: 0.14,
      metalness: 0.1,
    }),
  );
  const darkEyeMat = makeMat(0x161a22, 0.25, 0.1, false);
  const beltMetalMat = makeMat(0x526175, 0.35, 0.75, false);

  // True Inverted-Hull Vertex-Normal Extruded Outlines (Riot VALORANT comic-tactical silhouettes!)
  const baseOutlineHex = isEnemy ? 0xff2e45 : 0x0b101b;
  const baseOutlineOpacity = isEnemy ? 0.9 : 0.84;
  const outlineMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: INVERTED_HULL_VERT_SHADER,
      fragmentShader: INVERTED_HULL_FRAG_SHADER,
      uniforms: {
        uThickness: { value: isEnemy ? 0.0135 : 0.0085 },
        uColor: { value: new THREE.Color(baseOutlineHex) },
        uOpacity: { value: baseOutlineOpacity },
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: true,
    }),
  );

  const addOutlinedPart = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    _outlineFactor = 1.045,
  ): THREE.Mesh => {
    const mesh = addMesh(parent, geometry, material, pos, rot, scale, true);
    addMesh(parent, geometry, outlineMat, pos, rot, scale, false);
    return mesh;
  };

  const flashableMaterials: THREE.MeshStandardMaterial[] = [
    jacketMat,
    vestMat,
    pantsMat,
    accentMat,
    trimMat,
    bootMat,
    gloveMat,
  ];
  const baseEmissives = flashableMaterials.map((m) => ({
    color: m.emissive.clone(),
    intensity: m.emissiveIntensity,
  }));

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Shared tapered human limb geometries
  const thighGeo = trackGeom(new THREE.CylinderGeometry(0.086, 0.066, 0.4, 10));
  const kneeGeo = trackGeom(new THREE.SphereGeometry(0.06, 8, 6));
  const calfGeo = trackGeom(new THREE.CylinderGeometry(0.064, 0.048, 0.35, 10));
  const bootCuffGeo = trackGeom(new THREE.CylinderGeometry(0.056, 0.06, 0.11, 10));
  const bootToeGeo = trackGeom(new THREE.CapsuleGeometry(0.052, 0.1, 6, 10));
  const bootSoleGeo = trackGeom(new THREE.BoxGeometry(0.115, 0.036, 0.23));

  const upperArmGeo = trackGeom(new THREE.CylinderGeometry(0.056, 0.045, 0.25, 10));
  const elbowGeo = trackGeom(new THREE.SphereGeometry(0.046, 8, 6));
  const forearmGeo = trackGeom(new THREE.CylinderGeometry(0.046, 0.036, 0.24, 10));
  const cuffGeo = trackGeom(new THREE.CylinderGeometry(0.044, 0.044, 0.048, 10));
  const handGeo = trackGeom(new THREE.SphereGeometry(0.042, 8, 8));

  // ---- SCULPTED LEGS (hip at y = 0.84, boots rest cleanly at y = 0.0) ----
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.84, 0);

    // Tapered thigh
    addOutlinedPart(hip, thighGeo, pantsMat, [0, -0.2, 0], [0, 0, 0], [1.0, 1.0, 1.08]);
    // Thigh tactical holster strap on right leg
    if (side === 1) {
      addMesh(
        hip,
        trackGeom(new THREE.CylinderGeometry(0.082, 0.076, 0.05, 10)),
        bootMat,
        [0, -0.17, 0],
        [0, 0, 0],
        [1.04, 1.0, 1.12],
      );
      addMesh(hip, trackGeom(new THREE.BoxGeometry(0.045, 0.11, 0.065)), vestMat, [0.082, -0.17, 0]);
    }
    // Contoured knee guard
    addMesh(hip, kneeGeo, vestMat, [0, -0.4, -0.025], [0, 0, 0], [1.05, 0.95, 0.8]);
    addMesh(hip, trackGeom(new THREE.BoxGeometry(0.082, 0.068, 0.032)), accentMat, [0, -0.4, -0.068]);

    // Articulated lower leg + combat boot
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    addOutlinedPart(knee, calfGeo, pantsMat, [0, -0.175, 0.008], [0, 0, 0], [1.0, 1.0, 1.06]);
    addMesh(knee, bootCuffGeo, bootMat, [0, -0.34, 0.005]);
    // Sculpted combat boot toe & beveled sole touching y = 0.0
    addMesh(knee, bootToeGeo, bootMat, [0, -0.39, -0.042], [Math.PI / 2, 0, 0], [1.02, 1.0, 0.88]);
    addMesh(knee, bootSoleGeo, bootMat, [0, -0.422, -0.035]);
    hip.add(knee);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---- ATHLETIC V-SHAPED TORSO & ARMORED VEST (y = 0.84 .. 1.43) ----
  const torso = new THREE.Group();
  torso.position.set(0, 0.84, 0);
  bodyPivot.add(torso);

  // Sculpted pelvis
  const pelvisGeo = trackGeom(new THREE.CylinderGeometry(0.148, 0.142, 0.14, 12));
  addOutlinedPart(torso, pelvisGeo, pantsMat, [0, 0.05, 0], [0, 0, 0], [1.14, 1.0, 0.74]);

  // Tactical utility belt + buckle + side pouches
  const beltGeo = trackGeom(new THREE.TorusGeometry(0.165, 0.028, 8, 18));
  addMesh(torso, beltGeo, bootMat, [0, 0.115, 0], [Math.PI / 2, 0, 0], [1.05, 0.72, 1.0]);
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.078, 0.058, 0.034)), beltMetalMat, [0, 0.115, -0.125]);
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.055, 0.095, 0.082)), vestMat, [-0.185, 0.095, -0.01]);
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.055, 0.095, 0.082)), vestMat, [0.185, 0.095, -0.01]);

  // Sculpted V-tapered athletic upper torso
  const upperTorsoGeo = trackGeom(new THREE.CylinderGeometry(0.222, 0.146, 0.46, 12));
  addOutlinedPart(torso, upperTorsoGeo, jacketMat, [0, 0.355, 0], [0, 0, 0], [1.06, 1.0, 0.62]);

  // Contoured front armored chest vest + clavicle plates + back tactical rig
  const chestPlateGeo = trackGeom(new THREE.CylinderGeometry(0.195, 0.148, 0.34, 10));
  addMesh(torso, chestPlateGeo, vestMat, [0, 0.38, -0.014], [0, 0, 0], [1.02, 1.0, 0.65]);
  // Diagonal chest tactical harness accent
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.045, 0.36, 0.028)),
    accentMat,
    [-0.085, 0.39, -0.128],
    [0, 0, 0.14],
  );
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.045, 0.36, 0.028)),
    accentMat,
    [0.085, 0.39, -0.128],
    [0, 0, -0.14],
  );
  // Subtle sculpted collar base
  addMesh(
    torso,
    trackGeom(new THREE.CylinderGeometry(0.108, 0.132, 0.085, 12)),
    vestMat,
    [0, 0.585, 0.005],
    [0, 0, 0],
    [1.04, 1.0, 0.92],
  );

  // Angled sculpted shoulder pauldrons
  const pauldronGeo = trackGeom(new THREE.SphereGeometry(0.086, 10, 8));
  addOutlinedPart(torso, pauldronGeo, jacketMat, [-0.242, 0.525, 0], [0, 0, 0.22], [1.1, 0.84, 1.04]);
  addOutlinedPart(torso, pauldronGeo, jacketMat, [0.242, 0.525, 0], [0, 0, -0.22], [1.1, 0.84, 1.04]);
  // Crisp accent stripe across shoulder caps
  addMesh(
    torso,
    trackGeom(new THREE.TorusGeometry(0.072, 0.013, 6, 12, Math.PI)),
    accentMat,
    [-0.248, 0.545, 0],
    [0, Math.PI / 2, 0.18],
  );
  addMesh(
    torso,
    trackGeom(new THREE.TorusGeometry(0.072, 0.013, 6, 12, Math.PI)),
    accentMat,
    [0.248, 0.545, 0],
    [0, -Math.PI / 2, -0.18],
  );

  // ---- NECK & SCULPTED STYLIZED HEAD (y = 1.42 .. 1.80, exact headshot hitbox!) ----
  const head = new THREE.Group();
  head.position.set(0, 0.59, 0);
  torso.add(head);

  // Glazed ceramic shells, cut brow and brass cheek vents. The crest reads from behind too.
  addMesh(head, trackGeom(new THREE.CylinderGeometry(0.068, 0.078, 0.14, 8)), vestMat, [0, 0.05, 0]);
  addOutlinedPart(
    head,
    trackGeom(new THREE.SphereGeometry(0.14, 10, 8)),
    jacketMat,
    [0, 0.216, 0.008],
    [0, 0, 0],
    [0.95, 1, 1],
  );
  addOutlinedPart(
    head,
    trackGeom(new THREE.CylinderGeometry(0.126, 0.069, 0.13, 8)),
    vestMat,
    [0, 0.139, -0.022],
  );
  addMesh(
    head,
    trackGeom(new THREE.SphereGeometry(0.12, 10, 6)),
    darkEyeMat,
    [0, 0.213, -0.056],
    [0, 0, 0],
    [1.04, 0.55, 0.85],
  );
  const crest = VAL_AGENTS[agentId].role;
  const sidePlate = trackGeom(new THREE.BoxGeometry(0.032, 0.092, 0.083));
  const lens = trackGeom(new THREE.BoxGeometry(0.087, 0.017, 0.025));
  const fin = trackGeom(new THREE.ConeGeometry(0.048, 0.14, 4));
  const vent = trackGeom(new THREE.BoxGeometry(0.008, 0.032, 0.012));
  for (const side of [-1, 1]) {
    addMesh(head, sidePlate, trimMat, [side * 0.129, 0.19, 0], [0.25, 0, 0]);
    addMesh(head, lens, glowMat, [side * 0.049, 0.217, -0.145], [0, side * 0.34, side * 0.18]);
    for (let i = 0; i < 3; i++)
      addMesh(
        head,
        vent,
        beltMetalMat,
        [side * (0.012 + 0.012 * i), 0.122 + 0.005 * i, -0.113],
        [0.28, 0, side * -0.26],
      );
    if (crest === 'Duelist')
      addMesh(head, fin, accentMat, [side * 0.105, 0.308, 0.045], [0.35, 0, -side * 0.46]);
    if (crest === 'Initiator')
      addMesh(head, sidePlate, accentMat, [side * 0.135, 0.269, 0.026], [0.58, 0, 0], [0.68, 1.5, 0.52]);
  }
  if (crest === 'Controller') {
    addMesh(head, trackGeom(new THREE.CylinderGeometry(0.105, 0.198, 0.064, 10)), trimMat, [0, 0.306, 0]);
    addMesh(head, trackGeom(new THREE.CylinderGeometry(0.198, 0.198, 0.009, 10)), accentMat, [0, 0.274, 0]);
  }
  if (crest === 'Sentinel') {
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.123, 0.016, 6, 12)),
      accentMat,
      [0, 0.267, 0.055],
      [0.34, 0, 0],
    );
  }
  const seal = trackGeom(new THREE.OctahedronGeometry(0.032));
  addMesh(head, seal, accentMat, [0, 0.279, -0.119], [0, 0, 0], [0.72, 1.1, 0.5]);
  addMesh(head, seal, accentMat, [0, 0.221, 0.143], [0, 0, 0], [1, 1.7, 0.48]);

  // ---- ARTICULATED 2-SEGMENT ARMS IN GENUINE TWO-HANDED TACTICAL SHOOTER STANCE ----
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.24, 0.505, 0.0);
  torso.add(rightShoulder);

  const rightUpperArm = new THREE.Group();
  rightUpperArm.rotation.set(0.55, -0.14, -0.18);
  addOutlinedPart(rightUpperArm, upperArmGeo, jacketMat, [0, -0.12, 0]);
  addMesh(rightUpperArm, elbowGeo, vestMat, [0, -0.245, 0]);
  rightShoulder.add(rightUpperArm);

  const rightForearm = new THREE.Group();
  rightForearm.position.set(0, -0.245, 0);
  rightForearm.rotation.set(0.95, -0.12, 0.14);
  addOutlinedPart(rightForearm, forearmGeo, agentId === 'omen' ? trimMat : jacketMat, [0, -0.115, 0]);
  addMesh(
    rightForearm,
    cuffGeo,
    agentId === 'phoenix' ? glowMat : accentMat,
    [0, -0.215, 0],
    [0, 0, 0],
    [1, 1, 1],
    false,
  );
  addMesh(rightForearm, handGeo, gloveMat, [0, -0.255, 0], [0, 0, 0], [0.95, 1.15, 0.95]);
  rightUpperArm.add(rightForearm);

  // Left arm reaching across to cradle weapon handguard (or raised holding ability orb in showcase!)
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.24, 0.505, 0.0);
  torso.add(leftShoulder);

  const leftUpperArm = new THREE.Group();
  leftUpperArm.rotation.set(0.75, 0.42, 0.22);
  addOutlinedPart(leftUpperArm, upperArmGeo, jacketMat, [0, -0.12, 0]);
  addMesh(leftUpperArm, elbowGeo, vestMat, [0, -0.245, 0]);
  leftShoulder.add(leftUpperArm);

  const leftForearm = new THREE.Group();
  leftForearm.position.set(0, -0.245, 0);
  leftForearm.rotation.set(0.88, 0.42, -0.26);
  addOutlinedPart(leftForearm, forearmGeo, agentId === 'omen' ? trimMat : jacketMat, [0, -0.115, 0]);
  addMesh(
    leftForearm,
    cuffGeo,
    agentId === 'phoenix' ? glowMat : accentMat,
    [0, -0.215, 0],
    [0, 0, 0],
    [1, 1, 1],
    false,
  );
  addMesh(leftForearm, handGeo, gloveMat, [0, -0.255, 0], [0, 0, 0], [0.95, 1.15, 0.95]);
  // Brimstone armored left-wrist Tactical iPad Bracer with glowing orbital screen!
  if (agentId === 'brimstone') {
    addMesh(
      leftForearm,
      trackGeom(new THREE.BoxGeometry(0.088, 0.13, 0.036)),
      vestMat,
      [-0.035, -0.14, -0.026],
      [0, -0.32, 0],
    );
    addMesh(
      leftForearm,
      trackGeom(new THREE.BoxGeometry(0.072, 0.104, 0.014)),
      glowMat,
      [-0.044, -0.14, -0.042],
      [0, -0.32, 0],
      [1, 1, 1],
      false,
    );
  }
  leftUpperArm.add(leftForearm);

  // Hovering signature ability orb in left palm (visible during Agent Select Showcase!)
  const showcaseOrbGroup = new THREE.Group();
  showcaseOrbGroup.position.set(0, -0.34, -0.02);
  showcaseOrbGroup.visible = showcaseInit;
  const orbCore = addMesh(
    showcaseOrbGroup,
    trackGeom(
      agentId === 'jett'
        ? new THREE.ConeGeometry(0.025, 0.22, 4)
        : agentId === 'sova'
          ? new THREE.ConeGeometry(0.024, 0.24, 5)
          : agentId === 'chamber'
            ? new THREE.BoxGeometry(0.095, 0.13, 0.012)
            : agentId === 'reyna'
              ? new THREE.SphereGeometry(0.072, 12, 10)
              : new THREE.OctahedronGeometry(0.068, 1),
    ),
    glowMat,
    [0, 0, 0],
    [0, 0, 0],
    [1, 1, 1],
    false,
  );
  const orbRing = addMesh(
    showcaseOrbGroup,
    trackGeom(new THREE.TorusGeometry(0.095, 0.008, 6, 18)),
    accentMat,
    [0, 0, 0],
    [0.7, 0.3, 0],
    [1, 1, 1],
    false,
  );
  leftForearm.add(showcaseOrbGroup);

  // ---- WORLD-SPACE MULTI-PART MINIATURE 3D WEAPON (adapts cleanly for all 18 ValWeaponIds!) ----
  const gunMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b2433, roughness: 0.36, metalness: 0.8 }),
  );
  const gunTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.32, metalness: 0.72 }),
  );
  const gunAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isEnemy ? 0xff4655 : new THREE.Color(spec.palette.accent),
      emissive: isEnemy ? 0xff4655 : new THREE.Color(spec.palette.accent),
      emissiveIntensity: 0.85,
      roughness: 0.24,
    }),
  );

  // Attach weapon cleanly to torso-aimed anchor so two hands align naturally
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.11, 0.385, -0.31);
  torso.add(weaponPivot);

  const gunReceiver = addMesh(
    weaponPivot,
    trackGeom(new THREE.BoxGeometry(0.056, 0.082, 0.44)),
    gunMat,
    [0, 0, -0.06],
  );
  const gunStock = addMesh(
    weaponPivot,
    trackGeom(new THREE.BoxGeometry(0.044, 0.072, 0.19)),
    gunTrimMat,
    [0, -0.015, 0.22],
  );
  const gunMag = addMesh(
    weaponPivot,
    trackGeom(new THREE.BoxGeometry(0.03, 0.15, 0.055)),
    gunMat,
    [0, -0.09, -0.1],
    [0.24, 0, 0],
  );
  const gunBarrel = addMesh(
    weaponPivot,
    trackGeom(new THREE.CylinderGeometry(0.016, 0.018, 0.34, 8)),
    gunMat,
    [0, 0.016, -0.4],
    [Math.PI / 2, 0, 0],
  );
  const gunOptic = addMesh(
    weaponPivot,
    trackGeom(new THREE.CylinderGeometry(0.022, 0.018, 0.16, 8)),
    gunTrimMat,
    [0, 0.068, -0.04],
    [Math.PI / 2, 0, 0],
  );
  const gunStripe = addMesh(
    weaponPivot,
    trackGeom(new THREE.BoxGeometry(0.062, 0.014, 0.3)),
    gunAccentMat,
    [0, 0.024, -0.08],
    [0, 0, 0],
    [1, 1, 1],
    false,
  );

  // Muzzle flash starburst on weapon tip
  const muzzleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const muzzleMesh = addMesh(
    weaponPivot,
    trackGeom(new THREE.ConeGeometry(0.085, 0.3, 5)),
    muzzleMat,
    [0, 0.016, -0.64],
    [-Math.PI / 2, 0, 0],
    [1, 1, 1],
    false,
  );
  muzzleMesh.visible = false;

  // Sleek teammate floating chevron indicator (hidden in Showcase mode!)
  let allyChevron: THREE.Mesh | null = null;
  if (!isEnemy && !showcaseInit) {
    const chevMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      }),
    );
    allyChevron = addMesh(
      torso,
      trackGeom(new THREE.OctahedronGeometry(0.075, 0)),
      chevMat,
      [0, 1.18, 0],
      [0, 0, 0],
      [1, 1.35, 1],
      false,
    );
  }

  // ---- SOVA RECON WALLHACK SILHOUETTE (depthTest: false, renderOrder: 999) ----
  const xrayGroup = new THREE.Group();
  xrayGroup.visible = false;
  const xrayFillMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2238,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const xrayRimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8fa3,
      transparent: true,
      opacity: 0.85,
      wireframe: true,
      depthTest: false,
      depthWrite: false,
    }),
  );

  const addXrayPart = (
    geom: THREE.BufferGeometry,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const fill = new THREE.Mesh(geom, xrayFillMat);
    fill.position.set(pos[0], pos[1], pos[2]);
    fill.scale.set(scale[0], scale[1], scale[2]);
    fill.renderOrder = 999;
    xrayGroup.add(fill);

    const wire = new THREE.Mesh(geom, xrayRimMat);
    wire.position.set(pos[0], pos[1], pos[2]);
    wire.scale.set(scale[0], scale[1], scale[2]);
    wire.renderOrder = 1000;
    xrayGroup.add(wire);
  };

  addXrayPart(trackGeom(new THREE.SphereGeometry(0.145, 10, 8)), [0, 1.64, 0], [0.92, 1.08, 0.96]);
  addXrayPart(trackGeom(new THREE.CylinderGeometry(0.24, 0.16, 0.54, 10)), [0, 1.16, 0], [1.08, 1.0, 0.68]);
  addXrayPart(trackGeom(new THREE.CylinderGeometry(0.09, 0.06, 0.78, 8)), [-0.11, 0.41, 0]);
  addXrayPart(trackGeom(new THREE.CylinderGeometry(0.09, 0.06, 0.78, 8)), [0.11, 0.41, 0]);
  bodyPivot.add(xrayGroup);

  let stridePhase = Math.random() * Math.PI * 2;
  let crouchBlend = 0;
  let deathBlend = 0;
  let muzzleTimer = 0;
  let hitFlashTimer = 0;
  let lastWeaponKey = '';

  const defaultGunColor = 0x1b2433;
  const defaultGunTrimColor = 0x475569;
  const defaultGunAccentHex = isEnemy ? 0xff4655 : new THREE.Color(spec.palette.accent).getHex();

  const updateWeaponSilhouette = (
    weaponId: ValWeaponId,
    customWeapon: 'headhunter' | 'tour_de_force' | null = null,
  ) => {
    const key = customWeapon ? `custom_${customWeapon}` : weaponId;
    if (key === lastWeaponKey) return;
    lastWeaponKey = key;

    if (customWeapon === 'headhunter') {
      gunMat.color.setHex(0xf3efe6);
      gunTrimMat.color.setHex(0xeab308);
      gunAccentMat.color.setHex(0xfacc15);
      gunAccentMat.emissive.setHex(0xeab308);
      gunReceiver.scale.set(0.82, 0.84, 0.66);
      gunStock.visible = false;
      gunMag.visible = false;
      gunBarrel.visible = true;
      gunBarrel.scale.set(0.95, 0.72, 0.95);
      gunOptic.visible = true;
      gunOptic.scale.set(0.62, 0.45, 0.62);
      gunStripe.visible = true;
      gunStripe.scale.set(0.84, 0.9, 0.68);
      muzzleMesh.position.z = -0.52;
      return;
    }

    if (customWeapon === 'tour_de_force') {
      gunMat.color.setHex(0xf6f3ec);
      gunTrimMat.color.setHex(0xeab308);
      gunAccentMat.color.setHex(0xfde047);
      gunAccentMat.emissive.setHex(0xf59e0b);
      gunReceiver.scale.set(1.12, 1.1, 1.32);
      gunStock.visible = true;
      gunStock.scale.set(1.02, 1.0, 1.18);
      gunMag.visible = true;
      gunMag.scale.set(1.05, 0.82, 1.1);
      gunBarrel.visible = true;
      gunBarrel.scale.set(1.18, 1.7, 1.18);
      gunOptic.visible = true;
      gunOptic.scale.set(1.32, 1.5, 1.32);
      gunStripe.visible = true;
      gunStripe.scale.set(1.15, 1.05, 1.3);
      muzzleMesh.position.z = -0.94;
      return;
    }

    gunMat.color.setHex(defaultGunColor);
    gunTrimMat.color.setHex(defaultGunTrimColor);
    gunAccentMat.color.setHex(defaultGunAccentHex);
    gunAccentMat.emissive.setHex(defaultGunAccentHex);

    if (weaponId === 'knife') {
      gunReceiver.scale.set(0.35, 0.45, 0.45);
      gunStock.visible = false;
      gunMag.visible = false;
      gunBarrel.visible = false;
      gunOptic.visible = false;
      gunStripe.visible = true;
      gunStripe.scale.set(0.35, 0.6, 0.45);
      muzzleMesh.position.z = -0.28;
    } else if (
      weaponId === 'classic' ||
      weaponId === 'shorty' ||
      weaponId === 'frenzy' ||
      weaponId === 'ghost' ||
      weaponId === 'sheriff'
    ) {
      const longPistol = weaponId === 'ghost' || weaponId === 'sheriff';
      gunReceiver.scale.set(0.76, 0.78, 0.56);
      gunStock.visible = false;
      gunMag.visible = weaponId === 'frenzy';
      gunMag.scale.set(0.85, 0.95, 0.85);
      gunBarrel.visible = longPistol || weaponId === 'shorty';
      gunBarrel.scale.set(weaponId === 'shorty' ? 1.35 : 0.9, weaponId === 'ghost' ? 0.85 : 0.55, 0.9);
      gunOptic.visible = false;
      gunStripe.visible = true;
      gunStripe.scale.set(0.76, 0.8, 0.55);
      muzzleMesh.position.z = weaponId === 'ghost' ? -0.58 : -0.44;
    } else if (weaponId === 'operator' || weaponId === 'marshal') {
      const isOp = weaponId === 'operator';
      gunReceiver.scale.set(isOp ? 1.15 : 0.92, isOp ? 1.15 : 0.95, isOp ? 1.3 : 1.15);
      gunStock.visible = true;
      gunStock.scale.set(1.0, 1.0, 1.15);
      gunMag.visible = isOp;
      gunMag.scale.set(1.1, 0.85, 1.15);
      gunBarrel.visible = true;
      gunBarrel.scale.set(isOp ? 1.2 : 0.9, isOp ? 1.65 : 1.45, isOp ? 1.2 : 0.9);
      gunOptic.visible = true;
      gunOptic.scale.set(isOp ? 1.35 : 1.05, isOp ? 1.55 : 1.15, isOp ? 1.35 : 1.05);
      gunStripe.visible = true;
      gunStripe.scale.set(1.1, 1.0, 1.25);
      muzzleMesh.position.z = isOp ? -0.92 : -0.82;
    } else if (weaponId === 'ares' || weaponId === 'odin') {
      const isOdin = weaponId === 'odin';
      gunReceiver.scale.set(isOdin ? 1.45 : 1.22, isOdin ? 1.35 : 1.15, 1.22);
      gunStock.visible = true;
      gunStock.scale.set(1.2, 1.15, 1.05);
      gunMag.visible = true;
      gunMag.scale.set(isOdin ? 2.4 : 1.85, 1.0, 1.65);
      gunBarrel.visible = true;
      gunBarrel.scale.set(isOdin ? 1.85 : 1.35, 1.32, isOdin ? 1.85 : 1.35);
      gunOptic.visible = true;
      gunOptic.scale.set(0.9, 0.85, 0.9);
      gunStripe.visible = true;
      gunStripe.scale.set(isOdin ? 1.42 : 1.2, 1.1, 1.18);
      muzzleMesh.position.z = -0.82;
    } else if (weaponId === 'stinger' || weaponId === 'spectre') {
      gunReceiver.scale.set(0.92, 0.92, 0.82);
      gunStock.visible = true;
      gunStock.scale.set(0.85, 0.85, 0.82);
      gunMag.visible = true;
      gunMag.scale.set(0.85, 1.05, 0.82);
      gunBarrel.visible = true;
      gunBarrel.scale.set(weaponId === 'spectre' ? 1.2 : 0.85, weaponId === 'spectre' ? 0.9 : 0.55, 1.0);
      gunOptic.visible = true;
      gunOptic.scale.set(0.8, 0.65, 0.8);
      gunStripe.visible = true;
      gunStripe.scale.set(0.92, 0.9, 0.82);
      muzzleMesh.position.z = weaponId === 'spectre' ? -0.64 : -0.52;
    } else if (weaponId === 'bucky' || weaponId === 'judge') {
      gunReceiver.scale.set(1.08, 1.05, 1.02);
      gunStock.visible = true;
      gunStock.scale.set(1.0, 0.95, 1.0);
      gunMag.visible = weaponId === 'judge';
      gunMag.scale.set(2.1, 0.92, 1.75);
      gunBarrel.visible = true;
      gunBarrel.scale.set(1.25, 1.15, 1.25);
      gunOptic.visible = false;
      gunStripe.visible = true;
      gunStripe.scale.set(1.08, 1.0, 0.95);
      muzzleMesh.position.z = -0.72;
    } else {
      // Rifles: bulldog, guardian, phantom, vandal
      gunReceiver.scale.set(1.0, 1.0, weaponId === 'guardian' ? 1.12 : 1.0);
      gunStock.visible = true;
      gunStock.scale.set(1.0, 1.0, 1.0);
      gunMag.visible = true;
      gunMag.scale.set(1.0, weaponId === 'guardian' ? 0.82 : 1.05, 1.0);
      gunBarrel.visible = true;
      gunBarrel.scale.set(
        weaponId === 'phantom' ? 1.15 : 0.95,
        weaponId === 'phantom' || weaponId === 'guardian' ? 1.18 : 0.95,
        weaponId === 'phantom' ? 1.15 : 0.95,
      );
      gunOptic.visible = true;
      gunOptic.scale.set(0.85, 0.72, 0.85);
      gunStripe.visible = true;
      gunStripe.scale.set(1.0, 1.0, 1.0);
      muzzleMesh.position.z = weaponId === 'phantom' || weaponId === 'guardian' ? -0.76 : -0.68;
    }
  };

  return {
    group: root,
    agentId,
    isEnemy,
    updateState: ({
      x,
      y,
      z,
      yaw,
      pitch,
      speed,
      crouch,
      alive,
      revealed,
      weaponId,
      dtSec,
      timeSec,
      showcase = showcaseInit,
      shroudedStepProgress = 0,
      dismissActive = false,
      dismissInvisible = false,
      empressActive = false,
      customWeapon = null,
    }) => {
      const dt = Math.min(0.06, Math.max(0, dtSec));
      root.position.set(x, y, z);
      root.rotation.y = yaw;

      updateWeaponSilhouette(weaponId, customWeapon);

      // Smooth crouch pose (matches 1.80m -> 1.25m hitbox)
      const targetCrouch = crouch && alive && !showcase ? 1 : 0;
      crouchBlend += (targetCrouch - crouchBlend) * Math.min(1, dt * 14);
      const baseScaleY = 1 - crouchBlend * 0.29;

      // Omen [C] Shrouded Step body dissolution pulse & vertical void stretch
      if (alive && !showcase && shroudedStepProgress > 0.001) {
        const p = THREE.MathUtils.clamp(shroudedStepProgress, 0, 1);
        const pulse = Math.sin(timeSec * 36) * 0.04 * p;
        const shrinkXZ = Math.max(0.32, 1 - p * 0.56 + pulse);
        bodyPivot.scale.set(shrinkXZ, baseScaleY * (1 + p * 0.22), shrinkXZ);
      } else {
        bodyPivot.scale.set(1, baseScaleY, 1);
      }

      // Smooth tip-over death fall animation
      const targetDeath = alive ? 0 : 1;
      deathBlend += (targetDeath - deathBlend) * Math.min(1, dt * 8);
      bodyPivot.rotation.x = deathBlend * (Math.PI * 0.48);
      bodyPivot.position.y = deathBlend * 0.14;

      if (alive && showcase) {
        // Heroic VALORANT Agent Select turntable stance!
        const breathe = Math.sin(timeSec * 2.1);
        torso.position.y = 0.84 + breathe * 0.012;
        torso.rotation.y = -0.18 + Math.sin(timeSec * 0.8) * 0.04;
        head.rotation.y = 0.18 + Math.sin(timeSec * 1.1) * 0.06;
        head.rotation.x = -0.04 + Math.sin(timeSec * 1.6) * 0.025;

        // Confident planted heroic leg stance
        leftLeg.hip.rotation.set(-0.1, 0.14, -0.06);
        leftLeg.knee.rotation.set(0.14, 0, 0);
        rightLeg.hip.rotation.set(0.12, -0.1, 0.05);
        rightLeg.knee.rotation.set(0.08, 0, 0);

        // Left arm poised gracefully presenting glowing signature ability orb
        leftShoulder.rotation.set(0.18 + breathe * 0.03, 0, 0);
        leftUpperArm.rotation.set(0.45, -0.18, 0.28);
        leftForearm.rotation.set(0.92, -0.25, -0.15);
        showcaseOrbGroup.visible = true;
        orbCore.rotation.y += dt * 2.4;
        orbCore.rotation.x = Math.sin(timeSec * 2.6) * 0.3;
        orbRing.rotation.z += dt * 3.1;
        orbRing.rotation.x = 0.7 + Math.sin(timeSec * 1.8) * 0.25;

        // Right arm holding signature rifle at relaxed low-ready heroic angle
        rightShoulder.rotation.set(-0.22 + breathe * 0.02, 0, 0);
        rightUpperArm.rotation.set(0.28, -0.08, -0.22);
        rightForearm.rotation.set(0.72, -0.12, 0.14);
        weaponPivot.position.set(0.24, 0.27 + breathe * 0.008, -0.22);
        weaponPivot.rotation.set(-0.34, -0.18, -0.14);
      } else if (alive) {
        showcaseOrbGroup.visible = false;
        torso.rotation.y = 0;
        head.rotation.y = 0;
        weaponPivot.position.set(0.11, 0.385, -0.31);

        // Articulated leg stride & knee bend driven by movement speed
        const moveRatio = Math.min(1, speed / 5.4);
        if (moveRatio > 0.05) {
          stridePhase += dt * (4.8 + moveRatio * 7.8);
          const swing = Math.sin(stridePhase) * 0.62 * moveRatio;
          leftLeg.hip.rotation.set(swing, 0, 0);
          rightLeg.hip.rotation.set(-swing, 0, 0);
          leftLeg.knee.rotation.set(Math.max(0, -Math.cos(stridePhase)) * 0.55 * moveRatio, 0, 0);
          rightLeg.knee.rotation.set(Math.max(0, Math.cos(stridePhase)) * 0.55 * moveRatio, 0, 0);
          torso.position.y = 0.84 + Math.abs(Math.cos(stridePhase)) * 0.04 * moveRatio;
        } else {
          leftLeg.hip.rotation.x *= Math.max(0, 1 - dt * 10);
          rightLeg.hip.rotation.x *= Math.max(0, 1 - dt * 10);
          leftLeg.knee.rotation.x *= Math.max(0, 1 - dt * 10);
          rightLeg.knee.rotation.x *= Math.max(0, 1 - dt * 10);
          leftLeg.hip.rotation.y = 0;
          leftLeg.hip.rotation.z = 0;
          rightLeg.hip.rotation.y = 0;
          rightLeg.hip.rotation.z = 0;
          torso.position.y = 0.84 + Math.sin(timeSec * 2.4) * 0.01;
        }

        // Authentic upper-body pitch aiming with both arms & weapon tracking pitch
        const clampedPitch = THREE.MathUtils.clamp(pitch, -0.75, 0.75);
        head.rotation.x = clampedPitch * 0.65;
        rightShoulder.rotation.x = clampedPitch * 0.72;
        leftShoulder.rotation.x = clampedPitch * 0.65;
        rightUpperArm.rotation.set(0.55, -0.14, -0.18);
        rightForearm.rotation.set(0.95, -0.12, 0.14);
        leftUpperArm.rotation.set(0.75, 0.42, 0.22);
        leftForearm.rotation.set(0.88, 0.42, -0.26);
        weaponPivot.rotation.set(clampedPitch * 0.82, 0, 0);
      }

      if (allyChevron) {
        allyChevron.visible = alive && !showcase;
        allyChevron.rotation.y += dt * 2.6;
        allyChevron.position.y = 1.18 + Math.sin(timeSec * 3.6) * 0.04;
      }

      // Muzzle flash burst timer
      if (muzzleTimer > 0 && alive && !showcase) {
        muzzleTimer = Math.max(0, muzzleTimer - dt);
        muzzleMesh.visible = true;
        muzzleMesh.rotation.z = Math.random() * Math.PI * 2;
      } else {
        muzzleMesh.visible = false;
      }

      // Damage hit flash + Omen Shrouded Step dissolve + Reyna Dismiss intangible ghost + Empress aura!
      const isDissolving = alive && !showcase && shroudedStepProgress > 0.001;
      const isGhost = alive && !showcase && dismissActive;
      const isEmpress = alive && !showcase && empressActive;
      const ghostOpacity = isGhost ? (dismissInvisible && isEnemy ? 0.11 : 0.34) : 1;
      const dissolveOpacity = isDissolving
        ? Math.max(0.14, 1 - THREE.MathUtils.clamp(shroudedStepProgress, 0, 1) * 0.82)
        : 1;
      const targetOpacity = Math.min(ghostOpacity, dissolveOpacity);
      const needsTranslucency = targetOpacity < 0.99;

      if (hitFlashTimer > 0) {
        hitFlashTimer = Math.max(0, hitFlashTimer - dt);
      }
      const hitF = hitFlashTimer > 0 ? hitFlashTimer / 0.14 : 0;

      for (let i = 0; i < flashableMaterials.length; i++) {
        const mat = flashableMaterials[i];
        const base = baseEmissives[i];
        if (!mat || !base) continue;

        if (mat.transparent !== needsTranslucency) {
          mat.transparent = needsTranslucency;
          mat.depthWrite = !needsTranslucency;
          mat.needsUpdate = true;
        }
        mat.opacity = targetOpacity;

        if (hitF > 0) {
          mat.emissive.setRGB(
            THREE.MathUtils.lerp(base.color.r, 1.0, hitF),
            THREE.MathUtils.lerp(base.color.g, 0.72, hitF),
            THREE.MathUtils.lerp(base.color.b, 0.75, hitF),
          );
          mat.emissiveIntensity = base.intensity + hitF * 1.15;
        } else if (isGhost) {
          mat.emissive.setHex(0xc084fc);
          mat.emissiveIntensity = dismissInvisible && isEnemy ? 0.45 : 1.35 + Math.sin(timeSec * 14) * 0.25;
        } else if (isDissolving) {
          const p = THREE.MathUtils.clamp(shroudedStepProgress, 0, 1);
          mat.emissive.setHex(0x8b5cf6);
          mat.emissiveIntensity = base.intensity + p * 1.65;
        } else if (isEmpress) {
          mat.emissive.setHex(0xd946ef);
          mat.emissiveIntensity = Math.max(base.intensity, 0.32 + Math.sin(timeSec * 8) * 0.12);
        } else {
          mat.emissive.copy(base.color);
          mat.emissiveIntensity = base.intensity;
        }
      }

      // Sync weapon materials translucency & outline shader state cleanly
      if (gunMat.transparent !== needsTranslucency) {
        gunMat.transparent = needsTranslucency;
        gunMat.depthWrite = !needsTranslucency;
        gunMat.needsUpdate = true;
        gunTrimMat.transparent = needsTranslucency;
        gunTrimMat.depthWrite = !needsTranslucency;
        gunTrimMat.needsUpdate = true;
      }
      gunMat.opacity = targetOpacity;
      gunTrimMat.opacity = targetOpacity;

      glowMat.emissiveIntensity = isEmpress ? 2.6 : isGhost ? 2.2 : 1.65;
      const uOutColor = outlineMat.uniforms.uColor;
      const uOutOp = outlineMat.uniforms.uOpacity;
      if (uOutColor && uOutColor.value instanceof THREE.Color) {
        if (isGhost) {
          uOutColor.value.setHex(0xe879f9);
        } else if (isDissolving) {
          uOutColor.value.setHex(0x8b5cf6);
        } else if (isEmpress && !isEnemy) {
          uOutColor.value.setHex(0xc084fc);
        } else {
          uOutColor.value.setHex(baseOutlineHex);
        }
      }
      if (uOutOp) {
        uOutOp.value = baseOutlineOpacity * targetOpacity;
      }

      // Sova Recon Wallhack pulsing crimson silhouette visible through walls
      const showXray = alive && isEnemy && revealed && !showcase;
      xrayGroup.visible = showXray;
      if (showXray) {
        const pulse = 0.72 + Math.sin(timeSec * 10) * 0.28;
        xrayFillMat.opacity = 0.34 * pulse;
        xrayRimMat.opacity = 0.76 * pulse;
      }
    },
    triggerMuzzleFlash: () => {
      muzzleTimer = 0.065;
    },
    triggerHitFlash: () => {
      hitFlashTimer = 0.14;
    },
    dispose: () => {
      for (const g of disposableGeoms) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}
