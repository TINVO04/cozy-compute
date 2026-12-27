import {
  BOATS,
  boatPerkLabel,
  CAFE_INGREDIENTS,
  FISHING_RODS,
  getTensionSegmentAt,
  stepTensionState,
  type FishArchetype,
  type FishingConditions,
  type FishingBehaviorConfig,
  type FishShadowTier,
  type RodConfig,
  type ShadowTierInfo,
  type ShadowTierOverride,
  type TensionFightPlan,
  type TensionTelemetryPayload,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Coffee, Package, Star } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, num, type Me } from '../lib/api';
import { triggerHaptic, useDevice } from '../lib/device';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { qk, useRefreshEconomy } from '../lib/queries';
import { Button, CoinIcon } from '../ui/primitives';
import { coffeeIcon } from '../art/items';
import { getTownSelfPosition, townFishingController } from '../game/scenes';
import { net } from '../game/net';
import { acceptWorldWeather } from '../game/weather-sync';
import { useFishArt } from '../lib/use-fish-art';
import {
  FishingBar,
  FishingFight,
  FishingMainButton,
  FishingResultCard,
  FishingShortcuts,
  type CatchResult,
} from './fishing-ui';

function rewardToast(coin: number, fame: number, title: string, tired?: boolean) {
  useUi.getState().toast({
    kind: 'reward',
    title,
    body: `+${num(coin)} Xu${fame ? ` · +${fame} Danh tiếng` : ''}${tired ? ' · Đã đạt giới hạn mềm hàng ngày, phần thưởng giảm' : ''}`,
  });
}

function errorToast(err: unknown) {
  useUi
    .getState()
    .toast({ kind: 'error', title: err instanceof ApiError ? err.message : 'Đã có lỗi xảy ra' });
  play('error');
}

