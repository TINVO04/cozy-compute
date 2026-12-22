import {
  CAFE_INGREDIENTS,
  FISHING_RODS,
  RARITY_LABELS,
  SHADOW_TIER_CONFIG,
  type FishingConditions,
  type FishShadowTier,
  type Rarity,
  type RodConfig,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CircleAlert, Coffee, Fish, Package, RotateCcw, Star, Waves, Zap } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, num, type Me } from '../lib/api';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { qk, useRefreshEconomy } from '../lib/queries';
import { Button, CoinIcon } from '../ui/primitives';
import { coffeeIcon } from '../art/items';
import { fishIcon, fishRenderDimensions, FISH_EFFECT_CLASS } from '../art/fish';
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

function Reward({ coin, fame }: { coin: number; fame: number }) {
  return (
    <div className="row" style={{ justifyContent: 'center', gap: 16, fontSize: 18, fontWeight: 700 }}>
      <span className="row" style={{ gap: 6 }}>
        <CoinIcon size={18} /> +{coin}
      </span>
      {fame ? (
        <span className="row" style={{ gap: 6, color: 'var(--reward)' }}>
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
      equippedRod: RodConfig;
    }
  | {
      kind: 'reeling';
      runId: string;
      nonce: string;
      equippedRod: RodConfig;
      shadowTier: FishShadowTier;
      /** 0..100 — how far the fish has been reeled in. */
      progress: number;
      /** 0..100 — line tension; snapping at 100 loses the fish (Task 58). */
      tension: number;
      /** Task 58 — the fish alternates between violent thrashing and a fatigued calm. */
      thrashing: boolean;
      /** Wall-clock timestamp of the next thrash/calm state flip. */
      thrashUntil: number;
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
      equippedRod?: RodConfig;
      sizeCm?: number;
      weightKg?: number;
      sizeCategory?: 'small' | 'standard' | 'large' | 'giant';
      isFirstCatch?: boolean;
      isRecord?: boolean;
    };

export function FishingActivity() {
  useFishArt();
  const close = useUi((s) => s.setActivity);
  const setPanel = useUi((s) => s.setPanel);
  const refresh = useRefreshEconomy();
  const [phase, setPhaseState] = useState<FishPhase>({ kind: 'idle' });
  // Task 66 — a good catch plays the world-space V-raise trophy pose (Task 56) on the avatar
  // first; the result card used to cover the whole canvas the instant the catch landed, so the
  // catching player never saw their own trophy. The card slides in after the pose window.
  const [resultCardVisible, setResultCardVisible] = useState(true);
  const [castConditions, setCastConditions] = useState<FishingConditions | null>(null);
  useEffect(() => {
    if (phase.kind !== 'result') {
      setResultCardVisible(true);
      return;
    }
    if (phase.good && phase.fishId) {
      setResultCardVisible(false);
      const timer = window.setTimeout(() => setResultCardVisible(true), 1900);
      return () => window.clearTimeout(timer);
    }
    setResultCardVisible(true);
  }, [phase]);
  const { data: forecast } = useQuery({
    queryKey: ['fishing-conditions'],
    queryFn: () => api<FishingConditions>('/activities/fishing/conditions'),
    refetchInterval: 30_000,
    retry: false,
  });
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
    });

    return () => {
      mounted.current = false;
      townFishingController?.cleanup();
      net.send('fishing:stop', {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Return to ready stance holding fishing rod (e.g. after catch, pressing Space)
  const returnToRodReady = useCallback(() => {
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
    });
    setPhase({ kind: 'idle' });
  }, [me?.appearance.rod, me?.appearance.heldFish, qc, setPhase]);

  const cast = useCallback(async () => {
    if (phaseRef.current.kind !== 'idle') return;
    setPhase({ kind: 'starting' });
    try {
      const r = await api<{
        runId: string;
        nonce: string;
        biteInMs: number;
        reactionWindowMs: number;
        shadowTier?: FishShadowTier;
        nibbleCount: number;
        nibbleOffsetsMs: number[];
        nibbleOrbitTurns: number[];
        shadowDelayMs: number;
        equippedRod?: RodConfig;
        conditions?: FishingConditions;
      }>('/activities/fishing/start', { body: {} });
      if (!mounted.current) return;
      setCastConditions(r.conditions ?? null);
      if (r.conditions) acceptWorldWeather(r.conditions.weather);

      const now = Date.now();
      const biteAt = now + r.biteInMs;
      const { nibbleCount, shadowDelayMs, nibbleOrbitTurns } = r;
      const nibbleTimes = r.nibbleOffsetsMs.map((offsetMs) => now + offsetMs);

      const equippedRod = r.equippedRod ?? FISHING_RODS['rod_twig']!;
      const shadowTier = r.shadowTier ?? 1;

      // Start In-World Visuals on Town Lake
      const selfPos = getTownSelfPosition();

      // Broadcast casting to all other players in the town
      net.send('fishing:cast', {
        selfX: selfPos.x,
        selfY: selfPos.y,
        facingDir: townFishingController?.getFacingDir(),
        shadowTier,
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
        shadowTier,
        nibbleCount,
        nibbleTimes,
        nibbleOrbitTurns,
        biteInMs: r.biteInMs,
        shadowDelayMs,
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
  }, [close, setPhase]);

  // Complete catch API
  const finishCatch = useCallback(
    async (p: { runId: string; nonce: string; equippedRod: RodConfig; shadowTier: FishShadowTier }) => {
      if (phaseRef.current.kind !== 'reeling' && phaseRef.current.kind !== 'waiting') return;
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
          isFirstCatch?: boolean;
          isRecord?: boolean;
        }>('/activities/fishing/complete', { body: { runId: p.runId, nonce: p.nonce } });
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
          const announce = `Tôi đã câu được ${r.fish.name} với độ dài ${r.sizeCm} cm!`;
          (
            townFishingController?.getScene() as unknown as {
              saySelf?: (t: string) => void;
            }
          )?.saySelf?.(announce);
          net.send('chat', { text: announce });

          setPhase({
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
            equippedRod: p.equippedRod,
            isFirstCatch: r.isFirstCatch,
            isRecord: r.isRecord,
          });
          net.send('fishing:stop', {});
          rewardToast(r.coin ?? 0, r.fame ?? 0, r.fish.name, r.tired);
          refresh();
        } else {
          townFishingController?.cleanup();
          net.send('fishing:stop', {});
          play('error');
          setPhase({
            kind: 'result',
            good: false,
            title: r.outcome === 'too_early' ? 'Thu cần khi cá chưa cắn' : 'Câu hụt mất rồi',
            body:
              r.message ??
              (r.outcome === 'escaped'
                ? 'Dù đã kéo cần hết sức nhưng cá đã giãy mạnh và sẩy mất!'
                : 'Cá đã thoát mất!'),
            tip:
              r.outcome === 'too_early'
                ? 'Phao rung nhẹ là cá đang rỉa mồi. Hãy chờ dấu (!) rồi giật cần Space/E.'
                : r.outcome === 'escaped'
                  ? 'Bạn đã kéo đủ lực, nhưng cá vẫn có thể vùng thoát. Thử lại hoặc nâng cấp cần để tăng cơ hội bắt cá.'
                  : 'Khi cá cắn câu, giật cần ngay bằng Space/E, rồi dùng nhịp GIỮ–THẢ: thả phím khi cá giãy, giữ phím khi cá yên để thu dây.',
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
    [refresh, qc, setPhase],
  );

  // Hook fish on Bite -> enter the Thrash & Reel minigame (Task 58 v2 — forgiving opening: the
  // fish starts CALM, because the Space press that hooked it is still down and would instantly
  // spike an untouched tension meter if the opening were a thrash wave).
  const hookFish = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'bite' && !(p.kind === 'waiting' && Date.now() >= p.biteAt)) return;
    setPhase({
      kind: 'reeling',
      runId: p.runId,
      nonce: p.nonce,
      equippedRod: p.equippedRod,
      shadowTier: p.shadowTier,
      progress: 25,
      tension: 0,
      thrashing: false,
      thrashUntil: Date.now() + 2000,
    });
    townFishingController?.beginReel();
    play('reel');
  }, [setPhase]);

  // Task 58 — hold/release input for the Thrash & Reel minigame. While the fish thrashes the
  // player must let go; while it is fatigued they must hold Space/E (or the button) to reel in.
  const reelHoldingRef = useRef(false);
  const [reelHolding, setReelHolding] = useState(false);
  const setReelInput = useCallback((down: boolean) => {
    reelHoldingRef.current = down;
    setReelHolding(down);
  }, []);

  // Early pull when waiting (likely too early)
  const pullEarly = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'waiting') return;
    if (Date.now() >= p.biteAt) {
      hookFish();
      return;
    }
    townFishingController?.cleanup();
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
          townFishingController?.cleanup();
          net.send('fishing:stop', {});
          play('error');
          setPhase({
            kind: 'result',
            good: false,
            title: 'Cá đã thoát mất!',
            body: 'Bạn đã giật cần quá chậm, cá đã cắn trộm mồi rồi bơi đi!',
            tip: 'Nhấn Space/E ngay khi dấu (!) xuất hiện. Phao rung nhẹ trước đó chỉ là cá đang rỉa mồi.',
          });
        }
      },
      Math.max(0, phase.biteAt + phase.windowMs - Date.now()),
    );
    return () => clearTimeout(t);
  }, [phase, setPhase]);

  // Task 58 v2 — Thrash & Reel engine, tuned to feel rhythmic and forgiving: the opening calm is
  // free reel time, thrash builds tension slowly enough to react (and cools fast on release), and
  // earned progress is only drained when the player idles through a calm window.
  useEffect(() => {
    if (phase.kind !== 'reeling') return;
    const interval = window.setInterval(() => {
      const prev = phaseRef.current;
      if (prev.kind !== 'reeling') return;
      const now = Date.now();
      let { progress, tension, thrashing, thrashUntil } = prev;
      if (now >= thrashUntil) {
        thrashing = !thrashing;
        thrashUntil = now + (thrashing ? 900 + Math.random() * 800 : 1100 + Math.random() * 1100);
      }
      const holding = reelHoldingRef.current;
      const rodBonus = Math.min(0.5, (prev.equippedRod.reactionBonusMs ?? 0) / 400);
      if (thrashing) {
        if (holding) {
          // Reeling into a thrash spikes the tension — but slowly, so there is time to let go.
          tension += 0.9;
        } else {
          // Letting go cools the line down fast and barely gives back any progress.
          tension = Math.max(0, tension - 2.5);
          progress = Math.max(0, progress - 0.05);
        }
      } else if (holding) {
        // Steadily reel the fatigued fish in: a calm catch takes ~3-4s of holding. Tension only
        // bleeds slowly here, so repeated holding-through-thrash still accumulates over cycles.
        progress += 2.0 + rodBonus;
        tension = Math.max(0, tension - 0.35);
        if (Math.random() < 0.22) play('reel');
      } else {
        // Idling through a calm window: the line slackens and progress slowly drains.
        progress = Math.max(0, progress - 0.2);
        tension = Math.max(0, tension - 0.6);
      }
      progress = Math.min(100, Math.max(0, progress));
      tension = Math.min(100, Math.max(0, tension));

      townFishingController?.onReelTick(progress, thrashing);

      if (progress >= 100) {
        void finishCatch({
          runId: prev.runId,
          nonce: prev.nonce,
          equippedRod: prev.equippedRod,
          shadowTier: prev.shadowTier,
        });
        return;
      }
      if (tension >= 100) {
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        play('error');
        setReelInput(false);
        setPhase({
          kind: 'result',
          good: false,
          title: 'Dây câu đã đứt!',
          body: 'Bạn thu dây trong lúc cá đang giãy — dây căng quá và đứt mất!',
          tip: 'Cá giãy dữ dội (nước bắn tung tóe): THẢ phím ra và chờ. Cá đuối sức (nước êm, cần vững): GIỮ Space/E để thu dây.',
        });
        return;
      }
      setPhase({ ...prev, progress, tension, thrashing, thrashUntil });
    }, 60);
    return () => clearInterval(interval);
  }, [phase.kind, setPhase, finishCatch, setReelInput]);

  // Space / E / Enter / B / F / Esc keyboard shortcuts (Task 58 — E mirrors the fishing actions;
  // the Thrash & Reel minigame keys off press-and-hold, tracked via keydown/keyup listeners).
  // Task 58 v2 — these keys ALWAYS work: a focused on-screen button (from a mouse click on the
  // HUD) must never swallow Space/E, so the old "ignore keys when a button has focus" guard is
  // gone and every fishing press is preventDefault-ed (which also stops the button's own
  // Space/Enter click activation). Holding Space/E fires OS key-repeat (`e.repeat: true`) —
  // that repeat must keep the reel input alive, never be discarded.
  useLayoutEffect(() => {
    const isActionKey = (key: string) => key === ' ' || key === 'Enter' || key === 'e' || key === 'E';
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (useUi.getState().panel || el?.matches('input, textarea, select, [contenteditable="true"]')) return;
      const p = phaseRef.current;
      // Space/E on the trophy result casts again immediately; it never dismisses the card.
      if ((e.code === 'Space' || e.key === 'e' || e.key === 'E') && p.kind === 'result') {
        e.preventDefault();
        if (!e.repeat) {
          returnToRodReady();
          void cast();
        }
        return;
      }
      // OS key-repeat while holding Space/E keeps reeling (idempotent) instead of being dropped.
      if (e.repeat) {
        if (isActionKey(e.key)) {
          e.preventDefault();
          if (p.kind === 'reeling') setReelInput(true);
        }
        return;
      }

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
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        close(null);
        setPanel('backpack');
        return;
      }

      if (isActionKey(e.key)) {
        e.preventDefault();
        if (p.kind === 'idle') {
          void cast();
        } else if (p.kind === 'bite' || (p.kind === 'waiting' && Date.now() >= p.biteAt)) {
          hookFish();
        } else if (p.kind === 'reeling') {
          setReelInput(true);
        }
      }
      if (e.key === 'Escape') {
        townFishingController?.cleanup();
        net.send('fishing:stop', {});
        close(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (isActionKey(e.key)) setReelInput(false);
    };
    // Safety: losing the window (alt-tab, iframe handoff) must never leave the reel stuck "held".
    const onWindowBlur = () => setReelInput(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [cast, hookFish, returnToRodReady, close, setPanel, setReelInput]);

  const shadowTier: FishShadowTier | undefined =
    phase.kind === 'waiting' || phase.kind === 'bite' || phase.kind === 'reeling' || phase.kind === 'result'
      ? phase.shadowTier
      : undefined;
  const shadowInfo = shadowTier ? SHADOW_TIER_CONFIG[shadowTier] : undefined;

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
      {phase.kind === 'idle' && (
        <div className="fishing-status-chip" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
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
              close(null);
              setPanel('backpack');
            }}
          >
            <Package size={14} /> Balo & Giỏ Cá
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setPanel('fishdex')}>
            <BookOpen size={14} /> Từ Điển Cá
          </Button>
          <Button
            variant="primary"
            size="sm"
            onPointerDown={(e) => (e.currentTarget as HTMLElement)?.blur?.()}
            onClick={() => void cast()}
          >
            🎣 Quăng cần <span className="kbd">Space</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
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
          style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 22px' }}
        >
          <span style={{ fontSize: 13, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>🎣</span>
            <span>
              Quan sát mặt nước và chờ cá cắn câu <strong>(!)</strong>…
            </span>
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
            border: '2px solid #ef4444',
            boxShadow: '0 0 25px rgba(239, 68, 68, 0.7)',
            animation: 'bump 0.25s infinite ease-in-out',
            padding: '12px 28px',
            background: 'rgba(239, 68, 68, 0.25)',
          }}
        >
          <Zap size={22} color="#ef4444" />
          <span style={{ fontSize: 16, fontWeight: 800, color: '#fca5a5' }}>BITE! CÁ ĐÃ CẮN CÂU!</span>
          <button
            type="button"
            className="fishing-mash-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement)?.blur?.();
              hookFish();
            }}
            style={{ animation: 'pulse 0.5s infinite' }}
          >
            ⚡ GIẬT NGAY!{' '}
            <span className="kbd" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
              Space / E
            </span>
          </button>
        </div>
      )}

      {phase.kind === 'reeling' && (
        <div
          className={`fishing-mash-widget ${
            phase.thrashing ? 'fishing-reel-widget--thrash' : 'fishing-reel-widget--calm'
          }`}
        >
          <div className="fishing-reel-state">
            {phase.thrashing ? (
              <span
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#f87171' }}
              >
                <Zap size={16} /> CÁ ĐANG GIÃY — THẢ PHÍM RA!
              </span>
            ) : (
              <span
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#4ade80' }}
              >
                <Fish size={16} /> CÁ ĐUỐI SỨC — GIỮ Space/E ĐỂ THU DÂY!
              </span>
            )}
          </div>
          <div className="fishing-meter-row">
            <span className="fishing-meter-label">Đã thu</span>
            <div className="fishing-meter-track">
              <div
                className="fishing-meter-fill"
                style={{ width: `${Math.min(100, Math.max(0, phase.progress))}%` }}
              />
            </div>
            <span className="fishing-meter-value">{Math.round(phase.progress)}%</span>
          </div>
          <div className="fishing-meter-row">
            <span className="fishing-meter-label">Dây căng</span>
            <div className="fishing-meter-track fishing-tension-track">
              <div
                className="fishing-meter-fill fishing-tension-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, phase.tension))}%`,
                  opacity: phase.tension > 5 ? 1 : 0,
                }}
              />
            </div>
            <span className="fishing-meter-value">{Math.round(phase.tension)}%</span>
          </div>
          <button
            type="button"
            className="fishing-mash-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement)?.blur?.();
              setReelInput(true);
            }}
            onPointerUp={() => setReelInput(false)}
            onPointerLeave={() => setReelInput(false)}
            onPointerCancel={() => setReelInput(false)}
            style={
              phase.thrashing
                ? undefined
                : { background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)', borderColor: '#bbf7d0' }
            }
          >
            {phase.thrashing ? '🌊 CHỜ CÁ YÊN…' : reelHolding ? '⏳ ĐANG THU DÂY…' : '⚡ THU DÂY (GIỮ)'}{' '}
            <span className="kbd" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
              Space / E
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
                <div
                  className={`fish-3d-pedestal ${FISH_EFFECT_CLASS[phase.fishId] ?? ''}`}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    background:
                      'radial-gradient(circle at 50% 35%, rgba(56, 189, 248, 0.2), rgba(15, 23, 42, 0.9) 75%), linear-gradient(180deg, rgba(30, 41, 59, 0.6), rgba(15, 23, 42, 0.95))',
                  }}
                >
                  {(() => {
                    const { displayScale, baseWidth, baseHeight } = fishRenderDimensions(
                      phase.fishId,
                      phase.sizeCm,
                    );
                    return (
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
                    );
                  })()}
                </div>
                <div
                  className="fishing-angler-badge"
                  data-avatar-slot="angler"
                  data-frame-slot="angler"
                  role="img"
                  aria-label="Huy hiệu người câu cá"
                  title="Huy hiệu người câu cá"
                  style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    width: 68,
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <span
                    data-badge-frame
                    aria-hidden="true"
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: '50%',
                      padding: 3,
                      display: 'grid',
                      placeItems: 'center',
                      border: '1px solid rgba(253, 224, 71, 0.96)',
                      background: 'linear-gradient(145deg, #fde68a 0%, #b7791f 48%, #38bdf8 100%)',
                      boxShadow: '0 0 18px rgba(56, 189, 248, 0.35), 0 0 10px rgba(251, 191, 36, 0.35)',
                    }}
                  >
                    <span
                      data-avatar-emblem
                      aria-hidden="true"
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        display: 'grid',
                        placeItems: 'center',
                        border: '1px solid rgba(186, 230, 253, 0.42)',
                        background:
                          'radial-gradient(circle at 35% 25%, rgba(125, 211, 252, 0.28), transparent 45%), linear-gradient(150deg, #172554, #0f172a 72%)',
                        color: '#fde68a',
                        fontSize: 25,
                        lineHeight: 1,
                        textShadow: '0 0 12px rgba(251, 191, 36, 0.65)',
                      }}
                    >
                      🎣
                    </span>
                  </span>
                  <span
                    data-badge-title
                    aria-hidden="true"
                    style={{
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: 'rgba(15, 23, 42, 0.9)',
                      border: '1px solid rgba(125, 211, 252, 0.55)',
                      color: '#e0f2fe',
                      fontSize: 8,
                      fontWeight: 800,
                      letterSpacing: '0.1em',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    NGƯ DÂN
                  </span>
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
                    background: shadowInfo.hasCrown ? 'rgba(251, 191, 36, 0.25)' : 'rgba(56, 189, 248, 0.2)',
                    color: shadowInfo.hasCrown ? '#fbbf24' : '#38bdf8',
                    border: `1px solid ${shadowInfo.hasCrown ? '#f59e0b' : '#0284c7'}`,
                    fontWeight: 700,
                  }}
                >
                  {shadowInfo.hasCrown ? '👑 ' : ''}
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
            <p className="fishing-result-key-hint">
              Space/E quăng cần tiếp — F cất cá vào balo. Kết quả được giữ lại trong giỏ cá.
            </p>

            {phase.good ? <Reward coin={phase.coin ?? 0} fame={phase.fame ?? 0} /> : null}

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
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (run) void api('/activities/cancel', { body: { runId: run.runId } }).catch(() => undefined);
        close(null);
      }
      const n = Number(e.key);
      if (run && n >= 1 && n <= CAFE_INGREDIENTS.length) add(CAFE_INGREDIENTS[n - 1]!.id);
      if (!run && !busy && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        void start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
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
