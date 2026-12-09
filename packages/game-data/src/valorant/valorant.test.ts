import { describe, expect, it } from 'vitest';
import {
  ASCENT_ATTACK_SPAWNS,
  ASCENT_DEFENSE_SPAWNS,
  ASCENT_MAP_RAMPS,
  ASCENT_RANGE_BOT_SPAWNS,
  ASCENT_RANGE_PLAYER_SPAWN,
  ASCENT_SITES,
  VAL_AGENTS,
  VAL_BUYABLE_WEAPONS,
  VAL_ECONOMY,
  VAL_SHIELDS,
  VAL_TIMERS,
  VAL_WEAPONS,
  VAL_WEAPON_IDS,
  ValorantMatchSim,
  createDefaultWeaponAmmo,
  getActiveMapBoxes,
  getFloorHeightAt,
  hasLineOfSight3D,
  isPointInsideAnyBox,
  resolvePlayerMovement3D,
  valDirectionToAim,
} from './index.js';
import type { ValAgentId, ValParticipantState } from './types.js';

function createDuelInCombat(
  atkAgent: ValAgentId,
  defAgent: ValAgentId,
  seed = 1337,
): { sim: ValorantMatchSim; atk: ValParticipantState; def: ValParticipantState } {
  const sim = new ValorantMatchSim({
    matchId: 'test-duel',
    mode: 'duel_1v1',
    hostId: 'p1',
    hostName: 'Công',
    seed,
  });
  sim.addHuman('p2', 'Thủ', 'defense');
  expect(sim.startAgentSelect().ok).toBe(true);
  expect(sim.pickAgent('p1', atkAgent).ok).toBe(true);
  expect(sim.pickAgent('p2', defAgent).ok).toBe(true);
  expect(sim.lockAgent('p1').ok).toBe(true);
  expect(sim.lockAgent('p2').ok).toBe(true);
  expect(sim.getPhase()).toBe('buy');

  // Give plenty of creds & ready up into combat
  const atk = sim.getParticipant('p1')!;
  const def = sim.getParticipant('p2')!;
  atk.creds = 9_000;
  def.creds = 9_000;
  sim.setBuyReady('p1', true);
  sim.setBuyReady('p2', true);
  expect(sim.getPhase()).toBe('combat');
  return { sim, atk, def };
}

function stepSeconds(sim: ValorantMatchSim, totalSec: number, dt = 0.05): void {
  const steps = Math.round(totalSec / dt);
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
}

describe('VALORANT Ascent 3D Map Geometry & Physics', () => {
  it('keeps all Attacker, Defender, and Range spawns unblocked', () => {
    const buyBoxes5v5 = getActiveMapBoxes('swiftplay_5v5', true);
    const combatBoxes5v5 = getActiveMapBoxes('swiftplay_5v5', false);
    const buyBoxes1v1 = getActiveMapBoxes('duel_1v1', true);
    const rangeBoxes = getActiveMapBoxes('range', false);

    for (const sp of ASCENT_ATTACK_SPAWNS) {
      expect(isPointInsideAnyBox(sp.x, sp.y, sp.z, buyBoxes5v5)).toBe(false);
      expect(isPointInsideAnyBox(sp.x, sp.y, sp.z, combatBoxes5v5)).toBe(false);
    }
    for (const sp of ASCENT_DEFENSE_SPAWNS) {
      expect(isPointInsideAnyBox(sp.x, sp.y, sp.z, buyBoxes5v5)).toBe(false);
      expect(isPointInsideAnyBox(sp.x, sp.y, sp.z, combatBoxes5v5)).toBe(false);
    }
    expect(isPointInsideAnyBox(ASCENT_ATTACK_SPAWNS[0]!.x, 0, ASCENT_ATTACK_SPAWNS[0]!.z, buyBoxes1v1)).toBe(
      false,
    );
    expect(
      isPointInsideAnyBox(ASCENT_DEFENSE_SPAWNS[0]!.x, 0, ASCENT_DEFENSE_SPAWNS[0]!.z, buyBoxes1v1),
    ).toBe(false);

    expect(isPointInsideAnyBox(ASCENT_RANGE_PLAYER_SPAWN.x, 0, ASCENT_RANGE_PLAYER_SPAWN.z, rangeBoxes)).toBe(
      false,
    );
    for (const sp of ASCENT_RANGE_BOT_SPAWNS) {
      expect(isPointInsideAnyBox(sp.x, sp.y, sp.z, rangeBoxes)).toBe(false);
    }
  });

  it('elevates smoothly up A Heaven ramp from y=0 to y=2.4m and onto A Heaven deck', () => {
    const boxes = getActiveMapBoxes('swiftplay_5v5', false);
    let state = {
      x: 7.0,
      y: 0,
      z: 3.4,
      vx: 0,
      vy: 0,
      vz: 4.5,
      grounded: true,
    };

    // Walk South along ramp_a_heaven (z: 4 -> 7) onto a_heaven_deck (z: 7 -> 10.5)
    for (let i = 0; i < 24; i++) {
      state = resolvePlayerMovement3D({
        ...state,
        vz: 4.5,
        crouch: false,
        dtSec: 0.05,
        boxes,
        ramps: ASCENT_MAP_RAMPS,
      });
    }

    expect(state.z).toBeGreaterThan(7.5);
    expect(state.y).toBeCloseTo(2.4, 2);
    expect(state.grounded).toBe(true);

    // Mid ramp floor check
    const midRampY = getFloorHeightAt(7.0, 5.5, 1.0, boxes, ASCENT_MAP_RAMPS);
    expect(midRampY).toBeCloseTo(1.2, 2);
  });

  it('blocks spawn exits during Buy Phase and clears Buy Barriers in Combat Phase', () => {
    const buyBoxes = getActiveMapBoxes('swiftplay_5v5', true);
    const combatBoxes = getActiveMapBoxes('swiftplay_5v5', false);

    // Attacker trying to walk North from z=33.5 across z=31.4..32.0 during Buy Phase
    let atkBuy = { x: 10, y: 0, z: 33.5, vx: 0, vy: 0, vz: -5.4, grounded: true };
    for (let i = 0; i < 20; i++) {
      atkBuy = resolvePlayerMovement3D({ ...atkBuy, vz: -5.4, crouch: false, dtSec: 0.05, boxes: buyBoxes });
    }
    expect(atkBuy.z).toBeGreaterThanOrEqual(32.0);

    // Same walk in Combat Phase crosses freely past z=31.4
    let atkCombat = { x: 10, y: 0, z: 33.5, vx: 0, vy: 0, vz: -5.4, grounded: true };
    for (let i = 0; i < 20; i++) {
      atkCombat = resolvePlayerMovement3D({
        ...atkCombat,
        vz: -5.4,
        crouch: false,
        dtSec: 0.05,
        boxes: combatBoxes,
      });
    }
    expect(atkCombat.z).toBeLessThan(30.0);

    // Defender trying to walk South out of Defender Spawn across z=7.4..8.0 during Buy Phase
    let defBuy = { x: 24, y: 0, z: 5.5, vx: 0, vy: 0, vz: 5.4, grounded: true };
    for (let i = 0; i < 20; i++) {
      defBuy = resolvePlayerMovement3D({ ...defBuy, vz: 5.4, crouch: false, dtSec: 0.05, boxes: buyBoxes });
    }
    expect(defBuy.z).toBeLessThanOrEqual(7.4);

    // 1v1 seal boxes present only in duel_1v1
    expect(getActiveMapBoxes('duel_1v1', false).some((b) => b.modeScope === '1v1_seal')).toBe(true);
    expect(getActiveMapBoxes('swiftplay_5v5', false).some((b) => b.modeScope === '1v1_seal')).toBe(false);
  });
});