function Reward({ coin, fame, tone = 'light' }: { coin: number; fame: number; tone?: 'light' | 'dark' }) {
  return (
    <div className="row" style={{ justifyContent: 'center', gap: 16, fontSize: 18, fontWeight: 700 }}>
      <span className="row" style={{ gap: 6, color: tone === 'dark' ? '#fde047' : undefined }}>
        <CoinIcon size={18} /> +{coin}
      </span>
      {fame ? (
        <span className="row" style={{ gap: 6, color: tone === 'dark' ? '#fb923c' : 'var(--reward)' }}>
          <Star size={18} /> +{fame}
        </span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- fishing

type FishPhase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'resolving' }
  | {
      kind: 'waiting';
      equippedBoatId?: string | null;
      runId: string;
      nonce: string;
      startedAt: number;
      biteAt: number;
      windowMs: number;
      shadowTier: FishShadowTier;
      customShadow?: ShadowTierOverride | null;
      archetype?: FishArchetype;
      tensionPlan?: TensionFightPlan;
      nibbleCount: number;
      currentNibble: number;
      nibbleTimes: number[];
      equippedRod: RodConfig;
    }
  | {
      kind: 'bite';
      runId: string;
      nonce: string;
      startedAt: number;
      biteAt: number;
      windowMs: number;
      shadowTier: FishShadowTier;
      customShadow?: ShadowTierOverride | null;
      tensionPlan?: TensionFightPlan;
      equippedRod: RodConfig;
      mythicOffer?: {
        eventId: string;
        speciesId: string;
        speciesName: string;
      };
    }
  | {
      kind: 'reeling';
      runId: string;
      nonce: string;
      equippedRod: RodConfig;
      shadowTier: FishShadowTier;
      customShadow?: ShadowTierOverride | null;
      progress: number;
      tensionPlan: TensionFightPlan;
      tensionVal: number;
      /** What the button says: pull, or let the line go slack. */
      pull: boolean;
      isMythicEvent?: boolean;
      mythicEventId?: string;
      mythicSpeciesName?: string;
    }
  | ({ kind: 'result'; shownAt: number } & CatchResult);

const WALK_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export const FISHING_SPACE_TAP_PULSE_MS = 260;

export function isFishingSpaceKey(e: { code?: string; key?: string; keyCode?: number }): boolean {
  return e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar' || e.keyCode === 32;
}

export function computeReelHolding(
  spaceKeyDown: boolean,
  pointerHold: boolean,
  tapPulseUntil: number,
  nowMs: number,
): boolean {
  return spaceKeyDown || pointerHold || nowMs < tapPulseUntil;
}

/** A line this tight has to be let go, and is only worth pulling again once it is this slack. */
const LINE_TIGHT = 72;
const LINE_SLACK = 45;
/** The word changes this much before the fish does, which is what eyes and a finger need. */
const PULL_NOTICE_MS = 200;

/** Whether to pull or let go right now. Doing what it says lands any fish the rod is fit for. */
export function shouldPull(
  plan: TensionFightPlan,
  elapsedMs: number,
  tension: number,
  pulling: boolean,
): boolean {
  if (getTensionSegmentAt(plan, elapsedMs + PULL_NOTICE_MS).state === 'surge') return false;
  return tension < (pulling ? LINE_TIGHT : LINE_SLACK);
}

/** Two tiers short still lands the fish by following the button; three hardly ever does. */
export const isHopelessRod = (plan: TensionFightPlan): boolean => plan.fishRank - plan.rodTier >= 3;

/** Space may go on to the next throw, but not when it is still being hammered from the last fight. */
export function isFreshPress(nowMs: number, shownAt: number, lastPressAt: number): boolean {
  return nowMs - shownAt >= 600 && nowMs - lastPressAt >= 450;
}

export function appendReelHoldTick(
  intervals: Array<{ startMs: number; endMs: number }>,
  elapsedMs: number,
  tickMs: number,
  holding: boolean,
): void {
  if (!holding) return;
  const prevIv = intervals[intervals.length - 1];
  if (prevIv && prevIv.endMs === elapsedMs) {
    prevIv.endMs = elapsedMs + tickMs;
  } else {
    intervals.push({ startMs: elapsedMs, endMs: elapsedMs + tickMs });
  }
}

export function blurDistractingFocusForFishing(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): boolean {
  if (!doc) return false;
  const el = doc.activeElement;
  if (!el || typeof (el as HTMLElement).blur !== 'function') return false;
  const isButton =
    typeof el.matches === 'function' ? el.matches('button, [role="button"]') : el.tagName === 'BUTTON';
  if (isButton) {
    (el as HTMLElement).blur();
    return true;
  }
  if (el.id === 'chat-input') {
    const val =
      'value' in el && typeof (el as HTMLInputElement).value === 'string'
        ? (el as HTMLInputElement).value
        : '';
    if (val.trim().length === 0) {
      (el as HTMLElement).blur();
      return true;
    }
  }
  return false;
}

export function FishingActivity() {
  useFishArt();
  const close = useUi((s) => s.setActivity);
  const setPanel = useUi((s) => s.setPanel);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const refresh = useRefreshEconomy();
  const [phase, setPhaseState] = useState<FishPhase>({ kind: 'idle' });
  const [castConditions, setCastConditions] = useState<FishingConditions | null>(null);
  const [aimPower, setAimPower] = useState<number | null>(null);
  const [holdingReelUi, setHoldingReelUi] = useState<boolean>(false);

  const isChargingCastRef = useRef<boolean>(false);
  const castHoldStartRef = useRef<number>(0);
  const aimPowerRef = useRef<number>(0);
  const chargeRafRef = useRef<number | null>(null);

  const spaceKeyDownRef = useRef<boolean>(false);
  const pointerHoldRef = useRef<boolean>(false);
  const tapPulseUntilRef = useRef<number>(0);
  const holdingReelUiRef = useRef<boolean>(false);
  const holdIntervalsRef = useRef<Array<{ startMs: number; endMs: number }>>([]);
  const progressBarFillRef = useRef<HTMLDivElement>(null);
  const progressLabelRef = useRef<HTMLSpanElement>(null);
  const progressFishRef = useRef<HTMLSpanElement>(null);
  const tensionBarFillRef = useRef<HTMLDivElement>(null);
  const lastSpaceAtRef = useRef<number>(0);

  const syncHoldingReelUi = useCallback((holding: boolean) => {
    if (holdingReelUiRef.current !== holding) {
      holdingReelUiRef.current = holding;
      setHoldingReelUi(holding);
    }
  }, []);

  const resetReelInputs = useCallback(() => {
    spaceKeyDownRef.current = false;
    pointerHoldRef.current = false;
    tapPulseUntilRef.current = 0;
    syncHoldingReelUi(false);
  }, [syncHoldingReelUi]);

  const applyTensionMeterDom = useCallback((progress: number, tension: number) => {
    const clampedProg = Math.min(100, Math.max(0, progress));
    const clampedTens = Math.min(100, Math.max(0, tension));

    if (progressBarFillRef.current) {
      progressBarFillRef.current.style.transform = `scaleX(${clampedProg / 100})`;
    }
    if (progressLabelRef.current) {
      progressLabelRef.current.textContent = `Thu dây: ${Math.round(clampedProg)}%`;
    }
    if (progressFishRef.current) progressFishRef.current.style.left = `${clampedProg}%`;
    if (tensionBarFillRef.current) {
      tensionBarFillRef.current.style.transform = `scaleX(${clampedTens / 100})`;
      tensionBarFillRef.current.dataset.heat =
        clampedTens >= LINE_TIGHT ? 'hot' : clampedTens >= LINE_SLACK ? 'warm' : 'cool';
    }
  }, []);
  const finishCatchRef = useRef<
    (
      p: {
        runId: string;
        nonce: string;
        equippedRod: RodConfig;
        shadowTier: FishShadowTier;
        customShadow?: ShadowTierOverride | null;
        tensionPlan?: TensionFightPlan;
      },
      tensionTelemetry?: TensionTelemetryPayload,
    ) => Promise<void>
  >(async () => {});

  const { data: forecast } = useQuery({
    queryKey: ['fishing-conditions'],
    queryFn: () => api<FishingConditions>('/activities/fishing/conditions'),
    refetchInterval: 30_000,
    retry: false,
  });
  const shadowTiersQuery = useQuery({
    queryKey: ['fishing-shadow-tiers'],
    queryFn: () => api<Record<FishShadowTier, ShadowTierInfo>>('/activities/fishing/shadow-tiers'),
    staleTime: 60_000,
  });
  useEffect(() => {
    if (shadowTiersQuery.data) {
      useUi.getState().setShadowTierConfig(shadowTiersQuery.data);
    }
  }, [shadowTiersQuery.data]);
  const conditions = phase.kind === 'idle' ? forecast : castConditions;
  const qc = useQueryClient();
  const { data: me } = useQuery<Me>({ queryKey: qk.me, queryFn: () => api<Me>('/me') });
  const phaseRef = useRef(phase);
  // Lock transitions immediately, including rapid inputs before React renders.
  const setPhase = useCallback((next: FishPhase | ((prev: FishPhase) => FishPhase)) => {
    const value = typeof next === 'function' ? next(phaseRef.current) : next;
    phaseRef.current = value;
    setPhaseState(value);
  }, []);
  const mounted = useRef(true);
  // The panel would cover the angler, so it waits until the catch or the loss has been acted out.
  const showResult = useCallback(
    (result: CatchResult) => {
      setPhase({ kind: 'resolving' });
      const wait = useUi.getState().reducedMotion ? 0 : result.good ? 1100 : 900;
      window.setTimeout(() => {
        if (mounted.current && phaseRef.current.kind === 'resolving')
          setPhase({ ...result, kind: 'result', shownAt: performance.now() });
      }, wait);
    },
    [setPhase],
  );

  const cancelCastCharge = useCallback(() => {
    if (chargeRafRef.current !== null) {
      cancelAnimationFrame(chargeRafRef.current);
      chargeRafRef.current = null;
    }
    isChargingCastRef.current = false;
    aimPowerRef.current = 0;
    setAimPower(null);
    townFishingController?.clearPowerCastAim();
  }, []);

  // On entering fishing activity (approaching lake and pressing E):
  // 1. If character is holding anything (e.g. heldFish), put it away immediately
  // 2. Character equips and holds their fishing rod in ready stance facing the water
  useEffect(() => {
    mounted.current = true;
    if (me?.appearance.heldFish) {
      void api('/backpack/fish/unhold', { method: 'POST' }).catch(() => undefined);
      qc.setQueryData(qk.me, (old: Me | undefined) =>
        old ? { ...old, appearance: { ...old.appearance, heldFish: null } } : old,
      );
      (
        townFishingController?.getScene() as unknown as {
          setSelfHeldFish?: (h: null) => void;
        }
      )?.setSelfHeldFish?.(null);
    }

    const equippedRod = FISHING_RODS[me?.appearance.rod ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;
    const selfPos = getTownSelfPosition();
    townFishingController?.holdRodReady({
      selfX: selfPos.x,
      selfY: selfPos.y,
      equippedRod,
      boatId: me?.appearance.boat ?? null,
      skinIndex: me?.appearance.skin,
    });

    return () => {
      mounted.current = false;
      cancelCastCharge();
      spaceKeyDownRef.current = false;
      pointerHoldRef.current = false;
      tapPulseUntilRef.current = 0;
      holdingReelUiRef.current = false;
      townFishingController?.cleanup();
      net.send('fishing:stop', {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for roaming Cá Thần biting our bobber in real time!
  useEffect(() => {
    const unsub = net.onRoomMessage<{
      eventId: string;
      speciesId: string;
      speciesName: string;
      windowMs?: number;
    }>('fishing:mythic_bite', (msg) => {
      const cur = phaseRef.current;
      if (cur.kind !== 'waiting' || !msg?.eventId) return;
      townFishingController?.triggerBite();
      setPhase({
        kind: 'bite',
        runId: cur.runId,
        nonce: cur.nonce,
        startedAt: cur.startedAt,
        biteAt: Date.now(),
        windowMs: msg.windowMs ?? 2200,
        shadowTier: cur.shadowTier,
        customShadow: cur.customShadow,
        tensionPlan: cur.tensionPlan,
        equippedRod: cur.equippedRod,
        mythicOffer: {
          eventId: msg.eventId,
          speciesId: msg.speciesId,
          speciesName: msg.speciesName,
        },
      });
    });
    return () => unsub();
  }, [setPhase]);

  // Return to ready stance holding fishing rod (e.g. after catch, pressing Enter)
  const returnToRodReady = useCallback(() => {
    cancelCastCharge();
    resetReelInputs();
    net.send('fishing:stop', {});
    if (me?.appearance.heldFish) {
      void api('/backpack/fish/unhold', { method: 'POST' }).catch(() => undefined);
      qc.setQueryData(qk.me, (old: Me | undefined) =>
        old ? { ...old, appearance: { ...old.appearance, heldFish: null } } : old,
      );
      (
        townFishingController?.getScene() as unknown as {
          setSelfHeldFish?: (h: null) => void;
        }
      )?.setSelfHeldFish?.(null);
    }
    const equippedRod = FISHING_RODS[me?.appearance.rod ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;
    const selfPos = getTownSelfPosition();
    townFishingController?.holdRodReady({
      selfX: selfPos.x,
      selfY: selfPos.y,
      equippedRod,
      boatId: me?.appearance.boat ?? null,
      skinIndex: me?.appearance.skin,
    });
    setPhase({ kind: 'idle' });
  }, [
    cancelCastCharge,
    me?.appearance.boat,
    me?.appearance.rod,
    me?.appearance.skin,
    me?.appearance.heldFish,
    qc,
    resetReelInputs,
    setPhase,
  ]);

  const cast = useCallback(
    async (powerRatio = 0) => {
      if (phaseRef.current.kind !== 'idle') return;
      cancelCastCharge();
      const clampedRatio = Math.max(0, Math.min(1, Math.round(powerRatio * 1000) / 1000));
      setPhase({ kind: 'starting' });
      try {
        const r = await api<{
          runId: string;
          nonce: string;
          biteInMs: number;
          reactionWindowMs: number;
          equippedBoatId?: string | null;
          shadowTier?: FishShadowTier;
          customShadow?: ShadowTierOverride | null;
          archetype?: FishArchetype;
          fakeoutIndices?: number[];
          tensionPlan?: TensionFightPlan;
          castTarget?: { waterX: number; waterY: number; facingDir: number; distancePx: number };
          nibbleCount: number;
          nibbleOffsetsMs: number[];
          nibbleOrbitTurns: number[];
          shadowDelayMs: number;
          behavior?: Partial<FishingBehaviorConfig>;
          equippedRod?: RodConfig;
          conditions?: FishingConditions;
        }>('/activities/fishing/start', {
          body: clampedRatio > 0 ? { castPowerRatio: clampedRatio } : {},
        });
        if (!mounted.current) return;
        setCastConditions(r.conditions ?? null);
        if (r.conditions) acceptWorldWeather(r.conditions.weather);

        const now = Date.now();
        const biteAt = now + r.biteInMs;
        const { nibbleCount, shadowDelayMs, nibbleOrbitTurns } = r;
        const nibbleTimes = r.nibbleOffsetsMs.map((offsetMs) => now + offsetMs);

        const equippedRod = r.equippedRod ?? FISHING_RODS['rod_twig']!;
        const shadowTier = r.shadowTier ?? 1;
        const customShadow = r.customShadow ?? null;

        // Start In-World Visuals on Town Lake / Ocean River
        const selfPos = getTownSelfPosition();
        const waterX = r.castTarget?.waterX;
        const waterY = r.castTarget?.waterY;
        const facingDir = r.castTarget?.facingDir ?? townFishingController?.getFacingDir();

        // Broadcast casting (with exact custom shadow, archetype & landing spot) to all nearby peers
        net.send('fishing:cast', {
          selfX: selfPos.x,
          selfY: selfPos.y,
          waterX,
          waterY,
          facingDir,
          castPowerRatio: clampedRatio,
          shadowTier,
          customShadow,
          archetype: r.archetype,
          fakeoutIndices: r.fakeoutIndices,
          biteInMs: r.biteInMs,
          shadowDelayMs,
          equippedRodId: equippedRod.id,
          nibbleCount,
          nibbleOffsetsMs: r.nibbleOffsetsMs,
          nibbleOrbitTurns,
        });

        townFishingController?.startCast({
          selfX: selfPos.x,
          selfY: selfPos.y,
          waterX,
          waterY,
          facingDir,
          castPowerRatio: clampedRatio,
          boatId: me?.appearance.boat ?? null,
          skinIndex: me?.appearance.skin,
          shadowTier,
          customShadow,
          archetype: r.archetype,
          fakeoutIndices: r.fakeoutIndices,
          nibbleCount,
          nibbleTimes,
          nibbleOrbitTurns,
          biteInMs: r.biteInMs,
          shadowDelayMs,
          behavior: r.behavior,
          equippedRod,
          onNibble: (idx) => {
            net.send('fishing:nibble', { nibbleIndex: idx });
            setPhase((prev) => (prev.kind === 'waiting' ? { ...prev, currentNibble: idx + 1 } : prev));
          },
          onBite: () => {
            net.send('fishing:bite', {});
            setPhase((prev) => {
              if (prev.kind !== 'waiting') return prev;
              return {
                kind: 'bite',
                runId: prev.runId,
                nonce: prev.nonce,
                startedAt: prev.startedAt,
                biteAt: prev.biteAt,
                windowMs: prev.windowMs,
                shadowTier: prev.shadowTier,
                customShadow: prev.customShadow,
                tensionPlan: prev.tensionPlan,
                equippedRod: prev.equippedRod,
              };
            });
          },
        });

        setPhase({
          kind: 'waiting',
          equippedBoatId: r.equippedBoatId,
          runId: r.runId,
          nonce: r.nonce,
          startedAt: now,
          biteAt,
          windowMs: r.reactionWindowMs,
          shadowTier,
          customShadow,
          archetype: r.archetype,
          tensionPlan: r.tensionPlan,
          nibbleCount,
          currentNibble: 0,
          nibbleTimes,
          equippedRod,
        });
      } catch (err) {
        if (!mounted.current) return;
        errorToast(err);
        townFishingController?.cleanup();
        close(null);
      }
    },
    [cancelCastCharge, close, me?.appearance.boat, me?.appearance.skin, setPhase],
  );

  const startCastCharge = useCallback(() => {
    if (phaseRef.current.kind !== 'idle' || isChargingCastRef.current) return;
    isChargingCastRef.current = true;
    castHoldStartRef.current = performance.now();
    aimPowerRef.current = 0;

    const equippedRod = FISHING_RODS[me?.appearance.rod ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;
    let lastUiRatio = -1;
    const tickAim = () => {
      if (!isChargingCastRef.current || phaseRef.current.kind !== 'idle') return;
      const heldMs = performance.now() - castHoldStartRef.current;
      if (heldMs >= 180) {
        const cycle = ((heldMs - 180) % 2200) / 1100;
        const ratio = cycle <= 1 ? cycle : 2 - cycle;
        aimPowerRef.current = ratio;
        townFishingController?.updatePowerCastAim(ratio, equippedRod);
        const q = Math.round(ratio * 50) / 50;
        if (q !== lastUiRatio) {
          lastUiRatio = q;
          setAimPower(q);
        }
      }
      chargeRafRef.current = requestAnimationFrame(tickAim);
    };
    chargeRafRef.current = requestAnimationFrame(tickAim);
  }, [me?.appearance.rod]);

  const releaseCastCharge = useCallback(() => {
    if (!isChargingCastRef.current) return;
    const heldMs = performance.now() - castHoldStartRef.current;
    const ratio = heldMs >= 180 ? aimPowerRef.current : 0;
    cancelCastCharge();
    if (phaseRef.current.kind === 'idle') {
      void cast(ratio);
    }
  }, [cancelCastCharge, cast]);

  // Complete catch API
  const finishCatch = useCallback(
    async (
      p: {
        runId: string;
        nonce: string;
        equippedRod: RodConfig;
        shadowTier: FishShadowTier;
        customShadow?: ShadowTierOverride | null;
        tensionPlan?: TensionFightPlan;
      },
      tensionTelemetry?: TensionTelemetryPayload,
    ) => {
      const curKind = phaseRef.current.kind;
      if (curKind !== 'reeling' && curKind !== 'waiting' && curKind !== 'bite') return;
      resetReelInputs();
      setPhase({ kind: 'resolving' });
      try {
        const r = await api<{
          outcome: string;
          message?: string;
          fish?: { id: string; name: string; rarity: string; description?: string };
          coin?: number;
          fame?: number;
          tired?: boolean;
          sizeCm?: number;
          weightKg?: number;
          sizeCategory?: 'small' | 'standard' | 'large' | 'giant';
          shadowTier?: FishShadowTier;
          customShadow?: ShadowTierOverride | null;
          isFirstCatch?: boolean;
          isRecord?: boolean;
          isMythicBoss?: boolean;
          isMythicEvent?: boolean;
        }>('/activities/fishing/complete', {
          body: tensionTelemetry
            ? { runId: p.runId, nonce: p.nonce, tensionTelemetry }
            : { runId: p.runId, nonce: p.nonce },
        });
        if (!mounted.current) return;

        if (r.outcome === 'caught' && r.fish) {
          townFishingController?.catchSuccess(r.fish.id);

          const caughtFish = {
            speciesId: r.fish.id,
            sizeCm: r.sizeCm ?? 50,
          };

          // Character holds the fish in hands
          qc.setQueryData(qk.me, (old: Me | undefined) =>
            old
              ? {
                  ...old,
                  appearance: {
                    ...old.appearance,
                    heldFish: caughtFish,
                  },
                }
              : old,
          );
          (
            townFishingController?.getScene() as unknown as {
              setSelfHeldFish?: (h: typeof caughtFish) => void;
              saySelf?: (t: string) => void;
            }
          )?.setSelfHeldFish?.(caughtFish);

          // Character announces catch in speech bubble and town chat
          const announce =
            r.isMythicBoss || r.isMythicEvent
              ? `👑 Tôi vừa khuất phục Cá Thần ${r.fish.name} dài ${r.sizeCm} cm!`
              : `Tôi đã câu được ${r.fish.name} với độ dài ${r.sizeCm} cm!`;
          (
            townFishingController?.getScene() as unknown as {
              saySelf?: (t: string) => void;
            }
          )?.saySelf?.(announce);
          net.send('chat', { text: announce });

          showResult({
            good: true,
            title: r.fish.name,
            // The line about the species is worth reading once.
            body: r.isFirstCatch ? r.fish.description : undefined,
            rarity: r.fish.rarity,
            coin: r.coin,
            fame: r.fame,
            tired: r.tired,
            fishId: r.fish.id,
            sizeCm: r.sizeCm,
            weightKg: r.weightKg,
            sizeCategory: r.sizeCategory,
            isFirstCatch: r.isFirstCatch,
            isRecord: r.isRecord,
          });
          net.send('fishing:stop', {});
          refresh();
        } else if (r.outcome === 'too_early') {
          // Winding in before a bite is a choice, not a loss.
          returnToRodReady();
        } else {
          townFishingController?.catchFailed();
          net.send('fishing:stop', {});
          play('error');
          const weakRod = Boolean(p.tensionPlan && isHopelessRod(p.tensionPlan));
          showResult({
            good: false,
            title: r.outcome === 'line_snapped' ? 'Đứt dây rồi' : 'Cá thoát mất rồi',
            body: weakRod
              ? 'Con này quá khoẻ so với cần của bạn.'
              : r.outcome === 'line_snapped'
                ? 'Nút hiện “Thả ra” thì buông tay cho dây chùng lại.'
                : 'Nút hiện “Kéo” thì giữ, hiện “Thả ra” thì buông.',
            weakRod,
          });
        }
      } catch (err) {
        if (!mounted.current) return;
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        errorToast(err);
        setPhase({ kind: 'idle' });
      }
    },
    [refresh, qc, resetReelInputs, returnToRodReady, setPhase, showResult],
  );
  finishCatchRef.current = finishCatch;

  const releaseMythicIfActive = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind === 'reeling' && p.isMythicEvent && p.mythicEventId) {
      void api('/activities/fishing/mythic-release', {
        method: 'POST',
        body: { eventId: p.mythicEventId, reason: 'escaped' },
      }).catch(() => undefined);
    }
  }, []);

  // Hook fish on Bite -> enter reeling phase (or instant catch for cozy common/rare)
  const hookFish = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'bite' && !(p.kind === 'waiting' && Date.now() >= p.biteAt)) return;

    // 1. Roaming Mythic Fish Boss Bite!
    if (p.kind === 'bite' && p.mythicOffer) {
      const offerEventId = p.mythicOffer.eventId;
      play('reel');
      setPhase({ kind: 'starting' });
      void api<{
        runId: string;
        nonce: string;
        event?: { eventId: string };
        speciesId: string;
        speciesName: string;
        shadowTier: FishShadowTier;
        customShadow: ShadowTierOverride;
        tensionPlan: TensionFightPlan;
        equippedRod: RodConfig;
      }>('/activities/fishing/mythic-hook', { method: 'POST', body: {} })
        .then((m) => {
          if (!mounted.current) return;
          // A press held on from the bite is already pulling.
          syncHoldingReelUi(
            computeReelHolding(
              spaceKeyDownRef.current,
              pointerHoldRef.current,
              tapPulseUntilRef.current,
              performance.now(),
            ),
          );
          holdIntervalsRef.current = [];
          townFishingController?.onMashReel(m.tensionPlan.initialProgress);
          setPhase({
            kind: 'reeling',
            runId: m.runId,
            nonce: m.nonce,
            equippedRod: m.equippedRod,
            shadowTier: m.shadowTier,
            customShadow: m.customShadow,
            progress: m.tensionPlan.initialProgress,
            tensionPlan: m.tensionPlan,
            tensionVal: 0,
            pull: true,
            isMythicEvent: true,
            mythicEventId: m.event?.eventId ?? offerEventId,
            mythicSpeciesName: m.speciesName,
          });
        })
        .catch((err) => {
          if (!mounted.current) return;
          errorToast(err);
          returnToRodReady();
        });
      return;
    }

    // 2. Cozy instant catch on Common / Rare fish when server provides tensionPlan
    if (!p.tensionPlan?.requiresMinigame) {
      play('reel');
      townFishingController?.onMashReel(100);
      void finishCatch(p, { holdIntervals: [], durationMs: 80 });
      return;
    }

    // 3. Epic and above put up a fight
    // A press held on from the bite is already pulling.
    syncHoldingReelUi(
      computeReelHolding(
        spaceKeyDownRef.current,
        pointerHoldRef.current,
        tapPulseUntilRef.current,
        performance.now(),
      ),
    );
    holdIntervalsRef.current = [];
    townFishingController?.onMashReel(p.tensionPlan.initialProgress);
    play('reel');
    setPhase({
      kind: 'reeling',
      runId: p.runId,
      nonce: p.nonce,
      equippedRod: p.equippedRod,
      shadowTier: p.shadowTier,
      customShadow: p.customShadow,
      progress: p.tensionPlan.initialProgress,
      tensionPlan: p.tensionPlan,
      tensionVal: 0,
      pull: true,
    });
  }, [finishCatch, returnToRodReady, setPhase, syncHoldingReelUi]);

  // Early pull when waiting (likely too early)
  const pullEarly = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'waiting') return;
    if (Date.now() >= p.biteAt) {
      hookFish();
      return;
    }
    void finishCatch(p);
  }, [finishCatch, hookFish]);

  // Bite timeout if player doesn't react in time
  useEffect(() => {
    if (phase.kind !== 'bite') return;
    const t = window.setTimeout(
      () => {
        const cur = phaseRef.current;
        if (cur.kind === 'bite') {
          if (cur.mythicOffer) {
            // Roaming Cá Thần swam past our bobber; resume waiting for regular fish or next boss pass!
            play('error');
            useUi.getState().toast({
              kind: 'error',
              title: 'Cá Thần bơi mất rồi',
              body: `Giật chậm quá, ${cur.mythicOffer.speciesName} đã sang vùng nước bên cạnh.`,
            });
            returnToRodReady();
            return;
          }
          townFishingController?.catchFailed();
          net.send('fishing:stop', {});
          play('error');
          showResult({
            good: false,
            title: 'Cá thoát mất rồi',
            body: 'Giật chậm quá. Thấy dấu ! trên phao là giật liền.',
          });
        }
      },
      Math.max(0, phase.biteAt + phase.windowMs - Date.now()),
    );
    return () => clearTimeout(t);
  }, [phase, returnToRodReady, showResult]);

  // Blur distracting button or empty chat focus when entering bite/reeling so Space reels reliably.
  useEffect(() => {
    if (phase.kind === 'bite' || phase.kind === 'reeling') {
      blurDistractingFocusForFishing();
    }
  }, [phase.kind]);

  // Populate initial tension bars/labels synchronously on mount via dedicated leaf nodes (no React text corruption).
  const tensionRunId = phase.kind === 'reeling' ? phase.runId : null;
  useLayoutEffect(() => {
    if (!tensionRunId) return;
    const curPhase = phaseRef.current;
    if (curPhase.kind !== 'reeling') return;
    applyTensionMeterDom(curPhase.progress, curPhase.tensionVal);
  }, [tensionRunId, applyTensionMeterDom]);

  // Deterministic 20ms-tick Tension Bar Minigame loop (matches server simulateTensionFight bit-for-bit).
  // Decoupled via finishCatchRef + direct DOM bar transforms so React re-renders NEVER reset `sim`!
  useEffect(() => {
    if (!tensionRunId) return;
    const curPhase = phaseRef.current;
    if (curPhase.kind !== 'reeling') return;
    const plan = curPhase.tensionPlan;
    const runSnapshot = {
      runId: curPhase.runId,
      nonce: curPhase.nonce,
      equippedRod: curPhase.equippedRod,
      shadowTier: curPhase.shadowTier,
      customShadow: curPhase.customShadow,
      tensionPlan: plan,
    };

    holdIntervalsRef.current = [];
    let sim = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
    let lastNow = performance.now();
    let accMs = 0;
    let lastReelFxAt = 0;
    let lastSeg: 'calm' | 'surge' = 'calm';
    let pull = true;
    let shownPull = true;
    let finished = false;

    const timerId = window.setInterval(() => {
      const now = performance.now();
      if (finished || phaseRef.current.kind !== 'reeling') return;
      accMs += Math.min(250, Math.max(0, now - lastNow));
      lastNow = now;

      let stateChanged = false;
      let lastHolding = computeReelHolding(
        spaceKeyDownRef.current,
        pointerHoldRef.current,
        tapPulseUntilRef.current,
        now,
      );

      while (accMs >= 20) {
        accMs -= 20;
        const nextSeg = getTensionSegmentAt(plan, sim.elapsedMs).state;
        // Clear any trailing Space tap-pulse on calm -> surge transition so a prior tap never snaps the line!
        if (nextSeg === 'surge' && lastSeg !== 'surge') {
          tapPulseUntilRef.current = 0;
        }
        lastSeg = nextSeg;
        const holding = computeReelHolding(
          spaceKeyDownRef.current,
          pointerHoldRef.current,
          tapPulseUntilRef.current,
          performance.now(),
        );
        lastHolding = holding;
        appendReelHoldTick(holdIntervalsRef.current, sim.elapsedMs, 20, holding);

        const step = stepTensionState(plan, sim, 20, holding);
        sim = { progress: step.progress, tension: step.tension, elapsedMs: step.elapsedMs };
        pull = shouldPull(plan, sim.elapsedMs, sim.tension, pull);
        stateChanged = true;

        if (holding && now - lastReelFxAt > 150) {
          lastReelFxAt = now;
          townFishingController?.onMashReel(sim.progress);
          play('reel');
        }

        if (step.outcome !== 'ongoing') {
          finished = true;
          clearInterval(timerId);
          resetReelInputs();
          void finishCatchRef.current(runSnapshot, {
            holdIntervals: [...holdIntervalsRef.current],
            durationMs: step.elapsedMs,
          });
          return;
        }
      }

      syncHoldingReelUi(lastHolding);

      if (stateChanged && phaseRef.current.kind === 'reeling') {
        applyTensionMeterDom(sim.progress, sim.tension);

        if (pull !== shownPull) {
          shownPull = pull;
          setPhase((prev) => (prev.kind === 'reeling' ? { ...prev, pull } : prev));
        }
      }
    }, 25);

    return () => clearInterval(timerId);
  }, [tensionRunId, applyTensionMeterDom, resetReelInputs, setPhase, syncHoldingReelUi]);

  const leave = useCallback(() => {
    cancelCastCharge();
    releaseMythicIfActive();
    resetReelInputs();
    townFishingController?.cleanup();
    net.send('fishing:stop', {});
    close(null);
  }, [cancelCastCharge, close, releaseMythicIfActive, resetReelInputs]);

  const castAgain = useCallback(() => {
    returnToRodReady();
    void cast(0);
  }, [cast, returnToRodReady]);

  // One press for everything: draw the rod back, set the hook, wind in.
  const press = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind === 'idle') return startCastCharge();
    if (p.kind !== 'bite' && p.kind !== 'reeling') return;
    pointerHoldRef.current = true;
    if (p.kind === 'bite') hookFish();
    else syncHoldingReelUi(true);
  }, [hookFish, startCastCharge, syncHoldingReelUi]);

  // The pressed thing may be gone by the time the finger lifts, so the lift is heard everywhere.
  useEffect(() => {
    const lift = () => {
      pointerHoldRef.current = false;
      if (isChargingCastRef.current && !spaceKeyDownRef.current) releaseCastCharge();
      syncHoldingReelUi(
        computeReelHolding(spaceKeyDownRef.current, false, tapPulseUntilRef.current, performance.now()),
      );
    };
    const drop = () => {
      if (isChargingCastRef.current && !spaceKeyDownRef.current) cancelCastCharge();
      lift();
    };
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', drop);
    return () => {
      window.removeEventListener('pointerup', lift);
      window.removeEventListener('pointercancel', drop);
    };
  }, [cancelCastCharge, releaseCastCharge, syncHoldingReelUi]);

  // Space / Enter / B / Esc keyboard shortcuts (with Power Cast hold, Tension Bar hold & tap-pulse latch)
  useLayoutEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      if (ui.panel || ui.openModalCount > 0 || document.querySelector('.backdrop')) return;

      const el = document.activeElement;
      const isSpace = isFishingSpaceKey(e);
      const p = phaseRef.current;

      if (el?.matches('input, textarea, select, [contenteditable="true"]')) {
        const isEmptyChatInput =
          el.id === 'chat-input' && el instanceof HTMLInputElement && el.value.trim().length === 0;
        if (isSpace && isEmptyChatInput && (p.kind === 'bite' || p.kind === 'reeling')) {
          el.blur();
        } else {
          return;
        }
      }

      if (isSpace) {
        // A side button reached with Tab still works with Space, except while a fish is on.
        const onSideButton = Boolean(el?.closest('.fishing-inworld-hud button:not(.fish-main)'));
        if (onSideButton && p.kind !== 'bite' && p.kind !== 'reeling') return;

        e.preventDefault();
        if (el instanceof HTMLElement && el.closest('button, a, [role="button"]')) {
          el.blur();
        }

        spaceKeyDownRef.current = true;
        const pressedAt = performance.now();
        const lastPressAt = lastSpaceAtRef.current;
        if (!e.repeat) {
          lastSpaceAtRef.current = pressedAt;
          tapPulseUntilRef.current = Math.max(
            tapPulseUntilRef.current,
            performance.now() + FISHING_SPACE_TAP_PULSE_MS,
          );
        }

        if (p.kind === 'result') {
          if (!e.repeat && isFreshPress(pressedAt, p.shownAt, lastPressAt)) {
            returnToRodReady();
            startCastCharge();
          }
          return;
        }

        // Allow holding or rapidly tapping Space during Tension Bar reeling (even on repeat events)
        if (p.kind === 'reeling') {
          syncHoldingReelUi(true);
          return;
        }

        if (e.repeat) return;

        if (p.kind === 'idle') {
          startCastCharge();
        } else if (p.kind === 'bite' || (p.kind === 'waiting' && Date.now() >= p.biteAt)) {
          hookFish();
        }
        return;
      }

      if (e.repeat) {
        if (e.key === 'Enter') e.preventDefault();
        return;
      }
      if (el?.closest('button, a, [role="button"]') && e.key === 'Enter') return;

      if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (p.kind === 'result') {
          returnToRodReady();
          useUi.getState().toast({
            kind: 'info',
            title: 'Đã cất vào balo (Phím F)',
            body: 'Bạn đã cất cá vào túi đồ.',
          });
        }
        return;
      }

      if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        cancelCastCharge();
        releaseMythicIfActive();
        resetReelInputs();
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        close(null);
        setPanel('backpack');
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (p.kind === 'idle') {
          void cast(0);
        } else if (p.kind === 'result') {
          castAgain();
        } else if (p.kind === 'bite' || (p.kind === 'waiting' && Date.now() >= p.biteAt)) {
          hookFish();
        }
      }

      if (e.key === 'Escape') {
        leave();
      }

      // Walking off puts the rod away, as long as no fish is on its way.
      if ((p.kind === 'idle' || p.kind === 'result') && WALK_KEYS.has(e.code)) leave();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!isFishingSpaceKey(e)) return;
      if (isChargingCastRef.current) {
        e.preventDefault();
        releaseCastCharge();
      }
      // Keep tapPulseUntilRef intact so short (<25ms) taps still apply cleanly on the next 25ms tick.
      spaceKeyDownRef.current = false;
      syncHoldingReelUi(
        computeReelHolding(false, pointerHoldRef.current, tapPulseUntilRef.current, performance.now()),
      );
    };

    const onBlurOrVisibilityChange = () => {
      if (isChargingCastRef.current) cancelCastCharge();
      resetReelInputs();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlurOrVisibilityChange);
    document.addEventListener('visibilitychange', onBlurOrVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlurOrVisibilityChange);
      document.removeEventListener('visibilitychange', onBlurOrVisibilityChange);
    };
  }, [
    cancelCastCharge,
    cast,
    castAgain,
    close,
    hookFish,
    leave,
    releaseCastCharge,
    releaseMythicIfActive,
    resetReelInputs,
    returnToRodReady,
    setPanel,
    startCastCharge,
    syncHoldingReelUi,
  ]);

  useEffect(() => {
    if (phase.kind === 'bite') {
      triggerHaptic([35, 30, 55]);
    }
  }, [phase.kind]);

  const go = (panel: 'tackle' | 'backpack' | 'shop-rods') => {
    leave();
    setPanel(panel);
  };
  const reeling = phase.kind === 'reeling' ? phase : null;
  const hooked = phase.kind === 'bite' || Boolean(reeling);
  const castBoat = phase.kind === 'waiting' && phase.equippedBoatId ? BOATS[phase.equippedBoatId] : undefined;

  return (
    <div className="fishing-inworld-hud" role="region" aria-label="Giao diện câu cá ngoài thế giới">
      {/* With a fish on, a press anywhere on the picture counts: nobody should have to aim at a button. */}
      {hooked ? <div className="fish-press-anywhere" aria-hidden="true" onPointerDown={press} /> : null}

      {phase.kind === 'result' ? (
        <FishingResultCard
          result={phase}
          onAgain={castAgain}
          onLeave={leave}
          onRodShop={() => go('shop-rods')}
        />
      ) : null}

      {phase.kind === 'idle' ? (
        <FishingBar>
          {aimPower === null ? (
            <p className="fish-hint">Nhấn để quăng gần, giữ rồi nhả để quăng xa</p>
          ) : (
            <div className="fish-power" role="status" aria-label="Lực quăng">
              <div style={{ transform: `scaleX(${aimPower})` }} />
            </div>
          )}
          <div className="fish-row">
            <FishingMainButton
              label={aimPower === null ? 'Quăng cần' : 'Nhả ra để quăng'}
              keyHint="Space"
              tone="go"
              held={aimPower !== null}
              onPress={press}
              onKeyboardClick={() => void cast(0)}
            />
            <FishingShortcuts
              onRods={() => go('tackle')}
              onBasket={() => go('backpack')}
              onBook={() => {
                cancelCastCharge();
                setPanel('fishdex');
              }}
            />
            <button type="button" className="fish-side" onClick={leave}>
              <span className="kbd">Esc</span>
              <span>Nghỉ</span>
            </button>
          </div>
          <FishingWeather conditions={conditions} />
        </FishingBar>
      ) : null}

      {phase.kind === 'starting' || phase.kind === 'waiting' ? (
        <FishingBar>
          {castBoat?.perk && <p className="fish-hint">{boatPerkLabel(castBoat)}</p>}
          <div className="fish-row">
            <p className="fish-say" role="status" aria-live="polite">
              {phase.kind === 'starting'
                ? 'Đang quăng cần…'
                : phase.currentNibble > 0
                  ? 'Cá đang rỉa mồi, khoan giật…'
                  : 'Chờ cá tới…'}
            </p>
            {phase.kind === 'waiting' ? (
              <button type="button" className="fish-side" onClick={pullEarly}>
                Thu cần
              </button>
            ) : null}
          </div>
          <FishingWeather conditions={conditions} />
        </FishingBar>
      ) : null}

      {phase.kind === 'resolving' ? (
        <FishingBar>
          <p className="fish-say" role="status" aria-live="polite">
            Đang thu cần…
          </p>
        </FishingBar>
      ) : null}

      {phase.kind === 'bite' ? (
        <FishingBar tone="alert">
          {phase.mythicOffer ? (
            <p className="fish-hint">
              <strong>Cá Thần {phase.mythicOffer.speciesName} cắn câu!</strong>
            </p>
          ) : null}
          <FishingMainButton
            label="Giật cần!"
            keyHint="Space"
            tone="alert"
            onPress={press}
            onKeyboardClick={hookFish}
          />
        </FishingBar>
      ) : null}

      {reeling ? (
        <FishingBar tone={reeling.pull ? 'go' : 'stop'}>
          <div role="region" aria-label="Kéo cá" className="fish-fight-wrap">
            <FishingFight
              progressRef={progressBarFillRef}
              fishRef={progressFishRef}
              progressLabelRef={progressLabelRef}
              tensionRef={tensionBarFillRef}
              weakRod={isHopelessRod(reeling.tensionPlan)}
              mythicName={reeling.isMythicEvent ? reeling.mythicSpeciesName : undefined}
            />
            <FishingMainButton
              label={!reeling.pull ? 'Thả ra!' : touchControlsActive ? 'Giữ để kéo!' : 'Kéo!'}
              keyHint={reeling.pull ? 'Giữ Space' : 'Buông tay'}
              tone={reeling.pull ? 'go' : 'stop'}
              held={holdingReelUi}
              onPress={press}
              onKeyboardClick={() => undefined}
            />
          </div>
        </FishingBar>
      ) : null}
    </div>
  );
}

