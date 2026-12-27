import {
  FISH,
  FISH_ARCHETYPE_REGISTRY,
  FISHING_RODS,
  RARITY_REGISTRY,
  type FishArchetype,
  type FishSpecies,
  type RodConfig,
} from './activities.js';
import { BOATS, normalizeBoatId } from './items.js';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  OCEAN_BLOCKERS,
  OCEAN_HEIGHT,
  OCEAN_WIDTH,
  PIER,
  WATER,
  pointInRect,
  type OceanZoneId,
  type Rect,
} from './map.js';

export const FISHING_NIBBLE_DURATION_MS = 420;
export const FISHING_APPROACH_MS = 2200;
export const DEFAULT_QUICK_CAST_DISTANCE_PX = 52;
export const MIN_POWER_CAST_DISTANCE_PX = 44;

export function hasLongHull(boatId?: string | null): boolean {
  const id = normalizeBoatId(boatId);
  return id !== null && BOATS[id]?.longHull === true;
}

/** Minimum horizontal cast clearance in OceanScene so bobber & fishing line always clear the boat bow. */
export function boatCastClearancePx(boatId?: string | null): {
  minDistPx: number;
  quickDistPx: number;
  maxRangeBonusPx: number;
} {
  if (hasLongHull(boatId)) {
    return { minDistPx: 148, quickDistPx: 158, maxRangeBonusPx: 80 };
  }
  return { minDistPx: 108, quickDistPx: 118, maxRangeBonusPx: 42 };
}

export interface FishingBehaviorConfig {
  minNibbles: number;
  maxNibbles: number;
  nibbleIntervalMinMs: number;
  nibbleIntervalMaxMs: number;
  shadowDelayMinMs: number;
  shadowDelayMaxMs: number;
  retreatDistancePx: number;
  dashSpeedFactor: number;
  enableFakeout?: boolean;
}

export const DEFAULT_FISHING_BEHAVIOR_CONFIG: FishingBehaviorConfig = {
  minNibbles: 1,
  maxNibbles: 3,
  nibbleIntervalMinMs: 1500,
  nibbleIntervalMaxMs: 2600,
  shadowDelayMinMs: 2500,
  shadowDelayMaxMs: 5000,
  retreatDistancePx: 80,
  dashSpeedFactor: 1.4,
  enableFakeout: true,
};

export function rollFishingSequence(
  rng: () => number,
  shadowDelayMs: number,
  nibbleCount: number,
  behavior?: Partial<FishingBehaviorConfig>,
  archetype: FishArchetype = 'steady',
) {
  const minPause = behavior?.nibbleIntervalMinMs ?? 2000;
  const maxPause = behavior?.nibbleIntervalMaxMs ?? 5000;
  const speed = behavior?.dashSpeedFactor ?? 1.0;
  const approachMs =
    nibbleCount === 0
      ? Math.max(600, Math.round(FISHING_APPROACH_MS / Math.max(1, speed)))
      : FISHING_APPROACH_MS;
  const nibbleOffsetsMs: number[] = [];
  const nibbleOrbitTurns: number[] = [];
  const fakeoutIndices: number[] = [];
  const archDef = FISH_ARCHETYPE_REGISTRY[archetype] ?? FISH_ARCHETYPE_REGISTRY.steady;
  const allowFakeout = (behavior?.enableFakeout ?? true) && archDef.fakeoutChance > 0 && nibbleCount >= 2;

  let nextNibbleMs = shadowDelayMs + approachMs;
  for (let i = 0; i < nibbleCount; i++) {
    nibbleOffsetsMs.push(nextNibbleMs);
    const pauseMs = minPause + Math.floor(rng() * Math.max(1, maxPause - minPause + 1));
    // At least one full lap, then stop at a random angle in either direction.
    const turns = 1 + rng();
    nibbleOrbitTurns.push((rng() < 0.5 ? -1 : 1) * turns);
    if (allowFakeout && i > 0 && i === nibbleCount - 1 && fakeoutIndices.length === 0) {
      fakeoutIndices.push(i);
    }
    nextNibbleMs += FISHING_NIBBLE_DURATION_MS + pauseMs;
  }
  return { nibbleOffsetsMs, nibbleOrbitTurns, fakeoutIndices, biteInMs: nextNibbleMs };
}

/**
 * Computes effective retreat stalking distance scaled dynamically by fish shadow length
 * so colossal shadows (300px-5000px) stalk naturally further out in the water instead of
 * jamming their nose onto dry land or the pier deck.
 */