describe('VALORANT Agents & All 20 Abilities', () => {
  it('Jett: Updraft raises y, Tailwind dashes fast, Cloudburst blocks LOS, Blade Storm 150 HS kills & refreshes 5 knives', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'sage');
    atk.x = 24;
    atk.y = 0;
    atk.z = 26;
    atk.yaw = 0;
    atk.pitch = 0;
    atk.abilityCharges = { C: 2, Q: 1, E: 1 };
    atk.ultPoints = VAL_AGENTS.jett.ultCost;

    // 1. Updraft (Q) raises y
    expect(sim.useAbility('p1', 'Q').ok).toBe(true);
    stepSeconds(sim, 0.25);
    expect(atk.y).toBeGreaterThan(1.5);
    stepSeconds(sim, 1.2); // land back on ground
    expect(atk.y).toBeCloseTo(0, 1);

    // 2. Tailwind (E) dashes fast forward (-Z)
    const startZ = atk.z;
    expect(sim.useAbility('p1', 'E').ok).toBe(true);
    stepSeconds(sim, 0.15);
    expect(startZ - atk.z).toBeGreaterThan(2.0);

    // 3. Cloudburst (C) creates smoke blocking hasLineOfSight3D
    atk.x = 24;
    atk.y = 0;
    atk.z = 26;
    atk.yaw = 0;
    atk.pitch = -0.1;
    expect(sim.useAbility('p1', 'C').ok).toBe(true);
    stepSeconds(sim, 0.7);
    const snapSmoke = sim.getSnapshot();
    expect(snapSmoke.smokes.length).toBeGreaterThanOrEqual(1);
    const smoke = snapSmoke.smokes[0]!;
    expect(
      hasLineOfSight3D(
        smoke.x,
        1.5,
        smoke.z + 5,
        smoke.x,
        1.5,
        smoke.z - 5,
        sim.getActiveBoxes(),
        snapSmoke.smokes,
      ),
    ).toBe(false);

    // 4. Blade Storm (X): 150 HS kills 100 HP + 50 Shield and refreshes knives back to 5!
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 26.0;
    def.x = 25.5;
    def.y = 0;
    def.z = 16.0;
    def.hp = 100;
    def.shield = 50;
    def.maxShield = 50;
    // Clear smokes so line is open
    stepSeconds(sim, 5.0);

    expect(sim.useAbility('p1', 'X').ok).toBe(true);
    expect(atk.bladeStormKnives).toBe(5);
    stepSeconds(sim, 0.2);

    const aimHead = valDirectionToAim(def.x - atk.x, def.y + 1.62 - (atk.y + 1.62), def.z - atk.z);
    expect(sim.handleShoot('p1', { aimYaw: aimHead.yaw, aimPitch: aimHead.pitch }).ok).toBe(true);
    expect(def.alive).toBe(false);
    expect(atk.bladeStormKnives).toBe(5);
  });

  it('Phoenix: Curveball L/R blinds looking enemy >=1.2s & dodge <=0.35s, Hot Hands heals Phoenix & burns enemy, Run It Back saves from fatal hit', () => {
    const { sim, atk, def } = createDuelInCombat('phoenix', 'omen');
    atk.abilityCharges = { C: 1, Q: 2, E: 1 };
    atk.ultPoints = VAL_AGENTS.phoenix.ultCost;

    // Place Phoenix & Omen in open Mid courtyard
    atk.x = 24.0;
    atk.y = 0;
    atk.z = 26.5;
    atk.yaw = 0; // looking North (-Z)
    atk.pitch = 0;

    def.x = 23.0;
    def.y = 0;
    def.z = 16.0;
    // Left Curveball curves West (~x=19..21, z=20); Omen looks directly at that pop zone
    const lookTowardLeftFlash = valDirectionToAim(19.5 - def.x, 0, 20.5 - def.z);
    def.yaw = lookTowardLeftFlash.yaw;
    def.pitch = 0;

    // 1a. Curveball Left -> Omen looking at flash gets >= 1.2s full blind
    expect(sim.useAbility('p1', 'Q', { altFire: false }).ok).toBe(true);
    stepSeconds(sim, 0.6);
    const leftPop = sim.getSnapshot().events.find((e) => e.kind === 'flash_pop');
    expect(leftPop?.x).toBeLessThan(atk.x - 1.5);
    const fullFlashRemaining = def.flashUntil - sim.getNow();
    expect(fullFlashRemaining).toBeGreaterThanOrEqual(1_200);

    // Clear flash
    stepSeconds(sim, 2.0);
    expect(def.flashUntil).toBe(0);

    // 1b. Curveball Right -> curves East; Omen turned completely away gets <= 0.35s dodge flash!
    def.x = 26.0;
    def.z = 16.0;
    def.yaw = 0; // facing North (-Z), away from flash popping South behind him
    expect(sim.useAbility('p1', 'Q', { altFire: true }).ok).toBe(true);
    stepSeconds(sim, 0.6);
    const flashEvents = sim.getSnapshot().events.filter((e) => e.kind === 'flash_pop');
    const rightPop = flashEvents[flashEvents.length - 1];
    expect(rightPop?.x).toBeGreaterThan(atk.x + 1.5);
    const dodgeFlashRemaining = def.flashUntil - sim.getNow();
    expect(dodgeFlashRemaining).toBeGreaterThan(0);
    expect(dodgeFlashRemaining).toBeLessThanOrEqual(350);

    // 2. Hot Hands (E) burns enemy and heals Phoenix!
    atk.x = 24.0;
    atk.z = 26.0;
    atk.hp = 60;
    atk.yaw = 0;
    atk.pitch = -0.65; // throw down right ahead
    expect(sim.useAbility('p1', 'E').ok).toBe(true);
    stepSeconds(sim, 0.5);
    const fire = sim.getSnapshot().fires.find((f) => f.kind === 'molly');
    expect(fire).toBeDefined();

    // Stand both Phoenix (injured) & enemy (full HP) inside the molly for 1s
    atk.x = fire!.x;
    atk.z = fire!.z;
    def.x = fire!.x + 0.5;
    def.z = fire!.z;
    def.hp = 100;
    def.shield = 0;
    stepSeconds(sim, 1.0);
    expect(atk.hp).toBeGreaterThan(68); // healed ~+12 HP
    expect(def.hp).toBeLessThanOrEqual(45); // burned ~-60 HP

    // 3. Blaze (C) creates 6 fire wall segments (move enemy out of lava first so molly doesn't kill him!)
    def.x = 12.0;
    def.z = 16.0;
    def.hp = 100;
    stepSeconds(sim, 4.0);
    atk.x = 25.5;
    atk.z = 27.0;
    atk.yaw = 0;
    expect(sim.useAbility('p1', 'C').ok).toBe(true);
    expect(sim.getSnapshot().fires.filter((f) => f.kind === 'wall_seg').length).toBe(6);

    // 4. Run It Back (X) rescues Phoenix from fatal hit back to anchor with 100 HP & 0 deaths!
    atk.x = 12.0;
    atk.y = 0;
    atk.z = 19.0;
    atk.hp = 100;
    atk.shield = 0;
    expect(sim.useAbility('p1', 'X').ok).toBe(true);

    // Move Phoenix forward & let Omen shoot him fatally with Operator (255 HS)
    atk.x = 25.5;
    atk.z = 25.0;
    def.x = 25.5;
    def.z = 16.0;
    def.primary = 'operator';
    def.activeSlot = 'primary';
    def.ammo.operator = { mag: 5, reserve: 10 };
    const aimAtPhoenix = valDirectionToAim(atk.x - def.x, 0, atk.z - def.z);
    expect(
      sim.handleShoot('p2', { aimYaw: aimAtPhoenix.yaw, aimPitch: aimAtPhoenix.pitch, ads: true }).ok,
    ).toBe(true);

    expect(atk.alive).toBe(true);
    expect(atk.deaths).toBe(0);
    expect(atk.hp).toBe(100);
    expect(atk.x).toBeCloseTo(12.0, 1);
    expect(atk.z).toBeCloseTo(19.0, 1);
  });

  it('Omen: Dark Cover creates 15s hollow smoke blocking LOS, Paranoia nearsights THROUGH solid wall, Shrouded Step teleports', () => {
    const { sim, atk, def } = createDuelInCombat('omen', 'sova');
    atk.abilityCharges = { C: 2, Q: 1, E: 2 };

    // 1. Dark Cover (E) places 15s radius-3.75 smoke blocking LOS
    const nowBefore = sim.getNow();
    expect(sim.useAbility('p1', 'E', { targetX: 24.0, targetZ: 19.0 }).ok).toBe(true);
    const snap = sim.getSnapshot();
    expect(snap.smokes.length).toBe(1);
    expect(snap.smokes[0]!.radius).toBe(3.75);
    expect(snap.smokes[0]!.expiresAt - nowBefore).toBe(15_000);
    expect(hasLineOfSight3D(24.0, 1.5, 24.0, 24.0, 1.5, 14.0, sim.getActiveBoxes(), snap.smokes)).toBe(false);

    // 2. Paranoia (Q) hits enemy THROUGH solid Site A <-> Mid divider wall (x: 17.5..18.8, z: 16.5..24.5)
    atk.x = 21.0;
    atk.y = 0;
    atk.z = 20.0;
    def.x = 14.0;
    def.y = 0;
    def.z = 20.0;
    expect(hasLineOfSight3D(atk.x, 1.5, atk.z, def.x, 1.5, def.z, sim.getActiveBoxes())).toBe(false);
    const aimWest = valDirectionToAim(def.x - atk.x, 0, def.z - atk.z);
    atk.yaw = aimWest.yaw;
    atk.pitch = 0;
    expect(sim.useAbility('p1', 'Q').ok).toBe(true);
    stepSeconds(sim, 0.5);
    expect(def.nearsightUntil).toBeGreaterThan(sim.getNow() + 1_200);

    // 3. Shrouded Step (C) teleports Omen forward
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 28.0;
    atk.yaw = 0; // looking North (-Z)
    atk.pitch = -0.15;
    expect(sim.useAbility('p1', 'C').ok).toBe(true);
    expect(atk.z).toBeLessThan(21.0);

    // 4. From The Shadows (X) teleports across map after 2.8s channel if shade survives
    atk.ultPoints = VAL_AGENTS.omen.ultCost;
    expect(sim.useAbility('p1', 'X', { targetX: 11.5, targetZ: 18.0 }).ok).toBe(true);
    expect(atk.omenUltTarget).not.toBeNull();
    stepSeconds(sim, 2.9);
    expect(atk.omenUltTarget).toBeNull();
    expect(atk.x).toBeCloseTo(11.5, 1);
    expect(atk.z).toBeCloseTo(18.0, 1);
  });

  it('Sova: Recon Bolt bounces off wall & reveals enemy, enemy can shoot & destroy bolt (20 HP); Shock Bolt deals splash dmg; Hunters Fury pierces walls', () => {
    const { sim, atk, def } = createDuelInCombat('sova', 'jett');
    atk.abilityCharges = { C: 1, Q: 2, E: 1 };
    atk.ultPoints = VAL_AGENTS.sova.ultCost;

    // 1. Recon Bolt with 1 bounce off wall_mid_b_south (x=29.2, z=18..20, North of Mid Arch pillar) into open Mid
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 21.8;
    def.x = 26.2;
    def.y = 0;
    def.z = 13.0;
    const aimAtEastWall = valDirectionToAim(3.7, 0.4, -2.8);
    atk.yaw = aimAtEastWall.yaw;
    atk.pitch = aimAtEastWall.pitch;

    expect(sim.useAbility('p1', 'E', { bounces: 1, chargeRatio: 0.65 }).ok).toBe(true);
    stepSeconds(sim, 1.3);

    const bolts = sim.getSnapshot().reconBolts;
    expect(bolts.length).toBe(1);
    expect(def.revealUntil).toBeGreaterThan(sim.getNow());

    // Enemy Jett shoots and destroys the 20 HP Recon Bolt!
    const bolt = bolts[0]!;
    const aimAtBolt = valDirectionToAim(bolt.x - def.x, bolt.y - (def.y + 1.62), bolt.z - def.z);
    def.primary = 'vandal';
    def.activeSlot = 'primary';
    def.ammo.vandal = { mag: 25, reserve: 75 };
    expect(sim.handleShoot('p2', { aimYaw: aimAtBolt.yaw, aimPitch: aimAtBolt.pitch }).ok).toBe(true);
    expect(sim.getSnapshot().reconBolts.length).toBe(0);

    // 2. Shock Bolt deals splash damage
    def.x = 25.5;
    def.y = 0;
    def.z = 16.0;
    def.hp = 100;
    def.shield = 0;
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 24.0;
    const aimFeet = valDirectionToAim(def.x - atk.x, def.y - (atk.y + 1.62), def.z - atk.z);
    atk.yaw = aimFeet.yaw;
    atk.pitch = aimFeet.pitch;
    expect(sim.useAbility('p1', 'Q', { bounces: 0, chargeRatio: 0.9 }).ok).toBe(true);
    stepSeconds(sim, 0.8);
    expect(def.hp).toBeLessThan(85);

    // 3. Hunter's Fury (X) pierces solid wall dealing 80 dmg + 2s reveal
    atk.x = 21.0;
    atk.z = 20.0;
    def.x = 14.0;
    def.z = 20.0;
    def.hp = 100;
    def.shield = 0;
    def.revealUntil = 0;
    expect(sim.useAbility('p1', 'X').ok).toBe(true);
    stepSeconds(sim, 0.2);
    const aimWall = valDirectionToAim(def.x - atk.x, 0, def.z - atk.z);
    expect(sim.handleShoot('p1', { aimYaw: aimWall.yaw, aimPitch: aimWall.pitch }).ok).toBe(true);
    expect(def.hp).toBe(20);
    expect(def.revealUntil).toBeGreaterThan(sim.getNow() + 1_500);
  });

  it('Sage: Barrier Orb builds 4 solid 600 HP ice segments blocking movement & bullets until broken, Slow Orb halves speed, Healing Orb heals self & ally', () => {
    const sim = new ValorantMatchSim({
      matchId: 'test-sage',
      mode: 'swiftplay_5v5',
      hostId: 'sage1',
      hostName: 'Sage',
      seed: 42,
    });
    sim.addHuman('ally1', 'Đồng Đội', 'attack');
    sim.addHuman('enemy1', 'Kẻ Địch', 'defense');
    sim.startAgentSelect();
    sim.pickAgent('sage1', 'sage');
    sim.pickAgent('ally1', 'jett');
    sim.pickAgent('enemy1', 'vandal' in VAL_WEAPONS ? 'phoenix' : 'phoenix');
    sim.lockAgent('sage1');
    sim.lockAgent('ally1');
    sim.lockAgent('enemy1');
    sim.setBuyReady('sage1', true);
    sim.setBuyReady('ally1', true);
    sim.setBuyReady('enemy1', true);
    expect(sim.getPhase()).toBe('combat');

    const sage = sim.getParticipant('sage1')!;
    const ally = sim.getParticipant('ally1')!;
    const enemy = sim.getParticipant('enemy1')!;
    // Disable background bots for deterministic 3-player Sage ability verification
    for (const p of sim.getSnapshot().participants) {
      if (p.isBot) {
        const live = sim.getParticipant(p.id)!;
        live.alive = false;
      }
    }
    sage.abilityCharges = { C: 1, Q: 2, E: 1 };
    sage.ultPoints = VAL_AGENTS.sage.ultCost;

    // 1. Barrier Orb (C) places 4 solid 600 HP segments blocking movement & bullets
    sage.x = 25.5;
    sage.y = 0;
    sage.z = 28.0;
    sage.yaw = 0; // looking North (-Z)
    expect(sim.useAbility('sage1', 'C').ok).toBe(true);
    const walls = sim.getSnapshot().iceWalls;
    expect(walls.length).toBe(4);
    expect(walls.every((w) => w.hp === 600)).toBe(true);

    // Movement blocked by wall at z ~ 24.8
    for (let i = 0; i < 20; i++) {
      sim.applyInput(
        'sage1',
        { seq: i, forward: 1, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false },
        0.05,
      );
    }
    expect(sage.z).toBeGreaterThan(25.1);

    // Enemy shoots directly at center of segment 2 (not the seam between segments!) -> 15 * 40 = 600 dmg shatters it!
    const targetSeg = walls[2]!;
    const segMidX = (targetSeg.x1 + targetSeg.x2) / 2;
    const segMidZ = (targetSeg.z1 + targetSeg.z2) / 2;
    enemy.x = segMidX;
    enemy.y = 0;
    enemy.z = 16.0;
    enemy.primary = 'vandal';
    enemy.activeSlot = 'primary';
    enemy.ammo.vandal = { mag: 25, reserve: 75 };
    sage.x = segMidX;
    sage.hp = 100;
    sage.shield = 0;
    const aimAtSeg = valDirectionToAim(segMidX - enemy.x, 1.2 - (enemy.y + 1.62), segMidZ - enemy.z);

    // 15 Vandal body shots = 15 * 40 = 600 dmg breaks the segment cleanly!
    for (let shot = 0; shot < 15; shot++) {
      const res = sim.handleShoot('enemy1', { aimYaw: aimAtSeg.yaw, aimPitch: aimAtSeg.pitch });
      expect(res).toEqual({ ok: true });
      stepSeconds(sim, 0.15);
    }
    expect(sage.hp).toBe(100); // Wall absorbed all 15 bullets!
    expect(sim.getSnapshot().iceWalls.length).toBe(3); // 1 segment shattered!

    // 2. Slow Orb (Q) reduces movement speed by 50% and blocks jump
    sage.x = 25.5;
    sage.z = 28.0;
    sage.yaw = 0;
    sage.pitch = -0.8;
    expect(sim.useAbility('sage1', 'Q').ok).toBe(true);
    stepSeconds(sim, 0.45);
    const slowZone = sim.getSnapshot().slows[0];
    expect(slowZone).toBeDefined();

    enemy.x = slowZone!.x;
    enemy.y = 0;
    enemy.z = slowZone!.z;
    sim.step(0.05);
    const startZ = enemy.z;
    sim.applyInput(
      'enemy1',
      { seq: 1, forward: 1, right: 0, yaw: 0, pitch: 0, jump: true, crouch: false, walk: false },
      0.1,
    );
    const distSlowed = startZ - enemy.z;
    // Vandal normal moveSpeed = 5.4 m/s -> 0.54m in 0.1s; slowed = 0.27m!
    expect(distSlowed).toBeGreaterThan(0.2);
    expect(distSlowed).toBeLessThan(0.32);
    expect(enemy.y).toBeCloseTo(0, 2); // Jump blocked in Slow Orb!

    // 3. Healing Orb (E): self-heal (+50 HP over 4s) & ally heal (+100 HP over 4s)
    sage.hp = 40;
    expect(sim.useAbility('sage1', 'E', { altFire: true }).ok).toBe(true);
    stepSeconds(sim, 4.1);
    expect(sage.hp).toBe(90);

    // Refill charge & heal wounded ally
    sage.abilityCharges.E = 1;
    ally.x = sage.x + 2;
    ally.y = 0;
    ally.z = sage.z;
    ally.hp = 10;
    const aimAlly = valDirectionToAim(ally.x - sage.x, 0, ally.z - sage.z);
    sage.yaw = aimAlly.yaw;
    expect(sim.useAbility('sage1', 'E', { altFire: false }).ok).toBe(true);
    stepSeconds(sim, 4.1);
    expect(ally.hp).toBe(100);

    // 4. Resurrection (X) revives dead ally at 100 HP!
    ally.alive = false;
    ally.hp = 0;
    expect(sim.useAbility('sage1', 'X').ok).toBe(true);
    expect(ally.alive).toBe(true);
    expect(ally.hp).toBe(100);
  });
});

