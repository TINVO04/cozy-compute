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
  const skinMat = makeMat(colors.skin, 0.68, 0.03, false);
  const hairMat = makeMat(colors.hair, 0.52, 0.08, false);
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
    skinMat,
    hairMat,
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

  // Sculpted neck
  addMesh(head, trackGeom(new THREE.CylinderGeometry(0.054, 0.066, 0.11, 10)), skinMat, [0, 0.04, 0]);

  // Sculpted cranium + tapered jawline/chin (ZERO Minecraft cubes!)
  const craniumGeo = trackGeom(new THREE.SphereGeometry(0.132, 16, 14));
  const jawGeo = trackGeom(new THREE.CylinderGeometry(0.092, 0.052, 0.105, 12));
  addOutlinedPart(head, craniumGeo, skinMat, [0, 0.215, 0.005], [0, 0, 0], [0.89, 1.06, 0.94], 1.055);
  addOutlinedPart(head, jawGeo, skinMat, [0, 0.135, -0.018], [0.1, 0, 0], [0.9, 1.0, 0.85], 1.05);

  // Subtle stylized facial features on human operatives (eyes, brows, nose bridge)
  if (agentId !== 'omen') {
    const browGeo = trackGeom(new THREE.BoxGeometry(0.036, 0.01, 0.014));
    const eyeGeo = trackGeom(new THREE.SphereGeometry(0.013, 8, 6));
    addMesh(head, browGeo, hairMat, [-0.04, 0.228, -0.114], [0, 0.18, -0.1], [1, 1, 1], false);
    addMesh(head, browGeo, hairMat, [0.04, 0.228, -0.114], [0, -0.18, 0.1], [1, 1, 1], false);
    addMesh(
      head,
      eyeGeo,
      agentId === 'reyna' ? glowMat : darkEyeMat,
      [-0.04, 0.205, -0.112],
      [0, 0, 0],
      [1.15, 0.72, 0.6],
      false,
    );
    addMesh(
      head,
      eyeGeo,
      agentId === 'sova' || agentId === 'reyna' ? glowMat : darkEyeMat,
      [0.04, 0.205, -0.112],
      [0, 0, 0],
      [1.15, 0.72, 0.6],
      false,
    );
    // Subtle stylized nose bridge
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.014, 0.042, 5)),
      skinMat,
      [0, 0.178, -0.122],
      [-0.3, 0, 0],
      [0.8, 1, 0.8],
      false,
    );
  }

  // ---- SIGNATURE AGENT SILHOUETTES ----
  const floatingOrbs: THREE.Object3D[] = [];

  if (agentId === 'jett') {
    // Smooth sculpted snow-white aerodynamic hair dome + side bangs + high swept ponytail!
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.14, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.64)),
      hairMat,
      [0, 0.225, 0.015],
      [-0.12, 0, 0],
      [0.94, 1.06, 0.99],
    );
    // Swept aerodynamic side locks framing cheekbones
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.036, 0.15, 6)),
      hairMat,
      [-0.098, 0.195, -0.055],
      [0.24, 0.2, 0.22],
    );
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.036, 0.15, 6)),
      hairMat,
      [0.098, 0.195, -0.055],
      [0.24, -0.2, -0.22],
    );
    // High swept ponytail bun + layered flowing tapered strands
    addMesh(head, trackGeom(new THREE.SphereGeometry(0.054, 10, 8)), hairMat, [0, 0.305, 0.135]);
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.044, 0.01, 6, 12)),
      accentMat,
      [0, 0.3, 0.125],
      [0.9, 0, 0],
    );
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.058, 0.28, 8)),
      hairMat,
      [0, 0.225, 0.255],
      [2.32, 0, 0],
    );
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.038, 0.24, 7)),
      hairMat,
      [0.032, 0.25, 0.24],
      [2.18, 0.18, -0.12],
    );
    // Sleek layered navy wind scarf collar + fluttering trailing tail behind shoulder
    addMesh(
      torso,
      trackGeom(new THREE.TorusGeometry(0.145, 0.038, 8, 18)),
      vestMat,
      [0, 0.585, 0.005],
      [Math.PI / 2 + 0.12, 0, 0],
      [1.08, 0.94, 1.0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.TorusGeometry(0.152, 0.012, 6, 18)),
      accentMat,
      [0, 0.605, 0.005],
      [Math.PI / 2 + 0.12, 0, 0],
      [1.08, 0.94, 1.0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.082, 0.44, 6)),
      accentMat,
      [0.085, 0.39, 0.185],
      [2.82, 0.14, -0.18],
      [1.0, 1.0, 0.35],
    );
  } else if (agentId === 'phoenix') {
    // Sculpted dark hair base cap + dynamic swept flame-tipped hair locks (sleek layered crown!)
    addMesh(
      head,
      trackGeom(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      hairMat,
      [0, 0.222, 0.008],
      [-0.1, 0, 0],
      [0.92, 1.04, 0.96],
    );
    const lockCoords: [number, number, number, number][] = [
      [-0.068, 0.32, -0.05, 0.22],
      [-0.024, 0.34, -0.065, 0.08],
      [0.026, 0.34, -0.062, -0.08],
      [0.07, 0.32, -0.048, -0.22],
      [-0.055, 0.335, 0.025, 0.2],
      [0.0, 0.355, 0.02, 0.0],
      [0.055, 0.335, 0.025, -0.2],
      [0.0, 0.32, 0.08, 0.0],
    ];
    for (const [lx, ly, lz, rz] of lockCoords) {
      addMesh(
        head,
        trackGeom(new THREE.CapsuleGeometry(0.024, 0.072, 5, 7)),
        hairMat,
        [lx, ly, lz],
        [-0.36, 0, rz],
      );
      addMesh(
        head,
        trackGeom(new THREE.ConeGeometry(0.022, 0.055, 6)),
        glowMat,
        [lx * 1.06, ly + 0.058, lz + 0.022],
        [-0.36, 0, rz],
        [1, 1, 1],
        false,
      );
    }
    // Iconic Phoenix high streetwear bomber collar with warm amber-gold furred rim
    addMesh(
      torso,
      trackGeom(new THREE.CylinderGeometry(0.165, 0.148, 0.13, 14, 1, true, Math.PI * 0.22, Math.PI * 1.56)),
      jacketMat,
      [0, 0.61, 0.02],
      [0.08, Math.PI, 0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.TorusGeometry(0.165, 0.024, 8, 18, Math.PI * 1.48)),
      trimMat,
      [0, 0.67, 0.024],
      [Math.PI / 2 + 0.08, 0, -Math.PI * 0.24],
    );
    // Glowing fiery jacket front zip accents & chest stripes
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.024, 0.44, 0.024)), glowMat, [-0.075, 0.35, -0.145]);
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.024, 0.44, 0.024)), glowMat, [0.075, 0.35, -0.145]);
    // Crisp white streetwear inner shirt peek
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.11, 0.36, 0.018)), trimMat, [0, 0.36, -0.138]);
  } else if (agentId === 'omen') {
    // Dramatic sculpted pointed dark-indigo assassin cowl/hood framing pitch-black shadow face
    const cowlBackGeo = trackGeom(new THREE.SphereGeometry(0.175, 14, 12));
    addOutlinedPart(head, cowlBackGeo, jacketMat, [0, 0.22, 0.03], [-0.12, 0, 0], [0.98, 1.12, 1.04]);
    addOutlinedPart(
      head,
      trackGeom(new THREE.ConeGeometry(0.175, 0.3, 10)),
      jacketMat,
      [0, 0.365, 0.06],
      [-0.42, 0, 0],
    );
    // Sculpted overhanging cowl brow rim framing shadowed cavity
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.148, 0.032, 8, 16)),
      jacketMat,
      [0, 0.215, -0.065],
      [0.14, 0, 0],
      [0.95, 1.15, 0.9],
    );
    // 3 Razor-sharp glowing electric-blue vertical eye slits clearly protruding in front of dark void face!
    addMesh(
      head,
      trackGeom(new THREE.CapsuleGeometry(0.011, 0.08, 4, 6)),
      glowMat,
      [-0.052, 0.21, -0.148],
      [0, 0, 0.12],
      [1, 1, 1],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.CapsuleGeometry(0.012, 0.105, 4, 6)),
      glowMat,
      [0, 0.21, -0.154],
      [0, 0, 0],
      [1, 1, 1],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.CapsuleGeometry(0.011, 0.08, 4, 6)),
      glowMat,
      [0.052, 0.21, -0.148],
      [0, 0, -0.12],
      [1, 1, 1],
      false,
    );
    // Sleek tapered draped shoulder cloak mantle + 3 overlapping tattered shadow cape strips
    addOutlinedPart(
      torso,
      trackGeom(new THREE.CylinderGeometry(0.18, 0.25, 0.18, 12)),
      jacketMat,
      [0, 0.525, 0.015],
      [0.05, 0, 0],
      [1.04, 1.0, 0.72],
    );
    const capeOffsets: [number, number, number][] = [
      [-0.12, 0.14, 0.08],
      [0.0, 0.09, 0.0],
      [0.12, 0.14, -0.08],
    ];
    for (const [cx, cy, rz] of capeOffsets) {
      addMesh(
        torso,
        trackGeom(new THREE.ConeGeometry(0.11, 0.72, 5)),
        jacketMat,
        [cx, cy, 0.155],
        [Math.PI + 0.14, 0, rz],
        [1.0, 1.0, 0.26],
      );
    }
    // Silver-violet armored chest rib clasp
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.18, 0.036, 0.04)), trimMat, [0, 0.48, -0.145]);
  } else if (agentId === 'sova') {
    // Sculpted golden-blond layered side-parted hair
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.142, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      hairMat,
      [0, 0.228, 0.012],
      [-0.08, 0, 0],
      [0.94, 1.05, 0.98],
    );
    // Flowing side-swept blond front lock & shoulder-length back hair
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.055, 0.21, 7)),
      hairMat,
      [-0.095, 0.175, -0.01],
      [0.1, 0.15, 0.18],
    );
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.08, 0.22, 7)),
      hairMat,
      [0, 0.175, 0.12],
      [2.95, 0, 0],
      [1.1, 1.0, 0.55],
    );
    // Glowing electric-blue bionic right eye visor housing
    addMesh(
      head,
      trackGeom(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 10)),
      beltMetalMat,
      [0.044, 0.205, -0.115],
      [Math.PI / 2, 0, 0],
    );
    addMesh(
      head,
      trackGeom(new THREE.SphereGeometry(0.017, 8, 8)),
      glowMat,
      [0.044, 0.205, -0.125],
      [0, 0, 0],
      [1, 1, 0.6],
      false,
    );
    // White furred asymmetrical hunter cape over left shoulder + flowing Baltic-blue cloak
    addOutlinedPart(
      torso,
      trackGeom(new THREE.SphereGeometry(0.14, 12, 10)),
      trimMat,
      [-0.17, 0.54, 0.04],
      [0.15, 0.2, 0.25],
      [1.25, 0.62, 1.1],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.18, 0.72, 6)),
      jacketMat,
      [-0.12, 0.19, 0.16],
      [Math.PI + 0.12, 0.14, 0.08],
      [1.0, 1.0, 0.28],
    );
    // Tactical quiver strapped diagonally across back holding 3 glowing cyan-tipped arrows!
    const quiver = new THREE.Group();
    quiver.position.set(0.11, 0.39, 0.165);
    quiver.rotation.set(0.12, 0, -0.32);
    addMesh(quiver, trackGeom(new THREE.CylinderGeometry(0.052, 0.04, 0.44, 10)), bootMat, [0, 0, 0]);
    for (let i = -1; i <= 1; i++) {
      addMesh(quiver, trackGeom(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6)), trimMat, [
        i * 0.02,
        0.25,
        (i === 0 ? 1 : -1) * 0.014,
      ]);
      addMesh(
        quiver,
        trackGeom(new THREE.ConeGeometry(0.018, 0.06, 5)),
        glowMat,
        [i * 0.02, 0.36, (i === 0 ? 1 : -1) * 0.014],
        [0, 0, 0],
        [1, 1, 1],
        false,
      );
    }
    torso.add(quiver);
  } else if (agentId === 'sage') {
    // Sleek jet-black sculpted hair + high top bun pierced by glowing emerald jade hairpin!
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.14, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      hairMat,
      [0, 0.225, 0.01],
      [-0.08, 0, 0],
      [0.93, 1.05, 0.97],
    );
    // Cheek-framing sleek strands
    addMesh(
      head,
      trackGeom(new THREE.CapsuleGeometry(0.02, 0.13, 5, 7)),
      hairMat,
      [-0.095, 0.16, -0.05],
      [0.12, 0, 0.1],
    );
    addMesh(
      head,
      trackGeom(new THREE.CapsuleGeometry(0.02, 0.13, 5, 7)),
      hairMat,
      [0.095, 0.16, -0.05],
      [0.12, 0, -0.1],
    );
    // High sculpted hair bun + luminous jade hairpin
    addMesh(head, trackGeom(new THREE.SphereGeometry(0.072, 12, 10)), hairMat, [0, 0.34, 0.095]);
    addMesh(
      head,
      trackGeom(new THREE.CylinderGeometry(0.01, 0.01, 0.27, 8)),
      glowMat,
      [0, 0.34, 0.095],
      [0, 0, Math.PI / 2.25],
      [1, 1, 1],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.OctahedronGeometry(0.026, 0)),
      glowMat,
      [0.13, 0.365, 0.095],
      [0, 0, 0],
      [1, 1, 1],
      false,
    );
    // Crisp ivory-white & emerald split martial sentinel coat tails
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.2, 0.56, 6)),
      jacketMat,
      [0, -0.12, 0.125],
      [Math.PI + 0.12, 0, 0],
      [1.1, 1.0, 0.26],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.11, 0.48, 5)),
      vestMat,
      [-0.145, -0.09, -0.115],
      [Math.PI - 0.12, 0, 0.08],
      [0.95, 1.0, 0.24],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.11, 0.48, 5)),
      vestMat,
      [0.145, -0.09, -0.115],
      [Math.PI - 0.12, 0, -0.08],
      [0.95, 1.0, 0.24],
    );
    // 3 Radiant emerald Radianite crystal orbs orbiting her waist!
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = addMesh(
        torso,
        trackGeom(new THREE.OctahedronGeometry(0.056, 1)),
        glowMat,
        [Math.cos(a) * 0.34, 0.12, Math.sin(a) * 0.24],
        [0, 0, 0],
        [1, 1, 1],
        false,
      );
      floatingOrbs.push(orb);
    }
  } else if (agentId === 'reyna') {
    // Sleek raven-violet hair crown + dramatic flowing long locks with glowing violet tips!
    // Sleek sculpted dark-plum crown swept back so Reyna's fierce visage & glowing violet eyes stay clearly visible!
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.142, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      hairMat,
      [0, 0.236, 0.016],
      [-0.22, 0, 0],
      [0.95, 1.05, 1.02],
    );
    // Signature purple Empress highlight fringe swept across left temple
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.036, 0.16, 6)),
      accentMat,
      [-0.072, 0.258, -0.095],
      [0.42, 0.35, 0.52],
      [1, 1, 0.55],
      false,
    );
    // Fierce radiant violet Empress eyes
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.026, 0.012, 0.008)),
      glowMat,
      [-0.042, 0.206, -0.124],
      [0, 0.12, -0.14],
      [1, 1, 1],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.026, 0.012, 0.008)),
      glowMat,
      [0.042, 0.206, -0.124],
      [0, -0.12, 0.14],
      [1, 1, 1],
      false,
    );
    // Sweeping side hair waves framing fierce visage
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.042, 0.24, 7)),
      hairMat,
      [-0.112, 0.16, -0.012],
      [0.14, 0.22, 0.24],
    );
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.042, 0.24, 7)),
      hairMat,
      [0.112, 0.16, -0.012],
      [0.14, -0.22, -0.24],
    );
    // Long dramatic violet-tipped hair waterfall cascading down upper back
    const backLocks: [number, number, number, number][] = [
      [-0.075, 0.08, 0.12, 0.12],
      [0.0, 0.04, 0.135, 0.0],
      [0.075, 0.08, 0.12, -0.12],
    ];
    for (const [lx, ly, lz, rz] of backLocks) {
      addMesh(
        head,
        trackGeom(new THREE.ConeGeometry(0.068, 0.36, 7)),
        hairMat,
        [lx, ly, lz],
        [2.95, 0, rz],
        [1.0, 1.0, 0.45],
      );
      addMesh(
        head,
        trackGeom(new THREE.ConeGeometry(0.042, 0.16, 6)),
        accentMat,
        [lx * 1.08, ly - 0.16, lz + 0.02],
        [2.95, 0, rz],
        [1.0, 1.0, 0.45],
        false,
      );
    }
    // Glowing hoop earrings
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.022, 0.0045, 6, 12)),
      glowMat,
      [-0.115, 0.155, -0.005],
      [0, Math.PI / 2, 0],
      [1, 1, 1],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.022, 0.0045, 6, 12)),
      glowMat,
      [0.115, 0.155, -0.005],
      [0, Math.PI / 2, 0],
      [1, 1, 1],
      false,
    );
    // Sculpted asymmetrical plum high collar & glowing purple Soul Heart core on chest
    addMesh(
      torso,
      trackGeom(new THREE.CylinderGeometry(0.158, 0.136, 0.14, 14, 1, true, Math.PI * 0.18, Math.PI * 1.64)),
      jacketMat,
      [0, 0.605, 0.015],
      [0.06, Math.PI, 0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.OctahedronGeometry(0.058, 0)),
      glowMat,
      [0, 0.43, -0.142],
      [0, 0, Math.PI / 4],
      [0.9, 1.25, 0.45],
      false,
    );
    // Flowing royal violet waist sash tails
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.14, 0.56, 5)),
      jacketMat,
      [-0.12, -0.11, 0.12],
      [Math.PI + 0.16, 0.18, 0.14],
      [1.0, 1.0, 0.24],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.12, 0.52, 5)),
      accentMat,
      [0.12, -0.11, 0.12],
      [Math.PI + 0.16, -0.18, -0.14],
      [1.0, 1.0, 0.22],
    );
    if (showcaseInit) {
      // 2 hovering radiant violet Soul Orbs circling Reyna in Agent Select
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI;
        const orb = addMesh(
          torso,
          trackGeom(new THREE.SphereGeometry(0.054, 10, 8)),
          glowMat,
          [Math.cos(a) * 0.36, 0.24, Math.sin(a) * 0.26],
          [0, 0, 0],
          [1, 1, 1],
          false,
        );
        floatingOrbs.push(orb);
      }
    }
  } else if (agentId === 'brimstone') {
    // Rugged short-cropped salt-and-pepper hair + tilted signature Brimstone military beret!
    addMesh(
      head,
      trackGeom(new THREE.SphereGeometry(0.136, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      hairMat,
      [0, 0.224, 0.01],
      [-0.06, 0, 0],
      [0.92, 1.02, 0.96],
    );
    // Signature tilted burnt-orange military beret + brass command emblem!
    const beretMat = makeMat(0xb84a18, 0.65, 0.12, true);
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.158, 14, 10)),
      beretMat,
      [0.022, 0.312, 0.012],
      [-0.12, 0.08, -0.24],
      [1.08, 0.56, 1.06],
    );
    addMesh(
      head,
      trackGeom(new THREE.TorusGeometry(0.132, 0.016, 6, 16)),
      bootMat,
      [0.008, 0.275, 0.008],
      [Math.PI / 2 - 0.12, 0, -0.22],
    );
    addMesh(head, trackGeom(new THREE.OctahedronGeometry(0.022, 0)), trimMat, [-0.045, 0.305, -0.132]);
    // Sculpted rugged veteran beard & full mustache
    addMesh(
      head,
      trackGeom(new THREE.CylinderGeometry(0.095, 0.066, 0.115, 10)),
      hairMat,
      [0, 0.122, -0.028],
      [0.12, 0, 0],
      [0.96, 1.0, 0.92],
    );
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.092, 0.028, 0.044)), hairMat, [0, 0.155, -0.106]);
    // Heavy ballistic armor chest plate + 3 orange Sky Smoke tactical chest canisters!
    addOutlinedPart(torso, trackGeom(new THREE.BoxGeometry(0.38, 0.34, 0.24)), vestMat, [0, 0.38, -0.015]);
    for (let i = -1; i <= 1; i++) {
      addMesh(torso, trackGeom(new THREE.CylinderGeometry(0.024, 0.024, 0.135, 8)), accentMat, [
        i * 0.072,
        0.31,
        -0.148,
      ]);
      addMesh(torso, trackGeom(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 8)), bootMat, [
        i * 0.072,
        0.37,
        -0.148,
      ]);
    }
    // Heavy reinforced shoulder armor blocks
    addOutlinedPart(
      torso,
      trackGeom(new THREE.BoxGeometry(0.12, 0.11, 0.19)),
      vestMat,
      [-0.27, 0.525, 0],
      [0, 0, 0.24],
    );
    addOutlinedPart(
      torso,
      trackGeom(new THREE.BoxGeometry(0.12, 0.11, 0.19)),
      vestMat,
      [0.27, 0.525, 0],
      [0, 0, -0.24],
    );
    // Radio antenna pack on back
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.24, 0.32, 0.12)), vestMat, [0, 0.39, 0.155]);
    addMesh(torso, trackGeom(new THREE.CylinderGeometry(0.008, 0.01, 0.42, 6)), bootMat, [0.09, 0.68, 0.18]);
  } else if (agentId === 'chamber') {
    // Sharp aristocratic swept-back brunette hair with sculpted side-parted pompadour wave
    addOutlinedPart(
      head,
      trackGeom(new THREE.SphereGeometry(0.14, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6)),
      hairMat,
      [0, 0.23, 0.012],
      [-0.1, 0, 0],
      [0.94, 1.06, 0.98],
    );
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.135, 0.052, 0.165)),
      hairMat,
      [-0.018, 0.335, -0.018],
      [-0.16, 0.06, 0.14],
    );
    // Signature golden rectangular wireframe eyeglasses perched on nose bridge!
    const lensMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xfacc15,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.42,
        roughness: 0.1,
        metalness: 0.85,
      }),
    );
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.048, 0.026, 0.008)), accentMat, [-0.042, 0.205, -0.126]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.048, 0.026, 0.008)), accentMat, [0.042, 0.205, -0.126]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.04, 0.018, 0.01)), lensMat, [-0.042, 0.205, -0.127]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.04, 0.018, 0.01)), lensMat, [0.042, 0.205, -0.127]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.03, 0.006, 0.008)), accentMat, [0, 0.21, -0.128]);
    // Metallic gold geometric facial circuit markings on cheek & neck
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.008, 0.055, 0.01)),
      glowMat,
      [0.088, 0.165, -0.082],
      [0, -0.5, 0.25],
      [1, 1, 1],
      false,
    );
    // Tailored ivory dress shirt front, popped navy blazer collar & golden silk necktie!
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.13, 0.34, 0.026)), vestMat, [0, 0.42, -0.135]);
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.032, 0.26, 4)),
      accentMat,
      [0, 0.39, -0.149],
      [Math.PI, 0, 0],
    );
    // Tailored gold blazer lapel trim + aristocratic coat tails
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.028, 0.34, 0.028)),
      trimMat,
      [-0.072, 0.43, -0.14],
      [0, 0, -0.18],
    );
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.028, 0.34, 0.028)),
      trimMat,
      [0.072, 0.43, -0.14],
      [0, 0, 0.18],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.18, 0.52, 5)),
      jacketMat,
      [0, -0.11, 0.125],
      [Math.PI + 0.12, 0, 0],
      [1.08, 1.0, 0.24],
    );
  }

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

      // Orbiting Sage waist Radianite orbs
      for (let i = 0; i < floatingOrbs.length; i++) {
        const orb = floatingOrbs[i];
        if (orb) {
          const angle = timeSec * 1.15 + (i / floatingOrbs.length) * Math.PI * 2;
          orb.position.set(
            Math.cos(angle) * 0.34,
            0.12 + Math.sin(timeSec * 3.2 + i * 2.1) * 0.055,
            Math.sin(angle) * 0.24,
          );
          orb.rotation.y += dt * 2.4;
          orb.rotation.x += dt * 1.3;
        }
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