export function effectiveShadowRetreatDistance(baseRetreatPx: number, shadowLengthPx: number): number {
  const sizeOffset = Math.max(0, (shadowLengthPx - 90) * 0.36);
  return Math.round(Math.min(620, Math.max(48, baseRetreatPx + sizeOffset)));
}

/**
 * Computes and clamps a Power Cast (Giữ Space) landing coordinate inside valid water bounds.
 * `powerRatio` in [0, 1]: 0 = near quick-cast (clears boat bow on ocean), 1 = rod's full `castRangePx`.
 */
export function computePowerCastTarget(params: {
  isOcean: boolean;
  selfX: number;
  selfY: number;
  powerRatio?: number;
  maxRangePx?: number;
  boatId?: string | null;
}): { waterX: number; waterY: number; facingDir: number; distancePx: number } {
  const { isOcean, selfX, selfY } = params;
  const boatClearance = isOcean ? boatCastClearancePx(params.boatId) : null;
  const minDist = boatClearance ? boatClearance.minDistPx : MIN_POWER_CAST_DISTANCE_PX;
  const quickDist = boatClearance ? boatClearance.quickDistPx : DEFAULT_QUICK_CAST_DISTANCE_PX;
  const baseMaxRange = (params.maxRangePx ?? 140) + (boatClearance?.maxRangeBonusPx ?? 0);
  const maxRange = Math.max(
    boatClearance ? minDist + 48 : MIN_POWER_CAST_DISTANCE_PX,
    Math.min(360, baseMaxRange),
  );
  const clampedRatio =
    params.powerRatio === undefined || Number.isNaN(params.powerRatio)
      ? 0
      : Math.max(0, Math.min(1, params.powerRatio));
  const desiredDist =
    clampedRatio <= 0.02
      ? Math.min(quickDist, maxRange)
      : Math.round(minDist + clampedRatio * (maxRange - minDist));

  let facingDir = 1;
  let dirX = -1;
  let dirY = 0;

  if (isOcean) {
    facingDir = selfX < minDist + 52 ? 2 : 1;
    dirX = facingDir === 2 ? 1 : -1;
    dirY = selfY > 950 ? -0.22 : 0.16;
  } else if (selfY >= 910) {
    facingDir = 0;
    dirX = 0;
    dirY = 1;
  } else if (selfX > 1248) {
    facingDir = 2;
    dirX = 1;
    dirY = 0.18;
  } else {
    facingDir = 1;
    dirX = -1;
    dirY = 0.18;
  }

  const norm = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / norm;
  const uy = dirY / norm;

  const isValidWaterPoint = (wx: number, wy: number): boolean => {
    if (isOcean) {
      if (wx < 40 || wx > OCEAN_WIDTH - 40 || wy < 40 || wy > OCEAN_HEIGHT - 40) return false;
      for (const b of OCEAN_BLOCKERS) {
        if (pointInRect(wx, wy, b)) return false;
      }
      return true;
    }
    if (wx < 24 || wx > MAP_WIDTH - 24 || wy < 24 || wy > MAP_HEIGHT - 24) return false;
    if (pointInRect(wx, wy, PIER)) return false;
    return WATER.some((rect: Rect) => pointInRect(wx, wy, rect));
  };

  // On ocean, prefer clearing the boat bow in primary direction, then opposite side if blocked by shoreline/pier.
  const preferredMinSweep = boatClearance ? Math.max(48, minDist - 18) : 36;
  for (let d = desiredDist; d >= preferredMinSweep; d -= 6) {
    const wx = Math.round(selfX + ux * d);
    const wy = Math.round(selfY + uy * d);
    if (isValidWaterPoint(wx, wy)) {
      return { waterX: wx, waterY: wy, facingDir, distancePx: d };
    }
  }

  if (isOcean) {
    const altFacing = facingDir === 2 ? 1 : 2;
    const altUx = -ux;
    for (let d = desiredDist; d >= preferredMinSweep; d -= 6) {
      const wx = Math.round(selfX + altUx * d);
      const wy = Math.round(selfY + uy * d);
      if (isValidWaterPoint(wx, wy)) {
        return { waterX: wx, waterY: wy, facingDir: altFacing, distancePx: d };
      }
    }
    for (let d = preferredMinSweep - 6; d >= 48; d -= 6) {
      const wx = Math.round(selfX + ux * d);
      const wy = Math.round(selfY + uy * d);
      if (isValidWaterPoint(wx, wy)) {
        return { waterX: wx, waterY: wy, facingDir, distancePx: d };
      }
    }
  }

  const fallbackDist = boatClearance ? minDist : 48;
  const fallbackX = Math.round(selfX + ux * fallbackDist);
  const fallbackY = Math.round(selfY + uy * fallbackDist);
  return { waterX: fallbackX, waterY: fallbackY, facingDir, distancePx: fallbackDist };
}