function FishingWeather({ conditions }: { conditions?: FishingConditions | null }) {
  if (!conditions) return null;
  return (
    <p className="fish-weather" aria-label="Điều kiện câu cá">
      {conditions.summary}
    </p>
  );
}

// ---------------------------------------------------------------- cafe

interface CafeRun {
  runId: string;
  nonce: string;
  customer: string;
  order: string[];
  timeLimitMs: number;
  started: number;
}

const label = (id: string) => CAFE_INGREDIENTS.find((i) => i.id === id)?.label ?? id;

export function CafeActivity() {
  const close = useUi((s) => s.setActivity);
  const refresh = useRefreshEconomy();
  const [run, setRun] = useState<CafeRun | null>(null);
  const [seq, setSeq] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<null | {
    good: boolean;
    title: string;
    body: string;
    coin?: number;
    fame?: number;
  }>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => {
      tick((x) => x + 1);
      if (Date.now() - run.started >= run.timeLimitMs) {
        void api('/activities/cancel', { body: { runId: run.runId } }).catch(() => undefined);
        play('error');
        setResult({
          good: false,
          title: 'Hết giờ pha chế',
          body: `${run.customer} đã rời đi vì chờ quá lâu.`,
        });
        setRun(null);
      }
    }, 250);
    return () => clearInterval(t);
  }, [run]);

  async function start() {
    setBusy(true);
    setResult(null);
    setSeq([]);
    try {
      const r = await api<Omit<CafeRun, 'started'>>('/activities/cafe/start', { body: {} });
      setRun({ ...r, started: Date.now() });
      play('pop');
    } catch (err) {
      errorToast(err);
      close(null);
    } finally {
      setBusy(false);
    }
  }

  async function serve(final: string[]) {
    if (!run) return;
    setBusy(true);
    try {
      const r = await api<{
        outcome: string;
        coin?: number;
        fame?: number;
        message?: string;
        tired?: boolean;
      }>('/activities/cafe/complete', {
        body: { runId: run.runId, nonce: run.nonce, sequence: final },
      });
      if (r.outcome === 'served') {
        play('coin');
        setResult({
          good: true,
          title: 'Đã phục vụ món!',
          body: `${run.customer} trông có vẻ rất hài lòng.`,
          coin: r.coin,
          fame: r.fame,
        });
        rewardToast(r.coin ?? 0, r.fame ?? 0, 'Đã giao đồ uống', r.tired);
        refresh();
      } else {
        play('error');
        setResult({
          good: false,
          title: r.outcome === 'late' ? 'Quá chậm rồi' : 'Sai công thức món',
          body: r.message ?? '',
        });
      }
      setRun(null);
    } catch (err) {
      errorToast(err);
      setRun(null);
    } finally {
      setBusy(false);
    }
  }

  function add(id: string) {
    if (!run || busy) return;
    play('click');
    const next = [...seq, id];
    setSeq(next);
    if (next.length === run.order.length) void serve(next);
  }

  const cafeActionsRef = useRef({ run, busy, add, start, close });
  cafeActionsRef.current = { run, busy, add, start, close };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const el = document.activeElement;
      if (el?.matches('input, textarea, select, [contenteditable="true"]')) return;
      const cur = cafeActionsRef.current;
      if (e.key === 'Escape') {
        if (cur.run)
          void api('/activities/cancel', { body: { runId: cur.run.runId } }).catch(() => undefined);
        cur.close(null);
      }
      const n = Number(e.key);
      if (cur.run && n >= 1 && n <= CAFE_INGREDIENTS.length) cur.add(CAFE_INGREDIENTS[n - 1]!.id);
      if (!cur.run && !cur.busy && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        void cur.start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const left = run ? Math.max(0, run.timeLimitMs - (Date.now() - run.started)) : 0;

  return (
    <div className="activity" role="dialog" aria-label="Ca làm quán cà phê">
      <div className="activity-card" style={{ width: 'min(520px, calc(100% - 32px))' }}>
        <div
          className="activity-art"
          style={{
            background: 'linear-gradient(160deg, #f1dcc0, #e7c49b)',
            height: 140,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {run || result ? (
            <img
              src={coffeeIcon(run ? seq : ['espresso', 'milk', 'caramel'], 5)}
              alt="Artisan Coffee"
              className="pixel"
              style={{
                width: 100,
                height: 100,
                objectFit: 'contain',
                filter: 'drop-shadow(0 6px 12px rgba(107, 59, 42, 0.25))',
              }}
            />
          ) : (
            <Coffee size={56} color="#6b3b2a" strokeWidth={1.5} />
          )}
        </div>
        <div className="activity-body">
          {run ? (
            <>
              <div className="row between">
                <span className="muted" style={{ fontSize: 13 }}>
                  Khách hàng: <strong style={{ color: 'var(--ink)' }}>{run.customer}</strong>
                </span>
                <span className="timer-ring" style={{ color: left < 5000 ? 'var(--danger)' : 'var(--ink)' }}>
                  {(left / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="order-strip" aria-label="Món yêu cầu">
                {run.order.map((o, i) => (
                  <div key={i} className={`order-slot ${seq[i] ? (seq[i] === o ? 'filled' : 'wrong') : ''}`}>
                    {label(o)}
                  </div>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 12 }}>
                Thêm nguyên liệu theo thứ tự. Bạn cũng có thể dùng phím <span className="kbd">1</span>–
                <span className="kbd">8</span>.
              </p>
              <div className="ingredients">
                {CAFE_INGREDIENTS.map((ing, i) => (
                  <button key={ing.id} className="ingredient" disabled={busy} onClick={() => add(ing.id)}>
                    <div className="muted" style={{ fontSize: 10 }}>
                      {i + 1}
                    </div>
                    {ing.label}
                  </button>
                ))}
              </div>
              <div className="row" style={{ justifyContent: 'center' }}>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!seq.length || busy}
                  onClick={() => setSeq(seq.slice(0, -1))}
                >
                  Hoàn tác bước trước
                </Button>
              </div>
            </>
          ) : result ? (
            <>
              <h3>{result.title}</h3>
              <p className="muted">{result.body}</p>
              {result.good ? <Reward coin={result.coin ?? 0} fame={result.fame ?? 0} /> : null}
              <div className="row" style={{ justifyContent: 'center' }}>
                <Button variant="ghost" onClick={() => close(null)}>
                  Hết ca làm
                </Button>
                <Button variant="primary" loading={busy} onClick={() => void start()}>
                  Khách tiếp theo <span className="kbd">Space</span>
                </Button>
              </div>
            </>
          ) : (
            <>
              <h3>Tiệm Cà Phê Bean There</h3>
              <p className="muted">
                Khách hàng sẽ gọi đồ uống. Hãy pha chế chuẩn xác theo thứ tự trước khi họ mất kiên nhẫn. Phục
                vụ càng nhanh thì tiền boa càng lớn.
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <Button variant="ghost" onClick={() => close(null)}>
                  Để sau
                </Button>
                <Button variant="primary" size="lg" loading={busy} onClick={() => void start()}>
                  Bắt đầu ca làm <span className="kbd">Space</span>
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- delivery

export async function startDelivery() {
  const ui = useUi.getState();
  try {
    const r = await api<{
      runId: string;
      nonce: string;
      destination: never;
      destinationLabel: string;
      package: string;
      timeLimitMs: number;
    }>('/activities/delivery/start', { body: {} });
    play('pop');
    ui.setDelivery({ ...r, startedAt: Date.now() });
    ui.toast({
      kind: 'info',
      title: `Giao kiện "${r.package}"`,
      body: `Mang tới ${r.destinationLabel}. Đi theo dấu chỉ dẫn màu cam.`,
    });
  } catch (err) {
    errorToast(err);
  }
}

export function DeliveryHud() {
  const job = useUi((s) => s.delivery);
  const zone = useUi((s) => s.zone);
  const setDelivery = useUi((s) => s.setDelivery);
  const refresh = useRefreshEconomy();
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!job) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [job]);
  if (!job) return null;
  const left = Math.max(0, job.timeLimitMs - (Date.now() - job.startedAt));
  const here = zone === job.destination;

  async function deliver() {
    if (!job) return;
    setBusy(true);
    try {
      const r = await api<{
        outcome: string;
        coin?: number;
        fame?: number;
        message?: string;
        tired?: boolean;
      }>('/activities/delivery/complete', {
        body: { runId: job.runId, nonce: job.nonce },
      });
      if (r.outcome === 'delivered') {
        play('coin');
        rewardToast(r.coin ?? 0, r.fame ?? 0, 'Giao hàng thành công!', r.tired);
        refresh();
      } else {
        play('error');
        useUi.getState().toast({ kind: 'error', title: r.message ?? 'Giao hàng thất bại' });
      }
      setDelivery(null);
    } catch (err) {
      errorToast(err);
      if (err instanceof ApiError && err.code !== 'not_at_location') setDelivery(null);
    } finally {
      setBusy(false);
    }
  }

  async function abandon() {
    if (job) await api('/activities/cancel', { body: { runId: job.runId } }).catch(() => undefined);
    setDelivery(null);
  }

  return (
    <div className="delivery-hud" role="status">
      <Package size={22} color="var(--reward)" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: 14 }}>{job.package}</strong>
        <span className="muted" style={{ fontSize: 12 }}>
          {left === 0
            ? 'Hết thời gian — giao hàng trễ sẽ không nhận được thù lao, hoặc bạn có thể hủy đơn.'
            : `Giao tới ${job.destinationLabel}`}
        </span>
      </div>
      <span className="timer-ring" style={{ color: left < 8000 ? 'var(--danger)' : 'var(--ink)' }}>
        {Math.ceil(left / 1000)}s
      </span>
      {here ? (
        <Button variant="reward" loading={busy} onClick={() => void deliver()}>
          Giao hàng
        </Button>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => void abandon()}>
          Hủy đơn
        </Button>
      )}
    </div>
  );
}