describe('VALORANT Weapons, Armor, Economy, Spike & Halftime Rules', () => {
  it('enforces Vandal 160 HS 1-tap, Phantom >20m 140 HS leaving 10 HP vs Heavy Shield, and 66% armor absorb', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'phoenix');

    // Heavy shield 66% absorption check: Vandal 40 body dmg -> 26 shield absorbed, 14 HP lost -> 86 HP / 24 Shield
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 26.0;
    atk.primary = 'vandal';
    atk.activeSlot = 'primary';
    atk.ammo.vandal = { mag: 25, reserve: 75 };

    def.x = 25.5;
    def.y = 0;
    def.z = 16.0;
    def.hp = 100;
    def.shield = 50;
    def.maxShield = 50;

    const aimBody = valDirectionToAim(def.x - atk.x, def.y + 1.05 - (atk.y + 1.62), def.z - atk.z);
    expect(sim.handleShoot('p1', { aimYaw: aimBody.yaw, aimPitch: aimBody.pitch }).ok).toBe(true);
    expect(def.shield).toBe(50 - Math.round(40 * VAL_SHIELDS.armorAbsorbRatio)); // 24
    expect(def.hp).toBe(86);

    // Phantom > 20m dropoff: 140 HS vs 100 HP + 50 Shield leaves EXACTLY 10 HP!
    atk.x = 25.5;
    atk.z = 35.0; // 24m away from z=11.0 (clear straight sightline down East Mid!)
    def.x = 25.5;
    def.z = 11.0;
    def.hp = 100;
    def.shield = 50;
    def.maxShield = 50;
    atk.primary = 'phantom';
    atk.activeSlot = 'primary';
    atk.ammo.phantom = { mag: 30, reserve: 90 };
    stepSeconds(sim, 0.5);

    const aimHeadFar = valDirectionToAim(def.x - atk.x, def.y + 1.62 - (atk.y + 1.62), def.z - atk.z);
    expect(sim.handleShoot('p1', { aimYaw: aimHeadFar.yaw, aimPitch: aimHeadFar.pitch }).ok).toBe(true);
    expect(def.alive).toBe(true);
    expect(def.shield).toBe(0);
    expect(def.hp).toBe(10);

    // Vandal 160 HS kills 100 HP + 50 Shield in 1 shot!
    def.hp = 100;
    def.shield = 50;
    atk.primary = 'vandal';
    atk.activeSlot = 'primary';
    stepSeconds(sim, 0.5);
    expect(sim.handleShoot('p1', { aimYaw: aimHeadFar.yaw, aimPitch: aimHeadFar.pitch }).ok).toBe(true);
    expect(def.alive).toBe(false);
    expect(def.hp).toBe(0);
  });

  it('supports Buy & 100% Sell refund during Buy Phase', () => {
    const sim = new ValorantMatchSim({
      matchId: 'test-econ',
      mode: 'duel_1v1',
      hostId: 'p1',
      hostName: 'Mua',
      seed: 9,
    });
    sim.startQuickMatch('p1', 'Mua', 'duel_1v1', 'jett');
    expect(sim.getPhase()).toBe('buy');

    const p1 = sim.getParticipant('p1')!;
    p1.creds = 4_500;

    expect(sim.buyItem('p1', 'weapon', 'vandal').ok).toBe(true);
    expect(sim.buyItem('p1', 'shield', 'heavy').ok).toBe(true);
    expect(sim.buyItem('p1', 'ability', 'Q').ok).toBe(true);
    expect(p1.creds).toBe(4_500 - 2_900 - 1_000 - 150);
    expect(p1.primary).toBe('vandal');
    expect(p1.shield).toBe(50);
    expect(p1.abilityCharges.Q).toBe(1);

    // 100% Sell refund restores exact Creds and clears gear!
    expect(sim.sellItem('p1', 'weapon', 'vandal').ok).toBe(true);
    expect(sim.sellItem('p1', 'shield', 'heavy').ok).toBe(true);
    expect(sim.sellItem('p1', 'ability', 'Q').ok).toBe(true);
    expect(p1.creds).toBe(4_500);
    expect(p1.primary).toBeNull();
    expect(p1.shield).toBe(0);
    expect(p1.abilityCharges.Q).toBe(0);
  });

  it('handles Spike 4s plant (+300 creds) and 7s defuse preserving 3.5s half-checkpoint', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'sage');
    const siteA = ASCENT_SITES[0]!;
    atk.x = siteA.centerX;
    atk.y = 0;
    atk.z = siteA.centerZ;
    atk.creds = 800;

    // Plant over 4.0s
    expect(sim.handleSpikeAction('p1', true).ok).toBe(true);
    stepSeconds(sim, 2.0);
    expect(sim.getSnapshot().spike.status).toBe('planting');
    expect(sim.getSnapshot().spike.plantProgress).toBeCloseTo(0.5, 1);

    stepSeconds(sim, 2.1);
    const snapPlanted = sim.getSnapshot();
    expect(snapPlanted.phase).toBe('planted');
    expect(snapPlanted.spike.status).toBe('planted');
    expect(snapPlanted.spike.site).toBe('A');
    expect(atk.creds).toBe(800 + VAL_ECONOMY.plantBonus);

    // Defender starts defusing for 4.0s (crosses 3.5s half checkpoint!), then releases!
    def.x = snapPlanted.spike.x + 0.5;
    def.y = 0;
    def.z = snapPlanted.spike.z;
    expect(sim.handleSpikeAction('p2', true).ok).toBe(true);
    stepSeconds(sim, 4.0);
    expect(sim.getSnapshot().spike.defuseCheckpoint).toBe(true);

    // Release defuse -> snaps cleanly back to 0.5 (3.5s remaining), NOT 0!
    expect(sim.handleSpikeAction('p2', false).ok).toBe(true);
    const snapPaused = sim.getSnapshot();
    expect(snapPaused.spike.status).toBe('planted');
    expect(snapPaused.spike.defuseProgress).toBeCloseTo(0.5, 3);

    // Resume defuse for 3.6s -> completes defuse & Defense wins round!
    expect(sim.handleSpikeAction('p2', true).ok).toBe(true);
    stepSeconds(sim, 3.6);
    const snapDefused = sim.getSnapshot();
    expect(snapDefused.spike.status).toBe('defused');
    expect(snapDefused.lastRoundWinner).toBe('defense');
    expect(snapDefused.lastRoundReason).toBe('spike_defused');
  });

  it('triggers Halftime after Round 4, swaps sides & resets creds to 800, and completes match cleanly', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'sova');

    // Play 4 quick rounds: Attack wins 3 rounds, Defense wins 1 round
    for (let r = 1; r <= VAL_TIMERS.halftimeAfterRound; r++) {
      const p1 = sim.getParticipant('p1')!;
      const p2 = sim.getParticipant('p2')!;

      if (sim.getPhase() === 'buy') {
        sim.setBuyReady('p1', true);
        sim.setBuyReady('p2', true);
      }
      expect(sim.getPhase()).toBe('combat');

      // Place facing each other in open Mid and eliminate 1 player
      p1.x = 25.5;
      p1.y = 0;
      p1.z = 26.0;
      p2.x = 25.5;
      p2.y = 0;
      p2.z = 16.0;

      const winnerId = r <= 3 ? 'p1' : 'p2';
      const winner = winnerId === 'p1' ? p1 : p2;
      const loser = winnerId === 'p1' ? p2 : p1;
      winner.primary = 'vandal';
      winner.activeSlot = 'primary';
      winner.ammo.vandal = { mag: 25, reserve: 75 };
      const aim = valDirectionToAim(loser.x - winner.x, 0, loser.z - winner.z);
      sim.handleShoot(winnerId, { aimYaw: aim.yaw, aimPitch: aim.pitch });
      stepSeconds(sim, 0.05);
      expect(sim.getPhase()).toBe('round_end');

      // Advance past round_end (4.0s)
      stepSeconds(sim, 4.1);
    }

    // Now in Halftime!
    const snapHalf = sim.getSnapshot();
    expect(snapHalf.phase).toBe('halftime');
    expect(snapHalf.halftimeSwapped).toBe(true);
    // p1 was attack (3 wins), now swapped to defense (scoreDefense = 3, scoreAttack = 1)!
    expect(atk.team).toBe('defense');
    expect(def.team).toBe('attack');
    expect(snapHalf.scoreDefense).toBe(3);
    expect(snapHalf.scoreAttack).toBe(1);

    // Advance past halftime (3.5s) -> Round 5 pistol reset to 800 creds!
    stepSeconds(sim, 3.6);
    expect(sim.getPhase()).toBe('buy');
    expect(sim.getSnapshot().roundNumber).toBe(5);
    expect(atk.creds).toBe(VAL_ECONOMY.pistolCreds);
    expect(def.creds).toBe(VAL_ECONOMY.pistolCreds);
    expect(atk.primary).toBeNull();
    expect(def.primary).toBeNull();
    expect(atk.ultPoints).toBe(0);
  });

  it('runs Range mode with unlimited Creds & respawning bots and Tactical 5v5 Bot simulation cleanly', () => {
    const rangeSim = new ValorantMatchSim({
      matchId: 'test-range',
      mode: 'range',
      hostId: 'solo',
      hostName: 'Tập Bắn',
      seed: 77,
    });
    rangeSim.startQuickMatch('solo', 'Tập Bắn', 'range', 'jett');
    expect(rangeSim.getPhase()).toBe('combat');
    const solo = rangeSim.getParticipant('solo')!;
    expect(solo.creds).toBe(VAL_ECONOMY.maxCreds);
    expect(rangeSim.buyItem('solo', 'weapon', 'operator').ok).toBe(true);
    expect(solo.creds).toBe(VAL_ECONOMY.maxCreds);

    // Kill one range bot and verify respawn after 1.8s
    const bot = rangeSim.getSnapshot().participants.find((p) => p.isBot)!;
    const botLive = rangeSim.getParticipant(bot.id)!;
    solo.x = botLive.x;
    solo.y = 0;
    solo.z = botLive.z + 8;
    const aim = valDirectionToAim(botLive.x - solo.x, 0, botLive.z - solo.z);
    rangeSim.handleShoot('solo', { aimYaw: aim.yaw, aimPitch: aim.pitch, ads: true });
    expect(botLive.alive).toBe(false);
    stepSeconds(rangeSim, 2.0);
    expect(botLive.alive).toBe(true);

    // 5v5 Swiftplay Bot AI smoke test (no NaNs, bots buy and move cleanly)
    const botSim = new ValorantMatchSim({
      matchId: 'test-5v5',
      mode: 'swiftplay_5v5',
      hostId: 'h1',
      hostName: 'Đội Trưởng',
      seed: 99,
    });
    botSim.startQuickMatch('h1', 'Đội Trưởng', 'swiftplay_5v5', 'sova');
    expect(botSim.getSnapshot().participants.length).toBe(10);
    botSim.setBuyReady('h1', true);
    expect(botSim.getPhase()).toBe('combat');

    stepSeconds(botSim, 6.0);
    const snap = botSim.getSnapshot();
    for (const p of snap.participants) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
    }
  });

  it('populates all 18 authentic VALORANT weapons with valid categories, prices, descriptions, and default ammo', () => {
    const expectedIds = [
      'knife',
      'classic',
      'shorty',
      'frenzy',
      'ghost',
      'sheriff',
      'stinger',
      'spectre',
      'bucky',
      'judge',
      'bulldog',
      'guardian',
      'phantom',
      'vandal',
      'marshal',
      'operator',
      'ares',
      'odin',
    ] as const;

    const validCategories = new Set(['melee', 'sidearm', 'smg', 'shotgun', 'rifle', 'sniper', 'heavy']);
    expect(VAL_WEAPON_IDS).toHaveLength(18);
    expect(VAL_BUYABLE_WEAPONS).toHaveLength(17);
    expect(Object.keys(VAL_WEAPONS)).toHaveLength(18);

    const ammo = createDefaultWeaponAmmo();
    expect(Object.keys(ammo)).toHaveLength(18);

    for (const id of expectedIds) {
      const spec = VAL_WEAPONS[id];
      expect(spec).toBeDefined();
      expect(spec.id).toBe(id);
      expect(validCategories.has(spec.category)).toBe(true);
      expect(spec.price).toBeGreaterThanOrEqual(0);
      expect(spec.shortDescVi.length).toBeGreaterThan(10);
      expect(ammo[id]).toEqual({ mag: spec.magSize, reserve: spec.reserveMax });
    }

    // Spot-check authentic shotgun pellets, Bulldog ADS burst, Sniper zoom, Heavy penetration
    expect(VAL_WEAPONS.shorty.pellets).toBe(12);
    expect(VAL_WEAPONS.bucky.pellets).toBe(15);
    expect(VAL_WEAPONS.judge.pellets).toBe(12);
    expect(VAL_WEAPONS.bulldog.adsBurstCount).toBe(3);
    expect(VAL_WEAPONS.marshal.adsZoom).toBe(3.5);
    expect(VAL_WEAPONS.operator.dualZoom).toBe(5.0);
    expect(VAL_WEAPONS.odin.magSize).toBe(100);
    expect(VAL_WEAPONS.ares.penetration).toBe('high');
  });

  it('fires multi-pellet Bucky & Shorty blasts consuming 1 shell, emitting all pellet tracers, and dealing lethal close-range damage', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'phoenix', 2026);

    // 1. Bucky (15 pellets, 1 shell consumed) lethal at 4.5m vs 100 HP + 50 Heavy Shield!
    atk.x = 25.5;
    atk.y = 0;
    atk.z = 22.0;
    atk.primary = 'bucky';
    atk.activeSlot = 'primary';
    atk.ammo.bucky = { mag: 5, reserve: 10 };

    def.x = 25.5;
    def.y = 0;
    def.z = 17.5; // 4.5m away (well within 8m falloff)
    def.hp = 100;
    def.shield = 50;
    def.maxShield = 50;

    const aimBody = valDirectionToAim(def.x - atk.x, def.y + 1.15 - (atk.y + 1.62), def.z - atk.z);
    const eventsBefore = sim.getSnapshot().events.length;
    expect(sim.handleShoot('p1', { aimYaw: aimBody.yaw, aimPitch: aimBody.pitch }).ok).toBe(true);

    // Exactly 1 shell consumed while casting all 15 pellet tracers!
    expect(atk.ammo.bucky.mag).toBe(4);
    const buckyEvents = sim.getSnapshot().events.slice(eventsBefore);
    const buckyShots = buckyEvents.filter((e) => e.kind === 'shot' && e.weaponId === 'bucky');
    const buckyHits = buckyEvents.filter((e) => e.kind === 'hit' && e.weaponId === 'bucky');
    expect(buckyShots).toHaveLength(15);
    expect(buckyHits).toHaveLength(1); // Summed cleanly into 1 blast hit!
    expect(buckyHits[0]!.damage).toBeGreaterThanOrEqual(150);
    expect(def.alive).toBe(false);

    // 2. Shorty (12 pellets, 1 shell consumed) lethal at 3.5m vs 100 HP target
    const { sim: sim2, atk: atk2, def: def2 } = createDuelInCombat('omen', 'sage', 2027);
    atk2.x = 25.5;
    atk2.y = 0;
    atk2.z = 21.0;
    atk2.secondary = 'shorty';
    atk2.activeSlot = 'secondary';
    atk2.ammo.shorty = { mag: 2, reserve: 6 };

    def2.x = 25.5;
    def2.y = 0;
    def2.z = 17.5; // 3.5m away (within 7m falloff)
    def2.hp = 100;
    def2.shield = 0;

    const aimShorty = valDirectionToAim(def2.x - atk2.x, def2.y + 1.15 - (atk2.y + 1.62), def2.z - atk2.z);
    const beforeShorty = sim2.getSnapshot().events.length;
    expect(sim2.handleShoot('p1', { aimYaw: aimShorty.yaw, aimPitch: aimShorty.pitch }).ok).toBe(true);
    expect(atk2.ammo.shorty.mag).toBe(1);
    const shortyEvents = sim2.getSnapshot().events.slice(beforeShorty);
    expect(shortyEvents.filter((e) => e.kind === 'shot' && e.weaponId === 'shorty')).toHaveLength(12);
    expect(def2.alive).toBe(false);

    // 3. Bulldog ADS fires a tight 3-round burst consuming 3 ammo!
    const { sim: sim3, atk: atk3, def: def3 } = createDuelInCombat('sova', 'jett', 2028);
    atk3.x = 25.5;
    atk3.y = 0;
    atk3.z = 26.0;
    atk3.primary = 'bulldog';
    atk3.activeSlot = 'primary';
    atk3.ammo.bulldog = { mag: 24, reserve: 72 };

    def3.x = 25.5;
    def3.y = 0;
    def3.z = 16.0;
    def3.hp = 100;
    def3.shield = 0;

    const aimBulldog = valDirectionToAim(def3.x - atk3.x, def3.y + 1.05 - (atk3.y + 1.62), def3.z - atk3.z);
    const beforeBulldog = sim3.getSnapshot().events.length;
    expect(sim3.handleShoot('p1', { aimYaw: aimBulldog.yaw, aimPitch: aimBulldog.pitch, ads: true }).ok).toBe(
      true,
    );
    expect(atk3.ammo.bulldog.mag).toBe(21);
    const bulldogShots = sim3
      .getSnapshot()
      .events.slice(beforeBulldog)
      .filter((e) => e.kind === 'shot' && e.weaponId === 'bulldog');
    expect(bulldogShots).toHaveLength(3);
    expect(def3.alive).toBe(false); // 3 * 35 = 105 body damage kills 100 HP!
  });

  it('applies authentic 280ms bullet tagging slowing movement to 38% then restores normal speed', () => {
    const { sim, atk, def } = createDuelInCombat('jett', 'sage', 3030);

    atk.x = 25.5;
    atk.y = 0;
    atk.z = 26.0;
    atk.primary = 'spectre';
    atk.activeSlot = 'primary';
    atk.ammo.spectre = { mag: 30, reserve: 90 };

    def.x = 25.5;
    def.y = 0;
    def.z = 16.0;
    def.hp = 100;
    def.shield = 50;
    def.primary = 'vandal';
    def.activeSlot = 'primary';

    // Measure untagged movement distance over 0.1s (Vandal = 5.4 m/s -> ~0.54m)
    const untaggedStartZ = def.z;
    sim.applyInput(
      'p2',
      { seq: 1, forward: 1, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false },
      0.1,
    );
    const untaggedDist = untaggedStartZ - def.z;
    expect(untaggedDist).toBeCloseTo(0.54, 2);

    // Shoot defender with Spectre body shot (26 dmg) -> triggers 280ms bullet tag!
    def.z = 16.0;
    const nowBeforeShot = sim.getNow();
    const aimBody = valDirectionToAim(def.x - atk.x, def.y + 1.05 - (atk.y + 1.62), def.z - atk.z);
    expect(sim.handleShoot('p1', { aimYaw: aimBody.yaw, aimPitch: aimBody.pitch }).ok).toBe(true);
    expect(def.alive).toBe(true);
    expect(def.taggedUntil).toBe(nowBeforeShot + 280);

    // While tagged, movement speed is 0.38x (5.4 * 0.38 * 0.1 = 0.2052m)
    const taggedStartZ = def.z;
    sim.applyInput(
      'p2',
      { seq: 2, forward: 1, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false },
      0.1,
    );
    const taggedDist = taggedStartZ - def.z;
    expect(taggedDist).toBeCloseTo(VAL_WEAPONS.vandal.moveSpeed * 0.38 * 0.1, 2);
    expect(taggedDist).toBeLessThan(untaggedDist * 0.45);

    // After 300ms (past 280ms tag window), tag clears and full speed resumes!
    stepSeconds(sim, 0.3);
    expect(def.taggedUntil).toBe(0);
    const recoveredStartZ = def.z;
    sim.applyInput(
      'p2',
      { seq: 3, forward: 1, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false },
      0.1,
    );
    expect(recoveredStartZ - def.z).toBeCloseTo(0.54, 2);
  });

  it('emits escalating per-round kill streaks (1, 2, 3...) with agent metadata and resets to 1 on the next round', () => {
    const sim = new ValorantMatchSim({
      matchId: 'test-streaks',
      mode: 'swiftplay_5v5',
      hostId: 'ace1',
      hostName: 'Xạ Thủ',
      seed: 8080,
    });
    sim.startQuickMatch('ace1', 'Xạ Thủ', 'swiftplay_5v5', 'jett');
    sim.setBuyReady('ace1', true);
    expect(sim.getPhase()).toBe('combat');

    const shooter = sim.getParticipant('ace1')!;
    shooter.primary = 'vandal';
    shooter.activeSlot = 'primary';
    shooter.ammo.vandal = { mag: 25, reserve: 75 };
    shooter.x = 25.5;
    shooter.y = 0;
    shooter.z = 26.0;

    // Eliminate 3 defenders in Round 1 -> kill events emit streak 1, 2, 3 with agent: 'jett'
    const defenders = sim
      .getSnapshot()
      .participants.filter((p) => p.team === 'defense')
      .map((p) => sim.getParticipant(p.id)!);
    expect(defenders).toHaveLength(5);

    // Kill all 5 defenders one by one -> verify 1, 2, 3, 4, 5 (ACE!)
    for (let i = 0; i < 5; i++) {
      const target = defenders[i]!;
      target.x = 25.5;
      target.y = 0;
      target.z = 16.0;
      target.hp = 100;
      target.shield = 0;
      shooter.nextFireAt = 0;

      const aimHead = valDirectionToAim(
        target.x - shooter.x,
        target.y + 1.62 - (shooter.y + 1.62),
        target.z - shooter.z,
      );
      expect(sim.handleShoot('ace1', { aimYaw: aimHead.yaw, aimPitch: aimHead.pitch }).ok).toBe(true);
      expect(target.alive).toBe(false);
    }

    const r1Kills = sim.getSnapshot().events.filter((e) => e.kind === 'kill' && e.actorId === 'ace1');
    expect(r1Kills.map((e) => e.streak)).toEqual([1, 2, 3, 4, 5]);
    expect(r1Kills.every((e) => e.agent === 'jett')).toBe(true);

    // Advance into Round 2 -> kill streak resets cleanly to 1!
    stepSeconds(sim, 0.1);
    expect(sim.getPhase()).toBe('round_end');
    stepSeconds(sim, 4.1);
    expect(sim.getPhase()).toBe('buy');
    sim.setBuyReady('ace1', true);
    expect(sim.getPhase()).toBe('combat');

    shooter.x = 25.5;
    shooter.y = 0;
    shooter.z = 26.0;
    shooter.primary = 'vandal';
    shooter.activeSlot = 'primary';
    shooter.ammo.vandal = { mag: 25, reserve: 75 };
    shooter.nextFireAt = 0;

    const r2Target = defenders[0]!;
    r2Target.x = 25.5;
    r2Target.y = 0;
    r2Target.z = 16.0;
    r2Target.hp = 100;
    r2Target.shield = 0;

    const eventsBeforeR2Kill = sim.getSnapshot().events.length;
    const aimR2 = valDirectionToAim(
      r2Target.x - shooter.x,
      r2Target.y + 1.62 - (shooter.y + 1.62),
      r2Target.z - shooter.z,
    );
    expect(sim.handleShoot('ace1', { aimYaw: aimR2.yaw, aimPitch: aimR2.pitch }).ok).toBe(true);

    const r2Kill = sim
      .getSnapshot()
      .events.slice(eventsBeforeR2Kill)
      .find((e) => e.kind === 'kill' && e.actorId === 'ace1');
    expect(r2Kill).toBeDefined();
    expect(r2Kill?.streak).toBe(1);
    expect(r2Kill?.agent).toBe('jett');
  });
});