// ============================================================================
// Deterministic Server-Authoritative Tension Bar Minigame Engine
// ============================================================================

export interface TensionPhaseSegment {
  startMs: number;
  endMs: number;
  state: 'calm' | 'surge';
  intensity: number; // multiplier on tension spike when surging
}

export interface TensionFightPlan {
  seed: number;
  requiresMinigame: boolean;
  fishRarity: FishSpecies['rarity'];
  fishRank: number;
  rodTier: number;
  isUnderpoweredRod: boolean;
  initialProgress: number;
  maxDurationMs: number;
  reelGainPerSec: number; // % progress gained per second while holding Space
  passiveSlipPerSec: number; // % progress lost per second when releasing Space
  calmTensionRatePerSec: number; // % tension added per second while holding in 'calm'
  surgeTensionRatePerSec: number; // % tension added per second while holding in 'surge'
  coolRatePerSec: number; // % tension cooled per second while releasing Space
  segments: TensionPhaseSegment[];
}

export interface TensionHoldInterval {
  startMs: number;
  endMs: number;
}

export interface TensionTelemetryPayload {
  holdIntervals: TensionHoldInterval[];
  durationMs: number;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function createTensionFightPlan(params: {
  seed: number;
  fish: FishSpecies;
  rod?: RodConfig;
  isBossEvent?: boolean;
  bossExhaustionStacks?: number;
}): TensionFightPlan {
  const rod = params.rod ?? FISHING_RODS['rod_twig']!;
  const rarityMeta = RARITY_REGISTRY[params.fish.rarity] ?? RARITY_REGISTRY.common;
  const requiresMinigame = Boolean(params.isBossEvent || rarityMeta.requiresTensionMinigame);

  if (!requiresMinigame) {
    return {
      seed: params.seed,
      requiresMinigame: false,
      fishRarity: params.fish.rarity,
      fishRank: rarityMeta.rank,
      rodTier: rod.tier,
      isUnderpoweredRod: false,
      initialProgress: 100,
      maxDurationMs: 4000,
      reelGainPerSec: 100,
      passiveSlipPerSec: 0,
      calmTensionRatePerSec: 0,
      surgeTensionRatePerSec: 0,
      coolRatePerSec: 100,
      segments: [],
    };
  }

  const exhaustionDiscount = Math.min(0.48, Math.max(0, (params.bossExhaustionStacks ?? 0) * 0.08));
  const rawDifficulty =
    (rarityMeta.baseFightDifficulty + (params.isBossEvent ? 0.75 : 0)) * (1 - exhaustionDiscount);
  const tierGap = rarityMeta.rank - rod.tier;
  const isUnderpoweredRod = tierGap >= 2;

  // Power ratio between rod strength and fish difficulty
  const powerRatio = rod.tensionPower / Math.max(0.8, rawDifficulty);
  const clampedPower = Math.max(0.32, Math.min(2.4, powerRatio));

  const reelGainPerSec = Math.round(Math.max(12, Math.min(46, 23 * Math.pow(clampedPower, 0.68))) * 10) / 10;
  const passiveSlipPerSec =
    Math.round(Math.max(2.5, Math.min(11.5, 5.8 / Math.pow(clampedPower, 0.45))) * 10) / 10;
  const calmTensionRatePerSec =
    Math.round(Math.max(6, Math.min(24, 13.5 / Math.pow(clampedPower, 0.5))) * 10) / 10;
  const surgeTensionRatePerSec =
    Math.round(
      Math.max(36, Math.min(135, (64 / Math.pow(clampedPower, 0.65)) * (isUnderpoweredRod ? 1.25 : 1))) * 10,
    ) / 10;
  const coolRatePerSec = Math.round(Math.max(28, Math.min(68, 42 * Math.pow(clampedPower, 0.35))) * 10) / 10;
  const maxDurationMs = Math.round(Math.max(12000, Math.min(26000, 13000 + rarityMeta.rank * 1500)));

  const rng = seededRandom(params.seed);
  const segments: TensionPhaseSegment[] = [];
  let cursorMs = 0;
  // Always start with an initial calm window (900-1400ms) so player can begin reeling smoothly
  let nextState: 'calm' | 'surge' = 'calm';
  while (cursorMs < maxDurationMs) {
    let dur: number;
    if (cursorMs === 0) {
      dur = Math.round(950 + rng() * 450);
    } else if (nextState === 'calm') {
      const baseCalm = Math.max(700, 1550 - rarityMeta.rank * 85);
      dur = Math.round(baseCalm + rng() * 650);
    } else {
      const baseSurge = Math.min(1450, 620 + rarityMeta.rank * 80);
      dur = Math.round(baseSurge + rng() * 480);
    }
    const endMs = Math.min(maxDurationMs, cursorMs + dur);
    segments.push({
      startMs: cursorMs,
      endMs,
      state: nextState,
      intensity: nextState === 'surge' ? Math.round((0.9 + rng() * 0.35) * 100) / 100 : 1,
    });
    cursorMs = endMs;
    nextState = nextState === 'calm' ? 'surge' : 'calm';
  }

  return {
    seed: params.seed,
    requiresMinigame: true,
    fishRarity: params.fish.rarity,
    fishRank: rarityMeta.rank,
    rodTier: rod.tier,
    isUnderpoweredRod,
    initialProgress: 22,
    maxDurationMs,
    reelGainPerSec,
    passiveSlipPerSec,
    calmTensionRatePerSec,
    surgeTensionRatePerSec,
    coolRatePerSec,
    segments,
  };
}

export function getTensionSegmentAt(plan: TensionFightPlan, elapsedMs: number): TensionPhaseSegment {
  for (const seg of plan.segments) {
    if (elapsedMs >= seg.startMs && elapsedMs < seg.endMs) return seg;
  }
  return (
    plan.segments[plan.segments.length - 1] ?? {
      startMs: 0,
      endMs: plan.maxDurationMs,
      state: 'calm',
      intensity: 1,
    }
  );
}

export function stepTensionState(
  plan: TensionFightPlan,
  current: { progress: number; tension: number; elapsedMs: number },
  dtMs: number,
  holding: boolean,
): {
  progress: number;
  tension: number;
  elapsedMs: number;
  segmentState: 'calm' | 'surge';
  outcome: 'ongoing' | 'caught' | 'line_snapped' | 'escaped' | 'timeout';
} {
  const nextElapsed = current.elapsedMs + dtMs;
  const seg = getTensionSegmentAt(plan, current.elapsedMs);
  const dtSec = dtMs / 1000;

  let progress = current.progress;
  let tension = current.tension;

  if (holding) {
    const surgeDrag = seg.state === 'surge' ? 0.42 : 1.0;
    progress += plan.reelGainPerSec * surgeDrag * dtSec;
    const tRate =
      seg.state === 'surge' ? plan.surgeTensionRatePerSec * seg.intensity : plan.calmTensionRatePerSec;
    tension += tRate * dtSec;
  } else {
    progress -= plan.passiveSlipPerSec * (seg.state === 'surge' ? 1.25 : 0.85) * dtSec;
    tension = Math.max(0, tension - plan.coolRatePerSec * dtSec);
  }

  if (tension >= 100) {
    return {
      progress: Math.max(0, Math.min(100, progress)),
      tension: 100,
      elapsedMs: nextElapsed,
      segmentState: seg.state,
      outcome: 'line_snapped',
    };
  }
  if (progress >= 100) {
    return {
      progress: 100,
      tension: Math.max(0, Math.min(100, tension)),
      elapsedMs: nextElapsed,
      segmentState: seg.state,
      outcome: 'caught',
    };
  }
  if (progress <= 0) {
    return {
      progress: 0,
      tension: Math.max(0, tension),
      elapsedMs: nextElapsed,
      segmentState: seg.state,
      outcome: 'escaped',
    };
  }
  if (nextElapsed >= plan.maxDurationMs) {
    return {
      progress: Math.max(0, progress),
      tension: Math.max(0, tension),
      elapsedMs: nextElapsed,
      segmentState: seg.state,
      outcome: 'timeout',
    };
  }

  return {
    progress,
    tension,
    elapsedMs: nextElapsed,
    segmentState: seg.state,
    outcome: 'ongoing',
  };
}

/**
 * Replays client hold intervals deterministically at 20ms fixed ticks on the server
 * to verify skill-based victory without trusting client boolean claims.
 */
export function simulateTensionFight(
  plan: TensionFightPlan,
  telemetry: TensionTelemetryPayload,
): {
  outcome: 'caught' | 'line_snapped' | 'escaped' | 'timeout';
  finalProgress: number;
  peakTension: number;
  simulatedMs: number;
} {
  if (!plan.requiresMinigame) {
    return { outcome: 'caught', finalProgress: 100, peakTension: 0, simulatedMs: 0 };
  }
  const intervals = (telemetry.holdIntervals ?? [])
    .filter(
      (iv) =>
        Number.isFinite(iv.startMs) &&
        Number.isFinite(iv.endMs) &&
        iv.endMs > iv.startMs &&
        iv.startMs >= 0 &&
        iv.startMs <= plan.maxDurationMs + 1000,
    )
    .slice(0, 240);

  const limitMs = Math.min(plan.maxDurationMs, Math.max(200, Math.ceil(telemetry.durationMs || 0)));
  const tickMs = 20;
  let state = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
  let peakTension = 0;

  while (state.elapsedMs < limitMs) {
    const mid = state.elapsedMs + tickMs * 0.5;
    let holding = false;
    for (let i = 0; i < intervals.length; i++) {
      const iv = intervals[i]!;
      if (mid >= iv.startMs && mid <= iv.endMs) {
        holding = true;
        break;
      }
    }
    const step = stepTensionState(plan, state, tickMs, holding);
    state = { progress: step.progress, tension: step.tension, elapsedMs: step.elapsedMs };
    if (step.tension > peakTension) peakTension = step.tension;
    if (step.outcome !== 'ongoing') {
      return {
        outcome: step.outcome,
        finalProgress: step.progress,
        peakTension,
        simulatedMs: step.elapsedMs,
      };
    }
  }

  return {
    outcome: state.progress >= 99.5 ? 'caught' : 'timeout',
    finalProgress: state.progress,
    peakTension,
    simulatedMs: state.elapsedMs,
  };
}

/**
 * Generates a valid skill-based hold telemetry trace for automated unit/E2E tests:
 * holds during 'calm' while tension < 78%, releases during 'surge' or high tension.
 */
export function autoSolveTensionPlan(plan: TensionFightPlan): TensionTelemetryPayload {
  if (!plan.requiresMinigame) return { holdIntervals: [], durationMs: 100 };
  const tickMs = 20;
  let state = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
  const holdIntervals: TensionHoldInterval[] = [];
  let holdStart: number | null = null;

  while (state.elapsedMs < plan.maxDurationMs) {
    const seg = getTensionSegmentAt(plan, state.elapsedMs);
    const shouldHold = seg.state === 'calm' ? state.tension < 82 : state.tension < 34 && state.progress < 18;

    if (shouldHold && holdStart === null) {
      holdStart = state.elapsedMs;
    } else if (!shouldHold && holdStart !== null) {
      holdIntervals.push({ startMs: holdStart, endMs: state.elapsedMs });
      holdStart = null;
    }

    const step = stepTensionState(plan, state, tickMs, shouldHold);
    state = { progress: step.progress, tension: step.tension, elapsedMs: step.elapsedMs };
    if (step.outcome !== 'ongoing') {
      if (holdStart !== null) {
        holdIntervals.push({ startMs: holdStart, endMs: state.elapsedMs });
      }
      return { holdIntervals, durationMs: state.elapsedMs };
    }
  }
  if (holdStart !== null) {
    holdIntervals.push({ startMs: holdStart, endMs: state.elapsedMs });
  }
  return { holdIntervals, durationMs: state.elapsedMs };
}

/** How often one of the river's fighters strays up to the town pier. Better rods do not change it. */
export const POND_STRONG_CHANCE = 0.06;
/** Epic freshwater fish: strong enough to put up a fight, never beyond the first rod. */
export const pondStrongFish = (): FishSpecies[] =>
  FISH.filter((species) => species.habitat === 'freshwater' && species.rarity === 'epic');

/** Location is resolved by the server; better rods never unlock river fish at the town pond. */
export function fishingGround(zone: OceanZoneId | 'town_pond') {
  const deep = zone === 'abyssal_trench';
  const fish = FISH.filter((species) =>
    zone === 'town_pond'
      ? species.habitat === 'freshwater' && species.rarity === 'common'
      : species.rarity !== 'common' &&
        (deep
          ? species.habitat === 'freshwater' || species.habitat === 'mythic' || species.habitat === 'ocean'
          : species.habitat === 'freshwater' && ['rare', 'epic'].includes(species.rarity)),
  );
  const bonus = deep ? 2.5 : zone === 'open_sea' ? 1.5 : zone === 'coral_reef' ? 1 : 0;
  return { fish, bonus };
}
