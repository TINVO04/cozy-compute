import * as THREE from 'three';
import { VAL_AGENTS, type ValAgentId, type ValParticipantState, type ValWeaponId } from '@cozy/game-data';

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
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
  }) => void;
  triggerMuzzleFlash: () => void;
  triggerHitFlash: () => void;
  dispose: () => void;
}

function getParticipantWeaponId(p: ValParticipantState): ValWeaponId {
  if (p.activeSlot === 'melee') return 'knife';
  if (p.activeSlot === 'primary' && p.primary) return p.primary;
  return p.secondary;
}

export { getParticipantWeaponId };

export function createAgentRig(agentId: ValAgentId, isEnemy: boolean): ValAgentRigHandle {
  const spec = VAL_AGENTS[agentId];
  const pal = spec.palette;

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

  // Authentic VALORANT Enemy Red Rim Highlight vs Teammate Subtle Teal Rim
  const rimColor = isEnemy ? new THREE.Color(0xff263d) : new THREE.Color(0x22d3ee);
  const rimIntensity = isEnemy ? 0.28 : 0.14;

  const makeBodyMat = (color: string | number, roughness = 0.62, metalness = 0.15) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: rimColor,
        emissiveIntensity: rimIntensity,
        roughness,
        metalness,
      }),
    );

  const primaryMat = makeBodyMat(pal.hood, 0.56, 0.22);
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: pal.accent,
      emissive: new THREE.Color(pal.accent).lerp(rimColor, isEnemy ? 0.35 : 0.1),
      emissiveIntensity: isEnemy ? 0.52 : 0.36,
      roughness: 0.38,
      metalness: 0.32,
    }),
  );
  const secondaryMat = makeBodyMat(pal.secondary, 0.52, 0.18);
  const darkPantsMat = makeBodyMat(0x1b2333, 0.72, 0.12);
  const bootMat = makeBodyMat(0x111722, 0.65, 0.25);
  const skinMat = makeBodyMat(pal.skin, 0.68, 0.04);
  const hairMat = makeBodyMat(pal.hair, 0.55, 0.08);
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: pal.visor,
      emissive: pal.visor,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    }),
  );
  const teamRimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: isEnemy ? 0xff3b4e : 0x38bdf8,
      transparent: true,
      opacity: isEnemy ? 0.88 : 0.75,
    }),
  );

  const flashableMaterials: THREE.MeshStandardMaterial[] = [
    primaryMat,
    accentMat,
    secondaryMat,
    darkPantsMat,
    skinMat,
    hairMat,
  ];
  const baseEmissives = flashableMaterials.map((m) => ({
    color: m.emissive.clone(),
    intensity: m.emissiveIntensity,
  }));

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // ---- LEGS (y = 0 .. 0.74) ----
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.125, 0.74, 0);
  addMesh(leftLeg, trackGeom(new THREE.BoxGeometry(0.16, 0.38, 0.18)), darkPantsMat, [0, -0.2, 0]);
  addMesh(leftLeg, trackGeom(new THREE.BoxGeometry(0.145, 0.32, 0.165)), darkPantsMat, [0, -0.5, 0.01]);
  addMesh(leftLeg, trackGeom(new THREE.BoxGeometry(0.16, 0.14, 0.24)), bootMat, [0, -0.67, -0.025]);
  addMesh(leftLeg, trackGeom(new THREE.BoxGeometry(0.17, 0.09, 0.06)), accentMat, [0, -0.37, -0.085]);
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.125, 0.74, 0);
  addMesh(rightLeg, trackGeom(new THREE.BoxGeometry(0.16, 0.38, 0.18)), darkPantsMat, [0, -0.2, 0]);
  addMesh(rightLeg, trackGeom(new THREE.BoxGeometry(0.145, 0.32, 0.165)), darkPantsMat, [0, -0.5, 0.01]);
  addMesh(rightLeg, trackGeom(new THREE.BoxGeometry(0.16, 0.14, 0.24)), bootMat, [0, -0.67, -0.025]);
  addMesh(rightLeg, trackGeom(new THREE.BoxGeometry(0.17, 0.09, 0.06)), accentMat, [0, -0.37, -0.085]);
  bodyPivot.add(rightLeg);

  // ---- TORSO (y = 0.74 .. 1.44) ----
  const torso = new THREE.Group();
  torso.position.set(0, 0.74, 0);
  bodyPivot.add(torso);

  // Pelvis + Tactical Utility Belt
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.38, 0.16, 0.24)), darkPantsMat, [0, 0.08, 0]);
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.42, 0.08, 0.27)), bootMat, [0, 0.15, 0]);
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.11, 0.09, 0.06)), accentMat, [0, 0.15, -0.14]);

  // Armored chest & jacket
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.46, 0.48, 0.27)), primaryMat, [0, 0.43, 0]);
  // Chest tactical vest / front panel
  addMesh(torso, trackGeom(new THREE.BoxGeometry(0.36, 0.34, 0.29)), secondaryMat, [0, 0.45, -0.01]);
  // Shoulder pauldrons with crisp VALORANT team highlight rim strips
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.16, 0.13, 0.24)),
    primaryMat,
    [-0.28, 0.62, 0],
    [0, 0, 0.18],
  );
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.16, 0.13, 0.24)),
    primaryMat,
    [0.28, 0.62, 0],
    [0, 0, -0.18],
  );
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.17, 0.035, 0.25)),
    teamRimMat,
    [-0.28, 0.685, 0],
    [0, 0, 0.18],
    false,
  );
  addMesh(
    torso,
    trackGeom(new THREE.BoxGeometry(0.17, 0.035, 0.25)),
    teamRimMat,
    [0.28, 0.685, 0],
    [0, 0, -0.18],
    false,
  );

  // ---- HEAD (y = 1.44 .. 1.84, exact match to headshot hitbox!) ----
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0);
  torso.add(head);

  // Neck + Head cube/beveled form
  addMesh(head, trackGeom(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 8)), skinMat, [0, 0.03, 0]);
  addMesh(
    head,
    trackGeom(new THREE.BoxGeometry(0.24, 0.27, 0.25)),
    agentId === 'omen' ? bootMat : skinMat,
    [0, 0.19, 0],
  );

  // ---- SIGNATURE AGENT SILHOUETTES ----
  const floatingOrbs: THREE.Object3D[] = [];

  if (agentId === 'jett') {
    // Sleek white windswept hair + high angled ponytail + cyan scarf
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.26, 0.13, 0.27)), hairMat, [0, 0.29, 0.02]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.12, 0.1, 0.26)), hairMat, [0, 0.31, 0.18], [-0.35, 0, 0]);
    addMesh(head, trackGeom(new THREE.ConeGeometry(0.065, 0.26, 6)), hairMat, [0, 0.22, 0.29], [2.25, 0, 0]);
    // Cyan flowing wind scarf
    addMesh(
      torso,
      trackGeom(new THREE.TorusGeometry(0.16, 0.045, 8, 16)),
      accentMat,
      [0, 0.69, 0],
      [Math.PI / 2, 0, 0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.12, 0.36, 0.04)),
      accentMat,
      [0.1, 0.48, 0.19],
      [0.28, 0.12, -0.1],
    );
  } else if (agentId === 'phoenix') {
    // Flame-tipped dreadlock crown + tall glowing orange collar
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dx = Math.cos(a) * 0.095;
      const dz = Math.sin(a) * 0.095;
      addMesh(
        head,
        trackGeom(new THREE.BoxGeometry(0.065, 0.14, 0.065)),
        hairMat,
        [dx, 0.33, dz],
        [dz * 1.4, 0, -dx * 1.4],
      );
      addMesh(head, trackGeom(new THREE.ConeGeometry(0.038, 0.075, 5)), visorMat, [
        dx * 1.15,
        0.41,
        dz * 1.15,
      ]);
    }
    // Tall iconic Phoenix glowing collar
    addMesh(
      torso,
      trackGeom(new THREE.CylinderGeometry(0.19, 0.16, 0.15, 10, 1, true)),
      accentMat,
      [0, 0.72, 0.02],
    );
    // Glowing fiery jacket stripes
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.05, 0.46, 0.29)), visorMat, [-0.14, 0.43, 0]);
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.05, 0.46, 0.29)), visorMat, [0.14, 0.43, 0]);
  } else if (agentId === 'omen') {
    // Dark-indigo pointed hood + shadowed face with 3 glowing electric-blue vertical eye slits!
    addMesh(
      head,
      trackGeom(new THREE.ConeGeometry(0.24, 0.34, 6)),
      primaryMat,
      [0, 0.33, 0.03],
      [-0.15, 0, 0],
    );
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.28, 0.29, 0.22)), primaryMat, [0, 0.19, 0.04]);
    // 3 Iconic electric-blue vertical glowing slits
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.024, 0.11, 0.02)),
      visorMat,
      [-0.06, 0.2, -0.135],
      [0, 0, 0.08],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.024, 0.13, 0.02)),
      visorMat,
      [0, 0.2, -0.138],
      [0, 0, 0],
      false,
    );
    addMesh(
      head,
      trackGeom(new THREE.BoxGeometry(0.024, 0.11, 0.02)),
      visorMat,
      [0.06, 0.2, -0.135],
      [0, 0, -0.08],
      false,
    );
    // Tattered shadow mantle & long coat cape
    addMesh(torso, trackGeom(new THREE.BoxGeometry(0.56, 0.16, 0.32)), primaryMat, [0, 0.62, 0.02]);
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.42, 0.62, 0.06)),
      primaryMat,
      [0, 0.22, 0.17],
      [0.12, 0, 0],
    );
  } else if (agentId === 'sova') {
    // Golden-blond swept hair + glowing cyan bionic right eye + asymmetrical blue hunter cape + quiver
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.26, 0.12, 0.27)), hairMat, [0, 0.3, 0.01]);
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.11, 0.22, 0.08)), hairMat, [-0.12, 0.22, 0.04]);
    addMesh(
      head,
      trackGeom(new THREE.SphereGeometry(0.028, 8, 8)),
      visorMat,
      [0.065, 0.21, -0.125],
      [0, 0, 0],
      false,
    );
    // Asymmetrical hunter cape over left shoulder + quiver on back
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.32, 0.66, 0.08)),
      accentMat,
      [-0.13, 0.34, 0.17],
      [0.1, 0.08, 0.06],
    );
    addMesh(
      torso,
      trackGeom(new THREE.CylinderGeometry(0.055, 0.045, 0.48, 8)),
      bootMat,
      [0.12, 0.45, 0.19],
      [0.12, 0, -0.25],
    );
    addMesh(
      torso,
      trackGeom(new THREE.ConeGeometry(0.04, 0.1, 6)),
      visorMat,
      [0.16, 0.72, 0.19],
      [0, 0, -0.25],
    );
  } else if (agentId === 'sage') {
    // Dark hair bun with jade hairpin + pristine white/emerald sentinel robe tails + floating hip jade orbs
    addMesh(head, trackGeom(new THREE.BoxGeometry(0.26, 0.13, 0.26)), hairMat, [0, 0.29, 0.01]);
    addMesh(head, trackGeom(new THREE.SphereGeometry(0.085, 10, 8)), hairMat, [0, 0.36, 0.11]);
    addMesh(
      head,
      trackGeom(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6)),
      visorMat,
      [0, 0.36, 0.11],
      [0, 0, Math.PI / 2.2],
    );
    // White & emerald sentinel robe skirt panels
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.46, 0.46, 0.05)),
      secondaryMat,
      [0, -0.04, 0.14],
      [0.14, 0, 0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.18, 0.42, 0.05)),
      accentMat,
      [-0.15, -0.02, -0.14],
      [-0.1, 0, 0],
    );
    addMesh(
      torso,
      trackGeom(new THREE.BoxGeometry(0.18, 0.42, 0.05)),
      accentMat,
      [0.15, -0.02, -0.14],
      [-0.1, 0, 0],
    );
    // Two floating radiant emerald hip orbs
    const orbL = addMesh(
      torso,
      trackGeom(new THREE.OctahedronGeometry(0.072, 0)),
      visorMat,
      [-0.34, 0.12, -0.05],
      [0, 0, 0],
      false,
    );
    const orbR = addMesh(
      torso,
      trackGeom(new THREE.OctahedronGeometry(0.072, 0)),
      visorMat,
      [0.34, 0.12, -0.05],
      [0, 0, 0],
      false,
    );
    floatingOrbs.push(orbL, orbR);
  }

  // ---- ARMS & MINIATURE 3D WEAPON ----
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.56, 0);
  addMesh(
    leftArm,
    trackGeom(new THREE.BoxGeometry(0.12, 0.38, 0.12)),
    primaryMat,
    [0, -0.12, -0.1],
    [0.85, 0.25, 0],
  );
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.56, -0.02);
  addMesh(
    rightArm,
    trackGeom(new THREE.BoxGeometry(0.12, 0.36, 0.12)),
    primaryMat,
    [0, -0.08, -0.14],
    [1.35, -0.08, 0],
  );
  torso.add(rightArm);

  // World-space miniature 3D weapon held in right hand (scales dynamically for rifle/sniper/pistol/knife)
  const gunMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.78 }),
  );
  const gunAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isEnemy ? 0xff4655 : 0x38bdf8,
      emissive: isEnemy ? 0xff4655 : 0x38bdf8,
      emissiveIntensity: 0.9,
    }),
  );

  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(-0.04, -0.04, -0.34);
  const gunBody = addMesh(
    weaponGroup,
    trackGeom(new THREE.BoxGeometry(0.065, 0.095, 0.54)),
    gunMat,
    [0, 0, -0.14],
  );
  const gunBarrel = addMesh(
    weaponGroup,
    trackGeom(new THREE.CylinderGeometry(0.018, 0.02, 0.36, 8)),
    gunMat,
    [0, 0.015, -0.52],
    [Math.PI / 2, 0, 0],
  );
  const gunStripe = addMesh(
    weaponGroup,
    trackGeom(new THREE.BoxGeometry(0.07, 0.016, 0.34)),
    gunAccentMat,
    [0, 0.03, -0.16],
    [0, 0, 0],
    false,
  );
  rightArm.add(weaponGroup);

  // Muzzle flash starburst on enemy/ally weapon tip
  const muzzleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const muzzleMesh = addMesh(
    weaponGroup,
    trackGeom(new THREE.ConeGeometry(0.09, 0.32, 5)),
    muzzleMat,
    [0, 0.015, -0.78],
    [-Math.PI / 2, 0, 0],
    false,
  );
  muzzleMesh.visible = false;

  // Teammate floating chevron indicator (clearly identifies allies at a glance)
  let allyChevron: THREE.Mesh | null = null;
  if (!isEnemy) {
    const chevMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    allyChevron = addMesh(
      torso,
      trackGeom(new THREE.OctahedronGeometry(0.095, 0)),
      chevMat,
      [0, 1.38, 0],
      [0, 0, 0],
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
      opacity: 0.44,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const xrayWireMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9aa5,
      transparent: true,
      opacity: 0.88,
      wireframe: true,
      depthTest: false,
      depthWrite: false,
    }),
  );

  const addXrayPart = (geom: THREE.BufferGeometry, pos: [number, number, number]) => {
    const fill = new THREE.Mesh(geom, xrayFillMat);
    fill.position.set(pos[0], pos[1], pos[2]);
    fill.renderOrder = 999;
    xrayGroup.add(fill);

    const wire = new THREE.Mesh(geom, xrayWireMat);
    wire.position.set(pos[0], pos[1], pos[2]);
    wire.renderOrder = 1000;
    xrayGroup.add(wire);
  };

  addXrayPart(trackGeom(new THREE.BoxGeometry(0.28, 0.32, 0.28)), [0, 1.63, 0]);
  addXrayPart(trackGeom(new THREE.BoxGeometry(0.5, 0.66, 0.3)), [0, 1.12, 0]);
  addXrayPart(trackGeom(new THREE.BoxGeometry(0.18, 0.72, 0.2)), [-0.13, 0.37, 0]);
  addXrayPart(trackGeom(new THREE.BoxGeometry(0.18, 0.72, 0.2)), [0.13, 0.37, 0]);
  bodyPivot.add(xrayGroup);

  let stridePhase = Math.random() * Math.PI * 2;
  let crouchBlend = 0;
  let deathBlend = 0;
  let muzzleTimer = 0;
  let hitFlashTimer = 0;
  let lastWeapon: ValWeaponId | null = null;

  const updateWeaponScale = (weaponId: ValWeaponId) => {
    if (weaponId === lastWeapon) return;
    lastWeapon = weaponId;
    if (weaponId === 'knife') {
      gunBody.scale.set(0.5, 0.5, 0.45);
      gunBarrel.visible = false;
      gunStripe.visible = false;
      muzzleMesh.position.z = -0.35;
    } else if (weaponId === 'classic' || weaponId === 'ghost' || weaponId === 'sheriff') {
      gunBody.scale.set(0.75, 0.78, 0.55);
      gunBarrel.visible = weaponId === 'ghost';
      gunBarrel.scale.set(0.9, 0.65, 0.9);
      gunStripe.visible = true;
      gunStripe.scale.set(0.75, 0.8, 0.5);
      muzzleMesh.position.z = weaponId === 'ghost' ? -0.58 : -0.44;
    } else if (weaponId === 'operator') {
      gunBody.scale.set(1.1, 1.15, 1.25);
      gunBarrel.visible = true;
      gunBarrel.scale.set(1.15, 1.45, 1.15);
      gunStripe.visible = true;
      gunStripe.scale.set(1.1, 1.1, 1.25);
      muzzleMesh.position.z = -0.96;
    } else {
      gunBody.scale.set(1.0, 1.0, 1.0);
      gunBarrel.visible = true;
      gunBarrel.scale.set(1.0, 1.0, 1.0);
      gunStripe.visible = true;
      gunStripe.scale.set(1.0, 1.0, 1.0);
      muzzleMesh.position.z = -0.76;
    }
  };

  return {
    group: root,
    agentId,
    isEnemy,
    updateState: ({ x, y, z, yaw, pitch, speed, crouch, alive, revealed, weaponId, dtSec, timeSec }) => {
      const dt = Math.min(0.06, Math.max(0, dtSec));
      root.position.set(x, y, z);
      root.rotation.y = yaw;

      updateWeaponScale(weaponId);

      // Smooth crouch pose (matches 1.8m -> 1.25m hitbox accurately)
      const targetCrouch = crouch && alive ? 1 : 0;
      crouchBlend += (targetCrouch - crouchBlend) * Math.min(1, dt * 14);
      bodyPivot.scale.y = 1 - crouchBlend * 0.29;

      // Smooth tip-over death fall animation
      const targetDeath = alive ? 0 : 1;
      deathBlend += (targetDeath - deathBlend) * Math.min(1, dt * 8);
      bodyPivot.rotation.x = deathBlend * (Math.PI * 0.48);
      bodyPivot.position.y = deathBlend * 0.14;

      if (alive) {
        // Leg gait swing driven by movement speed
        const moveRatio = Math.min(1, speed / 5.4);
        if (moveRatio > 0.05) {
          stridePhase += dt * (4.5 + moveRatio * 7.5);
          const swing = Math.sin(stridePhase) * 0.62 * moveRatio;
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          torso.position.y = 0.74 + Math.abs(Math.cos(stridePhase)) * 0.045 * moveRatio;
        } else {
          leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
          rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
          torso.position.y = 0.74 + Math.sin(timeSec * 2.5) * 0.012;
        }

        // Subtle upper-body pitch aiming
        const clampedPitch = THREE.MathUtils.clamp(pitch, -0.75, 0.75);
        head.rotation.x = clampedPitch * 0.65;
        rightArm.rotation.x = clampedPitch * 0.8;
        leftArm.rotation.x = clampedPitch * 0.45;
      }

      // Floating Sage orbs subtle orbit
      for (let i = 0; i < floatingOrbs.length; i++) {
        const orb = floatingOrbs[i];
        if (orb) {
          orb.position.y = 0.14 + Math.sin(timeSec * 3.4 + i * Math.PI) * 0.06;
          orb.rotation.y += dt * 2.2;
        }
      }

      if (allyChevron) {
        allyChevron.visible = alive;
        allyChevron.rotation.y += dt * 2.5;
        allyChevron.position.y = 1.38 + Math.sin(timeSec * 3.8) * 0.04;
      }

      // Muzzle flash burst timer
      if (muzzleTimer > 0 && alive) {
        muzzleTimer = Math.max(0, muzzleTimer - dt);
        muzzleMesh.visible = true;
        muzzleMesh.rotation.z = Math.random() * Math.PI * 2;
      } else {
        muzzleMesh.visible = false;
      }

      // Damage hit flash decay
      if (hitFlashTimer > 0) {
        hitFlashTimer = Math.max(0, hitFlashTimer - dt);
        const f = hitFlashTimer / 0.14;
        for (let i = 0; i < flashableMaterials.length; i++) {
          const mat = flashableMaterials[i];
          const base = baseEmissives[i];
          if (mat && base) {
            mat.emissive.setRGB(
              THREE.MathUtils.lerp(base.color.r, 1.0, f),
              THREE.MathUtils.lerp(base.color.g, 0.72, f),
              THREE.MathUtils.lerp(base.color.b, 0.75, f),
            );
            mat.emissiveIntensity = base.intensity + f * 1.15;
          }
        }
      } else {
        for (let i = 0; i < flashableMaterials.length; i++) {
          const mat = flashableMaterials[i];
          const base = baseEmissives[i];
          if (mat && base) {
            mat.emissive.copy(base.color);
            mat.emissiveIntensity = base.intensity;
          }
        }
      }

      // Sova Recon Wallhack pulsing crimson glow through walls!
      const showXray = alive && isEnemy && revealed;
      xrayGroup.visible = showXray;
      if (showXray) {
        const pulse = 0.72 + Math.sin(timeSec * 10) * 0.28;
        xrayFillMat.opacity = 0.34 * pulse;
        xrayWireMat.opacity = 0.75 * pulse;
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
