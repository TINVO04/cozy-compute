import {
  CAFE_INGREDIENTS,
  FISH_ARCHETYPE_REGISTRY,
  FISHING_RODS,
  RARITY_LABELS,
  SHADOW_TIER_CONFIG,
  getTensionSegmentAt,
  stepTensionState,
  type FishArchetype,
  type FishingConditions,
  type FishingBehaviorConfig,
  type FishShadowTier,
  type Rarity,
  type RodConfig,
  type ShadowTierInfo,
  type ShadowTierOverride,
  type TensionFightPlan,
  type TensionTelemetryPayload,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CircleAlert, Coffee, Fish, Package, RotateCcw, Star, Waves, Zap } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, num, type Me } from '../lib/api';
import { triggerHaptic, useDevice } from '../lib/device';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { qk, useRefreshEconomy } from '../lib/queries';
import { Button, CoinIcon } from '../ui/primitives';
import { coffeeIcon } from '../art/items';
import { fishIcon, fishRenderDimensions, FISH_EFFECT_CLASS } from '../art/fish';
import { chibiTrophyScene } from '../art/chibi';
import { getTownSelfPosition, townFishingController } from '../game/scenes';
import { net } from '../game/net';
import { acceptWorldWeather } from '../game/weather-sync';
import { useFishArt } from '../lib/use-fish-art';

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
      mode: 'mash' | 'tension';
      runId: string;
      nonce: string;
      equippedRod: RodConfig;
      shadowTier: FishShadowTier;
      customShadow?: ShadowTierOverride | null;
      mashProgress: number;
      tensionPlan?: TensionFightPlan;
      tensionVal: number;
      segmentState: 'calm' | 'surge';
      isMythicEvent?: boolean;
      mythicEventId?: string;
      mythicSpeciesName?: string;
    }
  | {
      kind: 'result';
      title: string;
      body: string;
      coin?: number;
      fame?: number;
      good: boolean;
      tip?: string;
      fishId?: string;
      shadowTier?: FishShadowTier;
      customShadow?: ShadowTierOverride | null;
      equippedRod?: RodConfig;
      sizeCm?: number;
      weightKg?: number;
      sizeCategory?: 'small' | 'standard' | 'large' | 'giant';
      isFirstCatch?: boolean;
      isRecord?: boolean;
    };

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
  const [resultView, setResultView] = useState<'chibi' | 'illustration'>('chibi');
  const [castConditions, setCastConditions] = useState<FishingConditions | null>(null);
  // The angler lifts the catch overhead first; the card slides in once that pose has been seen.
  const [resultCardVisible, setResultCardVisible] = useState(true);
  useEffect(() => {
    const showsTrophy = phase.kind === 'result' && phase.good && Boolean(phase.fishId);
    setResultCardVisible(!showsTrophy);
    if (!showsTrophy) return;
    const timer = window.setTimeout(() => setResultCardVisible(true), 1900);
    return () => window.clearTimeout(timer);
  }, [phase]);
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
  const tensionBarFillRef = useRef<HTMLDivElement>(null);
  const tensionLabelRef = useRef<HTMLSpanElement>(null);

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
    if (tensionBarFillRef.current) {
      tensionBarFillRef.current.style.transform = `scaleX(${clampedTens / 100})`;
      tensionBarFillRef.current.style.background =
        clampedTens >= 75
          ? 'linear-gradient(90deg, #f97316 0%, #dc2626 100%)'
          : clampedTens >= 45
            ? 'linear-gradient(90deg, #eab308 0%, #f97316 100%)'
            : 'linear-gradient(90deg, #38bdf8 0%, #22c55e 100%)';
    }
    if (tensionLabelRef.current) {
      tensionLabelRef.current.textContent = `${Math.round(clampedTens)}%`;
      tensionLabelRef.current.style.color =
        clampedTens >= 75 ? '#ef4444' : clampedTens >= 45 ? '#fbbf24' : '#94a3b8';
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
    (result: Extract<FishPhase, { kind: 'result' }>) => {
      setPhase({ kind: 'resolving' });
      const wait = useUi.getState().reducedMotion ? 0 : result.good ? 1100 : 900;
      window.setTimeout(() => {
        if (mounted.current && phaseRef.current.kind === 'resolving') setPhase(result);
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
            kind: 'result',
            good: true,
            title: `Bạn đã câu được ${r.fish.name}!`,
            body:
              r.fish.description ??
              `Một chiến lợi phẩm cấp ${RARITY_LABELS[r.fish.rarity as Rarity] ?? r.fish.rarity}.`,
            coin: r.coin,
            fame: r.fame,
            fishId: r.fish.id,
            sizeCm: r.sizeCm,
            weightKg: r.weightKg,
            sizeCategory: r.sizeCategory,
            shadowTier: r.shadowTier ?? p.shadowTier,
            customShadow: r.customShadow ?? p.customShadow,
            equippedRod: p.equippedRod,
            isFirstCatch: r.isFirstCatch,
            isRecord: r.isRecord,
          });
          net.send('fishing:stop', {});
          rewardToast(r.coin ?? 0, r.fame ?? 0, r.fish.name, r.tired);
          refresh();
        } else {
          townFishingController?.catchFailed();
          net.send('fishing:stop', {});
          play('error');
          showResult({
            kind: 'result',
            good: false,
            title:
              r.outcome === 'too_early'
                ? 'Thu cần khi cá chưa cắn'
                : r.outcome === 'line_snapped'
                  ? '💥 Đứt dây câu mất rồi!'
                  : 'Câu hụt mất rồi',
            body:
              r.message ??
              (r.outcome === 'line_snapped'
                ? 'Sức căng vượt quá 100% khi cá giãy mạnh khiến cước bị nổ đứt!'
                : r.outcome === 'escaped'
                  ? 'Dù đã kéo cần hết sức nhưng cá đã giãy mạnh và sẩy mất!'
                  : 'Cá đã thoát mất!'),
            tip:
              r.outcome === 'too_early'
                ? 'Phao rung nhẹ là cá đang rỉa mồi. Hãy chờ dấu (!) rồi nhấn Space để giật cần.'
                : r.outcome === 'line_snapped'
                  ? 'Khi cá chuyển sang pha ĐỎ (Giãy mạnh), hãy nhả phím Space ngay để xả dây hạ nhiệt trước khi kéo tiếp.'
                  : r.outcome === 'escaped'
                    ? 'Giữ phím Space khi cá đang mệt (XANH) để thu dây đều đặn, hoặc nâng cấp cần câu bậc cao hơn.'
                    : 'Khi cá cắn câu, giật ngay rồi giữ nhịp thu dây để kéo cá lên.',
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
    [refresh, qc, resetReelInputs, setPhase, showResult],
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
          // Preserve spaceKeyDownRef so holding Space across bite -> reeling begins reeling immediately.
          pointerHoldRef.current = false;
          syncHoldingReelUi(
            computeReelHolding(spaceKeyDownRef.current, false, tapPulseUntilRef.current, performance.now()),
          );
          holdIntervalsRef.current = [];
          townFishingController?.onMashReel(m.tensionPlan.initialProgress);
          setPhase({
            kind: 'reeling',
            mode: 'tension',
            runId: m.runId,
            nonce: m.nonce,
            equippedRod: m.equippedRod,
            shadowTier: m.shadowTier,
            customShadow: m.customShadow,
            mashProgress: m.tensionPlan.initialProgress,
            tensionPlan: m.tensionPlan,
            tensionVal: 0,
            segmentState: 'calm',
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
    if (p.tensionPlan && !p.tensionPlan.requiresMinigame) {
      play('reel');
      townFishingController?.onMashReel(100);
      void finishCatch(p, { holdIntervals: [], durationMs: 80 });
      return;
    }

    // 3. Skill-based Tension Bar Minigame on Epic -> Eternal fish
    if (p.tensionPlan?.requiresMinigame) {
      // Preserve spaceKeyDownRef so holding Space across bite -> reeling begins reeling immediately.
      pointerHoldRef.current = false;
      syncHoldingReelUi(
        computeReelHolding(spaceKeyDownRef.current, false, tapPulseUntilRef.current, performance.now()),
      );
      holdIntervalsRef.current = [];
      townFishingController?.onMashReel(p.tensionPlan.initialProgress);
      play('reel');
      setPhase({
        kind: 'reeling',
        mode: 'tension',
        runId: p.runId,
        nonce: p.nonce,
        equippedRod: p.equippedRod,
        shadowTier: p.shadowTier,
        customShadow: p.customShadow,
        mashProgress: p.tensionPlan.initialProgress,
        tensionPlan: p.tensionPlan,
        tensionVal: 0,
        segmentState: 'calm',
      });
      return;
    }

    // 4. Legacy / fixture mash reeling (when tensionPlan is omitted in mocked tests)
    setPhase({
      kind: 'reeling',
      mode: 'mash',
      runId: p.runId,
      nonce: p.nonce,
      equippedRod: p.equippedRod,
      shadowTier: p.shadowTier,
      customShadow: p.customShadow,
      mashProgress: 30,
      tensionVal: 0,
      segmentState: 'calm',
    });
    townFishingController?.onMashReel(30);
    play('reel');
  }, [finishCatch, returnToRodReady, setPhase, syncHoldingReelUi]);

  // Mash reel key/button (used in legacy 'mash' mode)
  const mashReel = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'reeling' || p.mode !== 'mash') return;
    play('reel');
    const rodBonus = Math.min(6, (p.equippedRod.reactionBonusMs ?? 0) / 40);
    const gain = 14 + rodBonus;
    const next = Math.min(100, p.mashProgress + gain);

    townFishingController?.onMashReel(next);

    if (next >= 100) {
      void finishCatch(p);
    } else {
      setPhase((prev) => (prev.kind === 'reeling' ? { ...prev, mashProgress: next } : prev));
    }
  }, [finishCatch, setPhase]);

  // Early pull when waiting (likely too early)
  const pullEarly = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'waiting') return;
    if (Date.now() >= p.biteAt) {
      hookFish();
      return;
    }
    townFishingController?.catchFailed();
    net.send('fishing:stop', {});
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
              title: 'Cá Thần đã lướt qua phao!',
              body: `Bạn giật hơi chậm! ${cur.mythicOffer.speciesName} đã bơi sang vùng nước kế bên.`,
            });
            returnToRodReady();
            return;
          }
          townFishingController?.catchFailed();
          net.send('fishing:stop', {});
          play('error');
          showResult({
            kind: 'result',
            good: false,
            title: 'Cá đã thoát mất!',
            body: 'Bạn đã giật cần quá chậm, cá đã cắn trộm mồi rồi bơi đi!',
            tip: 'Nhấn Space ngay khi dấu (!) xuất hiện. Phao rung nhẹ trước đó chỉ là cá đang rỉa mồi.',
          });
        }
      },
      Math.max(0, phase.biteAt + phase.windowMs - Date.now()),
    );
    return () => clearTimeout(t);
  }, [phase, returnToRodReady, showResult]);

  // Legacy mash decay loop (only when mode === 'mash') — uses real elapsed dt so slow frames never freeze decay.
  const reelingMode = phase.kind === 'reeling' ? phase.mode : null;
  useEffect(() => {
    if (phase.kind !== 'reeling' || reelingMode !== 'mash') return;
    let lastTick = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dtMs = Math.min(250, Math.max(0, now - lastTick));
      lastTick = now;
      const decay = (dtMs / 60) * 1.4;
      setPhase((prev) => {
        if (prev.kind !== 'reeling' || prev.mode !== 'mash') return prev;
        const next = Math.max(0, prev.mashProgress - decay);
        if (next <= 0) {
          townFishingController?.catchFailed();
          net.send('fishing:stop', {});
          play('error');
          return {
            kind: 'result',
            good: false,
            title: 'Cá đã thoát mất!',
            body: 'Lực giật không đủ nhanh, cá đã giãy thoát khỏi lưỡi câu!',
            tip: 'Sau khi giật cần, nhấn Space nhanh và đều để giữ lực kéo. Bạn cũng có thể bấm nút Giật dây.',
          };
        }
        return { ...prev, mashProgress: next };
      });
    }, 60);
    return () => clearInterval(interval);
  }, [phase.kind, reelingMode, setPhase]);

  // Blur distracting button or empty chat focus when entering bite/reeling so Space reels reliably.
  useEffect(() => {
    if (phase.kind === 'bite' || phase.kind === 'reeling') {
      blurDistractingFocusForFishing();
    }
  }, [phase.kind]);

  // Populate initial tension bars/labels synchronously on mount via dedicated leaf nodes (no React text corruption).
  const tensionRunId = phase.kind === 'reeling' && phase.mode === 'tension' ? phase.runId : null;
  useLayoutEffect(() => {
    if (!tensionRunId) return;
    const curPhase = phaseRef.current;
    if (curPhase.kind !== 'reeling' || curPhase.mode !== 'tension' || !curPhase.tensionPlan) return;
    applyTensionMeterDom(curPhase.mashProgress, curPhase.tensionVal);
  }, [tensionRunId, applyTensionMeterDom]);

  // Deterministic 20ms-tick Tension Bar Minigame loop (matches server simulateTensionFight bit-for-bit).
  // Decoupled via finishCatchRef + direct DOM bar transforms so React re-renders NEVER reset `sim`!
  useEffect(() => {
    if (!tensionRunId) return;
    const curPhase = phaseRef.current;
    if (curPhase.kind !== 'reeling' || curPhase.mode !== 'tension' || !curPhase.tensionPlan) return;
    const plan = curPhase.tensionPlan;
    const runSnapshot = {
      runId: curPhase.runId,
      nonce: curPhase.nonce,
      equippedRod: curPhase.equippedRod,
      shadowTier: curPhase.shadowTier,
      customShadow: curPhase.customShadow,
    };

    holdIntervalsRef.current = [];
    let sim = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
    let lastNow = performance.now();
    let accMs = 0;
    let lastReelFxAt = 0;
    let lastSeg: 'calm' | 'surge' = 'calm';
    let lastReactSyncAt = 0;
    let finished = false;

    const timerId = window.setInterval(() => {
      const now = performance.now();
      if (finished || phaseRef.current.kind !== 'reeling') return;
      accMs += Math.min(250, Math.max(0, now - lastNow));
      lastNow = now;

      let stateChanged = false;
      let latestSeg: 'calm' | 'surge' = lastSeg;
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
        latestSeg = step.segmentState;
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

        if (latestSeg !== lastSeg || now - lastReactSyncAt >= 200) {
          lastSeg = latestSeg;
          lastReactSyncAt = now;
          setPhase((prev) =>
            prev.kind === 'reeling' && prev.mode === 'tension'
              ? {
                  ...prev,
                  mashProgress: sim.progress,
                  tensionVal: sim.tension,
                  segmentState: latestSeg,
                }
              : prev,
          );
        }
      }
    }, 25);

    return () => clearInterval(timerId);
  }, [tensionRunId, applyTensionMeterDom, resetReelInputs, setPhase, syncHoldingReelUi]);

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
        const isFocusedIdleFishingBtn =
          p.kind === 'idle' &&
          Boolean(
            el?.closest(
              '.fishing-inworld-hud button, .fishing-inworld-hud a, .fishing-inworld-hud [role="button"]',
            ),
          );
        if (isFocusedIdleFishingBtn) return;

        e.preventDefault();
        if (el instanceof HTMLElement && el.closest('button, a, [role="button"]')) {
          el.blur();
        }

        spaceKeyDownRef.current = true;
        if (!e.repeat) {
          tapPulseUntilRef.current = Math.max(
            tapPulseUntilRef.current,
            performance.now() + FISHING_SPACE_TAP_PULSE_MS,
          );
        }

        // Space belongs to the fishing action, never to dismissing its result.
        if (p.kind === 'result') {
          return;
        }

        // Allow holding or rapidly tapping Space during Tension Bar reeling (even on repeat events)
        if (p.kind === 'reeling' && p.mode === 'tension') {
          syncHoldingReelUi(true);
          return;
        }

        if (e.repeat) return;

        if (p.kind === 'idle') {
          startCastCharge();
        } else if (p.kind === 'bite' || (p.kind === 'waiting' && Date.now() >= p.biteAt)) {
          hookFish();
        } else if (p.kind === 'reeling' && p.mode === 'mash') {
          mashReel();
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
          returnToRodReady();
        } else if (p.kind === 'bite' || (p.kind === 'waiting' && Date.now() >= p.biteAt)) {
          hookFish();
        } else if (p.kind === 'reeling' && p.mode === 'mash') {
          mashReel();
        }
      }

      if (e.key === 'Escape') {
        cancelCastCharge();
        releaseMythicIfActive();
        resetReelInputs();
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        close(null);
      }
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
    close,
    hookFish,
    mashReel,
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

  const shadowTier: FishShadowTier | undefined =
    phase.kind === 'waiting' || phase.kind === 'bite' || phase.kind === 'reeling' || phase.kind === 'result'
      ? phase.shadowTier
      : undefined;
  const customShadow =
    phase.kind === 'waiting' || phase.kind === 'bite' || phase.kind === 'reeling' || phase.kind === 'result'
      ? phase.customShadow
      : undefined;
  const activeShadowTiers = useUi((s) => s.shadowTierConfig);
  const baseShadowInfo = shadowTier
    ? (activeShadowTiers?.[shadowTier] ??
      shadowTiersQuery.data?.[shadowTier] ??
      SHADOW_TIER_CONFIG[shadowTier])
    : undefined;
  const shadowInfo = baseShadowInfo
    ? customShadow
      ? { ...baseShadowInfo, ...customShadow }
      : baseShadowInfo
    : undefined;
  const currentRod = FISHING_RODS[me?.appearance.rod ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;

  return (
    <div className="fishing-inworld-hud" role="region" aria-label="Giao diện câu cá ngoài thế giới">
      {conditions && phase.kind !== 'result' && (
        <div
          className="fishing-status-chip"
          aria-label="Điều kiện câu cá"
          style={{
            maxWidth: 'min(620px, 92vw)',
            whiteSpace: 'normal',
            flexWrap: 'wrap',
            justifyContent: 'center',
            textAlign: 'center',
          }}
        >
          <strong>
            {conditions.weather.timeString} · {conditions.weather.conditionLabelVi}
          </strong>
          <span>{conditions.summary}</span>
        </div>
      )}

      {phase.kind === 'idle' && aimPower !== null && (
        <div className="fishing-powercast-chip" role="status" aria-live="polite">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
            <span style={{ color: '#38bdf8' }}>🎯 Tụ lực quăng xa ({currentRod.name})</span>
            <span style={{ color: aimPower > 0.8 ? '#fde047' : '#e2e8f0' }}>
              {Math.round(aimPower * 100)}% · {Math.round(48 + (currentRod.castRangePx - 48) * aimPower)}px
            </span>
          </div>
          <div className="fishing-powercast-track">
            <div className="fishing-powercast-fill" style={{ width: `${Math.round(aimPower * 100)}%` }} />
          </div>
          <span style={{ fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
            Nhả phím <strong>Space</strong> để thả phao đúng tâm ngắm trên mặt nước!
          </span>
        </div>
      )}

      {phase.kind === 'idle' && (
        <div className="fishing-status-chip" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              cancelCastCharge();
              close(null);
              setPanel('tackle');
            }}
          >
            🎣 Tủ Cần Câu
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              cancelCastCharge();
              close(null);
              setPanel('backpack');
            }}
          >
            <Package size={14} /> Balo & Giỏ Cá
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              cancelCastCharge();
              setPanel('fishdex');
            }}
          >
            <BookOpen size={14} /> Từ Điển Cá
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="fish-reel-btn"
            onClick={() => {
              if (!touchControlsActive) void cast(0);
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch' || touchControlsActive) {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                startCastCharge();
              }
            }}
            onPointerUp={(e) => {
              if (e.pointerType === 'touch' || touchControlsActive) {
                releaseCastCharge();
              }
            }}
            onPointerCancel={() => {
              if (touchControlsActive) cancelCastCharge();
            }}
            title="Nhấn nhanh để thả gần, hoặc giữ để ngắm quăng xa"
          >
            🎣 {touchControlsActive ? 'Chạm / Giữ Quăng cần' : 'Quăng cần'}{' '}
            <span className="kbd">Giữ Space</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              cancelCastCharge();
              townFishingController?.cleanup();
              close(null);
            }}
          >
            Rời cầu tàu <span className="kbd">Esc</span>
          </Button>
        </div>
      )}

      {phase.kind === 'starting' && (
        <div className="fishing-status-chip">
          <span>🌊 Đang quăng cần ra giữa hồ nước…</span>
        </div>
      )}

      {phase.kind === 'resolving' && (
        <div className="fishing-status-chip" role="status" aria-live="polite">
          <Waves size={20} aria-hidden="true" /> Đang thu cần và xem kết quả…
        </div>
      )}

      {phase.kind === 'waiting' && (
        <div
          className="fishing-status-chip"
          style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 22px', flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 13, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>🎣</span>
            <span>
              Quan sát mặt nước và chờ cá cắn câu <strong>(!)</strong>…
            </span>
            {phase.archetype && phase.currentNibble > 0 && (
              <span
                className="pill"
                style={{
                  fontSize: 10,
                  background: 'rgba(56, 189, 248, 0.16)',
                  color: '#7dd3fc',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                }}
              >
                {FISH_ARCHETYPE_REGISTRY[phase.archetype]?.label}
              </span>
            )}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            style={{ fontSize: 11, color: '#94a3b8' }}
            onClick={() => void pullEarly()}
          >
            Thu cần sớm
          </button>
        </div>
      )}

      {phase.kind === 'bite' && (
        <div
          className="fishing-status-chip"
          style={{
            border: phase.mythicOffer ? '2px solid #fde047' : '2px solid #ef4444',
            boxShadow: phase.mythicOffer
              ? '0 0 32px rgba(250, 204, 21, 0.85)'
              : '0 0 25px rgba(239, 68, 68, 0.7)',
            animation: 'bump 0.25s infinite ease-in-out',
            padding: '12px 28px',
            background: phase.mythicOffer ? 'rgba(168, 85, 247, 0.35)' : 'rgba(239, 68, 68, 0.25)',
          }}
        >
          <Zap size={22} color={phase.mythicOffer ? '#fde047' : '#ef4444'} />
          <span style={{ fontSize: 16, fontWeight: 800, color: phase.mythicOffer ? '#fef08a' : '#fca5a5' }}>
            {phase.mythicOffer
              ? `👑 CÁ THẦN "${phase.mythicOffer.speciesName}" ĐỚP PHAO!`
              : 'BITE! CÁ ĐÃ CẮN CÂU!'}
          </span>
          <button
            type="button"
            className="fishing-mash-btn fish-reel-btn"
            onClick={hookFish}
            style={{ animation: 'pulse 0.5s infinite' }}
          >
            ⚡ GIẬT NGAY!{' '}
            <span className="kbd" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
              Space
            </span>
          </button>
        </div>
      )}

      {phase.kind === 'reeling' && phase.mode === 'mash' && (
        <div className="fishing-mash-widget">
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#f87171',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Zap size={16} />{' '}
              {touchControlsActive ? 'GIẰNG CO! CHẠM LIÊN TỤC!' : 'GIẰNG CO! ẤN SPACE LIÊN TỤC!'}
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
              {Math.round(phase.mashProgress)}%
            </span>
          </div>
          <div className="fishing-meter-track">
            <div
              className="fishing-meter-fill"
              style={{ width: `${Math.min(100, Math.max(0, phase.mashProgress))}%` }}
            />
          </div>
          <button type="button" className="fishing-mash-btn fish-reel-btn" onClick={mashReel}>
            ⚡ GIẬT DÂY!{' '}
            <span className="kbd" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
              Space
            </span>
          </button>
        </div>
      )}

      {phase.kind === 'reeling' && phase.mode === 'tension' && (
        <div
          className={
            phase.segmentState === 'surge'
              ? 'fishing-tension-widget fishing-tension-widget--surge'
              : 'fishing-tension-widget'
          }
          role="region"
          aria-label="Thanh đấu lực câu cá"
        >
          {phase.isMythicEvent && (
            <div
              style={{
                textAlign: 'center',
                fontSize: 12,
                fontWeight: 800,
                color: '#fde047',
                letterSpacing: '0.03em',
              }}
            >
              👑 ĐẤU LỰC TRỰC TIẾP VỚI CÁ THẦN: {phase.mythicSpeciesName}
            </div>
          )}

          {phase.tensionPlan?.isUnderpoweredRod && (
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.2)',
                border: '1px solid rgba(245, 158, 11, 0.55)',
                color: '#fde68a',
                borderRadius: 8,
                padding: '3px 10px',
                fontSize: 11,
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              ⚠️ Cần câu quá yếu so với bậc cá! Dây tăng nhiệt cực nhanh khi cá giãy!
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span
              style={{
                fontSize: 13.5,
                fontWeight: 800,
                color: phase.segmentState === 'surge' ? '#fca5a5' : '#86efac',
              }}
            >
              {phase.segmentState === 'surge'
                ? touchControlsActive
                  ? '🔴 CÁ GIÃY DỮ DỘI — THẢ TAY XẢ DÂY!'
                  : '🔴 CÁ GIÃY DỮ DỘI — NHẢ SPACE XẢ DÂY!'
                : touchControlsActive
                  ? '🟢 CÁ ĐANG MỆT — GIỮ NÚT THU DÂY!'
                  : '🟢 CÁ ĐANG MỆT — GIỮ SPACE THU DÂY!'}
            </span>
            <span ref={progressLabelRef} style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8' }} />
          </div>

          <div className="fishing-meter-track" title="Tiến độ thu dây kéo cá vào bờ">
            <div
              ref={progressBarFillRef}
              className="fishing-meter-fill"
              style={{
                width: '100%',
                transformOrigin: 'left center',
              }}
            />
          </div>

          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}
          >
            <span style={{ color: '#cbd5e1', fontWeight: 600 }}>🔥 Sức căng dây cước (100% = Nổ đứt)</span>
            <span
              ref={tensionLabelRef}
              style={{
                fontWeight: 800,
              }}
            />
          </div>

          <div className="fishing-tension-track" title="Độ căng dây câu">
            <div
              ref={tensionBarFillRef}
              className="fishing-tension-fill"
              style={{
                width: '100%',
                transformOrigin: 'left center',
              }}
            />
          </div>

          <button
            type="button"
            className="fishing-mash-btn fish-reel-btn"
            style={{
              justifyContent: 'center',
              width: '100%',
              background: holdingReelUi
                ? 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)'
                : phase.segmentState === 'surge'
                  ? 'linear-gradient(135deg, #475569 0%, #334155 100%)'
                  : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              borderColor: holdingReelUi ? '#bbf7d0' : '#bae6fd',
              userSelect: 'none',
              touchAction: 'none',
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              pointerHoldRef.current = true;
              syncHoldingReelUi(true);
            }}
            onPointerUp={() => {
              pointerHoldRef.current = false;
              syncHoldingReelUi(
                computeReelHolding(
                  spaceKeyDownRef.current,
                  false,
                  tapPulseUntilRef.current,
                  performance.now(),
                ),
              );
            }}
            onPointerCancel={() => {
              pointerHoldRef.current = false;
              syncHoldingReelUi(
                computeReelHolding(
                  spaceKeyDownRef.current,
                  false,
                  tapPulseUntilRef.current,
                  performance.now(),
                ),
              );
            }}
            onLostPointerCapture={() => {
              pointerHoldRef.current = false;
              syncHoldingReelUi(
                computeReelHolding(
                  spaceKeyDownRef.current,
                  false,
                  tapPulseUntilRef.current,
                  performance.now(),
                ),
              );
            }}
          >
            {holdingReelUi ? '🎣 ĐANG THU DÂY…' : '⚡ GIỮ ĐỂ THU DÂY'}{' '}
            <span className="kbd" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
              Giữ Space
            </span>
          </button>
        </div>
      )}

      {phase.kind === 'result' && (
        <div
          className={phase.good ? 'fishing-result-card' : 'fishing-result-card fishing-result-card--miss'}
          role="region"
          aria-label="Kết quả câu cá"
          style={{
            opacity: resultCardVisible ? 1 : 0,
            transform: resultCardVisible ? 'none' : 'scale(0.96)',
            transition: 'opacity 260ms ease, transform 260ms ease',
            pointerEvents: resultCardVisible ? undefined : 'none',
          }}
        >
          <div className={phase.good ? 'fishing-result-art' : 'fishing-result-art fishing-result-art--miss'}>
            {phase.fishId ? (
              <>
                {resultView === 'chibi' ? (
                  <img
                    src={chibiTrophyScene(
                      me?.appearance ?? { skin: 1, hairStyle: 'short', hairColor: 1, baseTop: 0 },
                      phase.fishId,
                      phase.sizeCm ?? 50,
                      440,
                      210,
                    )}
                    alt="Chiến lợi phẩm HD Chibi"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  (() => {
                    const { displayScale, baseWidth, baseHeight } = fishRenderDimensions(
                      phase.fishId,
                      phase.sizeCm,
                    );
                    return (
                      <div
                        className={`fish-3d-pedestal ${FISH_EFFECT_CLASS[phase.fishId] ?? ''}`}
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                        }}
                      >
                        <img
                          src={fishIcon(phase.fishId, displayScale)}
                          alt="Chiến lợi phẩm cá"
                          className="fish-3d-float"
                          style={{
                            width: Math.min(baseWidth * displayScale, 240),
                            height: Math.min(baseHeight * displayScale, 140),
                            objectFit: 'contain',
                            imageRendering: 'auto',
                          }}
                        />
                      </div>
                    );
                  })()
                )}
                <div
                  style={{
                    position: 'absolute',
                    bottom: 8,
                    right: 8,
                    display: 'flex',
                    gap: 4,
                    zIndex: 2,
                  }}
                >
                  <button
                    type="button"
                    className={`btn btn-xs ${resultView === 'chibi' ? 'btn-primary' : 'btn-ghost'}`}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      background: resultView === 'chibi' ? undefined : 'rgba(0,0,0,0.6)',
                    }}
                    onClick={() => setResultView('chibi')}
                  >
                    ✨ Chibi Vinh Danh
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${resultView === 'illustration' ? 'btn-primary' : 'btn-ghost'}`}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      background: resultView === 'illustration' ? undefined : 'rgba(0,0,0,0.6)',
                    }}
                    onClick={() => setResultView('illustration')}
                  >
                    🌟 3D Render Studio
                  </button>
                </div>
              </>
            ) : (
              <div className="fishing-miss-illustration" aria-hidden="true">
                <Waves className="fishing-miss-waves" size={104} strokeWidth={1} />
                <Fish className="fishing-miss-fish" size={48} strokeWidth={1.5} />
                <span className="fishing-miss-marker">
                  <CircleAlert size={22} />
                </span>
              </div>
            )}
          </div>

          <div
            style={{
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              textAlign: 'center',
            }}
          >
            <div className="row" style={{ justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
              {shadowInfo && (
                <span
                  className="pill"
                  style={{
                    background: shadowInfo.hasEternalRings
                      ? 'rgba(168, 85, 247, 0.28)'
                      : shadowInfo.hasDivineHalo
                        ? 'rgba(248, 250, 252, 0.2)'
                        : shadowInfo.hasCrown
                          ? 'rgba(251, 191, 36, 0.25)'
                          : 'rgba(56, 189, 248, 0.2)',
                    color: shadowInfo.hasEternalRings
                      ? '#f0abfc'
                      : shadowInfo.hasDivineHalo
                        ? '#fef08a'
                        : shadowInfo.hasCrown
                          ? '#fbbf24'
                          : '#38bdf8',
                    border: `1px solid ${
                      shadowInfo.hasEternalRings
                        ? '#c084fc'
                        : shadowInfo.hasDivineHalo
                          ? '#fde68a'
                          : shadowInfo.hasCrown
                            ? '#f59e0b'
                            : '#0284c7'
                    }`,
                    fontWeight: 700,
                  }}
                >
                  {shadowInfo.hasEternalRings
                    ? '🌌 '
                    : shadowInfo.hasDivineHalo
                      ? '✨ '
                      : shadowInfo.hasCrown
                        ? '👑 '
                        : ''}
                  {shadowInfo.label}
                </span>
              )}
              {phase.isFirstCatch ? (
                <span
                  className="pill"
                  style={{ background: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', fontWeight: 700 }}
                >
                  ✨ Mới khám phá!
                </span>
              ) : null}
              {phase.isRecord && !phase.isFirstCatch ? (
                <span
                  className="pill"
                  style={{ background: 'rgba(251, 191, 36, 0.2)', color: '#fbbf24', fontWeight: 700 }}
                >
                  👑 Kỷ lục mới!
                </span>
              ) : null}
              {phase.sizeCategory === 'giant' ? (
                <span
                  className="pill"
                  style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', fontWeight: 700 }}
                >
                  🏆 Siêu to khổng lồ
                </span>
              ) : phase.sizeCategory === 'large' ? (
                <span
                  className="pill"
                  style={{ background: 'rgba(168, 85, 247, 0.2)', color: '#c084fc', fontWeight: 700 }}
                >
                  ⭐ Cỡ lớn
                </span>
              ) : phase.sizeCategory === 'small' ? (
                <span className="pill" style={{ background: 'rgba(148, 163, 184, 0.2)', color: '#cbd5e1' }}>
                  Bé nhỏ xinh xắn
                </span>
              ) : null}
            </div>

            <div role="status" aria-live="polite" aria-atomic="true">
              <span className="fishing-result-eyebrow">
                {phase.good ? 'CHIẾN LỢI PHẨM' : 'CÁ ĐÃ RỜI LƯỠI CÂU'}
              </span>
              <h3 style={{ margin: 0, fontSize: 18, color: '#f8fafc' }}>{phase.title}</h3>
              <p className="fishing-result-description">{phase.body}</p>
            </div>

            {phase.sizeCm ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  background: 'rgba(15, 23, 42, 0.6)',
                  padding: '4px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#38bdf8',
                }}
              >
                <span>📏 Dài: {phase.sizeCm} cm</span>
                <span>⚖️ Nặng: {phase.weightKg} kg</span>
              </div>
            ) : null}

            {phase.tip && (
              <p className="fishing-result-tip">
                <Zap size={16} aria-hidden="true" />
                <span>{phase.tip}</span>
              </p>
            )}
            <p className="fishing-result-key-hint">Kết quả được giữ lại. Nhấn Enter để cầm cần câu tiếp.</p>

            {phase.good ? <Reward coin={phase.coin ?? 0} fame={phase.fame ?? 0} tone="dark" /> : null}

            <div className="row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  townFishingController?.cleanup();
                  close(null);
                  setPanel('shop-rods');
                }}
              >
                🎣 Tiệm Ngư Cụ
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  townFishingController?.cleanup();
                  close(null);
                  setPanel('backpack');
                }}
              >
                <Package size={14} /> Giỏ Cá
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setPanel('fishdex')}>
                <BookOpen size={14} /> Từ Điển
              </Button>
              <Button variant="primary" size="sm" onClick={() => void returnToRodReady()}>
                <RotateCcw size={14} aria-hidden="true" /> Cầm cần câu tiếp <span className="kbd">Enter</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  returnToRodReady();
                  useUi.getState().toast({
                    kind: 'info',
                    title: 'Đã cất vào balo (Phím F)',
                    body: 'Bạn đã cất cá vào túi đồ.',
                  });
                }}
              >
                <Package size={14} /> Cất vào balo <span className="kbd">F</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  townFishingController?.cleanup();
                  close(null);
                }}
              >
                Đóng <span className="kbd">Esc</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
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
