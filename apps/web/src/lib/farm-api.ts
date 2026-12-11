import {
  ANIMALS,
  ARTISAN_RECIPES,
  BEEHIVE_CONFIG,
  CROP_QUALITIES,
  CROPS,
  FARM_HELPERS,
  FARM_PLOT_BEDS,
  FARM_VALLEY_PLOT_BEDS,
  FARM_ZONE_UNLOCKS,
  FERTILIZER_DEFS,
  getFarmItemMeta,
  getFarmPlotBed,
  isFarmProduceItem,
  isValleySubZone,
  ORCHARD_TREES,
  POND_FISHES,
  TRACTOR_TIERS,
  type ActiveTractorTier,
  type AnimalType,
  type ArtisanRecipeId,
  type ArtisanStationId,
  type CropDef,
  type CropQuality,
  type FarmFacilityId,
  type FarmHelperId,
  type FarmHelperScope,
  type FarmHelperSyncResult,
  type FarmPlotState,
  type FarmSnapshot,
  type FarmStateDelta,
  type FarmSubZoneId,
  type FarmToolId as GameFarmToolId,
  type FarmTractorState,
  type FarmTractorSweepResult,
  type FertilizerType,
  type FloatingMarketState,
  type MerchantBoatId,
  type OrchardTreeSpecies,
  type PondFishSpecies,
  type SprinklerTier,
  type TractorSweepMode,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { net } from '../game/net';
import { api, ApiError, newIdempotencyKey, num, type Me } from './api';
import { jitteredPollInterval } from './cooldown';
import { emitFarmRefresh, emitFarmVfx, FARM_REFRESH_EVENT, useFarmUi } from './farm-store';
import { qk, useRefreshEconomy } from './queries';
import { sanitizeDisplayText } from './sanitize';
import { play } from './sound';
import { useUi } from './store';

/** Live 1-second clock hook for smooth countdown timers across farm modals & HUD. */
export function useFarmClock(active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

export function formatDurationVi(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s <= 0) return 'Sẵn sàng';
  if (s < 60) return `${s}g`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m}p ${rem}g` : `${m}p`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h}h ${remM}p` : `${h}h`;
}

export function getItemDisplay(itemId: string): {
  name: string;
  description: string;
  icon: string;
  sellPrice: number;
  unit: string;
} {
  const meta = getFarmItemMeta(itemId);
  if (meta) {
    return {
      name: meta.name,
      description: meta.description,
      icon: meta.icon,
      sellPrice: meta.sellPrice,
      unit: meta.unit,
    };
  }
  return {
    name: itemId.replace(/^(item_|seed_|crop_|yield_|artisan_|orchard_|fish_pond_)/, '').replace(/_/g, ' '),
    description: '',
    icon: '📦',
    sellPrice: 0,
    unit: 'cái',
  };
}

export function getWarehouseStock(
  snapshot: FarmSnapshot | null | undefined,
  itemId: string,
  quality?: CropQuality,
): number {
  if (!snapshot?.warehouse?.items) return 0;
  return snapshot.warehouse.items.reduce((sum, item) => {
    if (item.itemId !== itemId) return sum;
    if (quality && item.quality !== quality) return sum;
    return sum + item.quantity;
  }, 0);
}

export function computeCropRoi(crop: CropDef): {
  avgYield: number;
  avgRevenue: number;
  avgProfit: number;
  profitPerMin: number;
  roiPct: number;
} {
  const avgYield = (crop.baseYieldMin + crop.baseYieldMax) / 2;
  const avgRevenue = Math.round(avgYield * crop.sellPrice);
  const avgProfit = avgRevenue - crop.seedPrice;
  const minutes = Math.max(0.5, crop.growthDurationSec / 60);
  const profitPerMin = Math.round((avgProfit / minutes) * 10) / 10;
  const roiPct = crop.seedPrice > 0 ? Math.round((avgProfit / crop.seedPrice) * 100) : 0;
  return { avgYield, avgRevenue, avgProfit, profitPerMin, roiPct };
}

export function isItemSellableProduce(itemId: string): boolean {
  return isFarmProduceItem(itemId);
}

/**
 * Filters candidate tractor sweep plot indices to those that are unlocked and eligible
 * for the active sweep mode, so UI previews match authoritative server eligibility.
 */
export function filterEligibleTractorPlots(
  mode: TractorSweepMode,
  candidateIndices: readonly number[],
  plots: readonly FarmPlotState[],
  seedItemId?: string | null,
): number[] {
  const byIdx = new Map(plots.map((p) => [p.plotIndex, p]));
  const seedCrop = seedItemId ? Object.values(CROPS).find((c) => c.seedItemId === seedItemId) : null;
  const out: number[] = [];
  for (const idx of candidateIndices) {
    const plot = byIdx.get(idx);
    if (!plot || !plot.isUnlocked) continue;
    if (mode === 'till') {
      if (!plot.isTilled && !plot.cropId) out.push(idx);
    } else if (mode === 'water') {
      if (!plot.isMoist && plot.growthStage !== 'mature' && (plot.isTilled || Boolean(plot.cropId))) {
        out.push(idx);
      }
    } else if (mode === 'harvest') {
      if (plot.cropId && plot.growthStage === 'mature') out.push(idx);
    } else if (mode === 'plant') {
      if (!plot.isTilled || plot.cropId || !seedCrop) continue;
      if (seedCrop.greenhouseOnly && plot.zoneId !== 'greenhouse') continue;
      if (seedCrop.valleyOnly && !isValleySubZone(plot.zoneId)) continue;
      out.push(idx);
    }
  }
  return out;
}

/**
 * Computes AoE neighboring unlocked plots within the same 4×3 plot bed
 * matching tool tiers: Lv1=1, Lv2=3 (horizontal row), Lv3=6 (2×3), Lv4=9 (3×3).
 */
export function getAoEPlotIndices(
  centerPlotIndex: number,
  aoeCount: number,
  plots: readonly FarmPlotState[],
  predicate?: (plot: FarmPlotState) => boolean,
): number[] {
  const centerPlot = plots.find((p) => p.plotIndex === centerPlotIndex);
  if (!centerPlot) return [centerPlotIndex];
  if (aoeCount <= 1) return [centerPlotIndex];

  const bed = getFarmPlotBed(centerPlotIndex);
  const rel = centerPlotIndex - bed.startIndex;
  const cCol = rel % bed.cols;
  const cRow = Math.floor(rel / bed.cols);

  const offsets: [number, number][] =
    aoeCount <= 3
      ? [
          [0, 0],
          [-1, 0],
          [1, 0],
        ]
      : aoeCount <= 6
        ? [
            [0, 0],
            [-1, 0],
            [1, 0],
            [0, 1],
            [-1, 1],
            [1, 1],
            [0, -1],
            [-1, -1],
            [1, -1],
          ]
        : [
            [0, 0],
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ];

  const result: number[] = [];
  for (const [dc, dr] of offsets) {
    if (result.length >= aoeCount) break;
    const nc = cCol + dc;
    const nr = cRow + dr;
    if (nc < 0 || nc >= bed.cols || nr < 0 || nr >= bed.rows) continue;
    const idx = bed.startIndex + nr * bed.cols + nc;
    const plot = plots.find((p) => p.plotIndex === idx);
    if (!plot || !plot.isUnlocked) continue;
    if (predicate && idx !== centerPlotIndex && !predicate(plot)) continue;
    result.push(idx);
  }
  return result.length > 0 ? result : [centerPlotIndex];
}

/**
 * Single authoritative TanStack Query hook for Farm state (owner or visitor).
 * Pass `subscribeRealtime = true` ONLY from the top-level `FarmHud` so realtime
 * listeners & store sync never duplicate across child panels or clobber a visited farm!
 */
export function useFarmSnapshot(
  ownerId: string | undefined,
  myUserId: string,
  enabled = true,
  subscribeRealtime = false,
) {
  const effectiveOwnerId = ownerId || myUserId;
  const isOwner = effectiveOwnerId === myUserId;
  const qc = useQueryClient();

  useEffect(() => {
    if (subscribeRealtime && enabled && effectiveOwnerId) {
      useFarmUi.getState().setActiveRoomOwnerId(effectiveOwnerId);
    }
  }, [subscribeRealtime, enabled, effectiveOwnerId]);

  const query = useQuery({
    queryKey: qk.farm(effectiveOwnerId),
    queryFn: () => api<FarmSnapshot>(isOwner ? '/api/farm/me' : `/api/farm/visit/${effectiveOwnerId}`),
    enabled: Boolean(enabled && effectiveOwnerId),
    refetchInterval: jitteredPollInterval(15_000),
    staleTime: 2_000,
  });

  useEffect(() => {
    if (!query.data) return;
    const activeOwner = useFarmUi.getState().activeRoomOwnerId;
    if (subscribeRealtime || !activeOwner || activeOwner === effectiveOwnerId) {
      useFarmUi.getState().setSnapshot(query.data);
    }
  }, [query.data, subscribeRealtime, effectiveOwnerId]);

  // Listen to local farm:refresh events and server-authoritative realtime deltas ONCE in FarmHud
  useEffect(() => {
    if (!subscribeRealtime || !enabled || !effectiveOwnerId) return;
    let timer: number | undefined;
    const scheduleInvalidate = (includeMarket = false) => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        void qc.invalidateQueries({ queryKey: qk.farm(effectiveOwnerId) });
        if (includeMarket) {
          void qc.invalidateQueries({ queryKey: qk.farmMarket(effectiveOwnerId) });
        }
      }, 220);
    };
    const onLocalRefresh = () => scheduleInvalidate(false);
    window.addEventListener(FARM_REFRESH_EVENT, onLocalRefresh);

    const offUpdated = net.onRoomMessage<{ kind?: string }>('farm:updated', (msg) => {
      scheduleInvalidate(msg?.kind === 'market');
    });
    const offDelta = net.onRoomMessage<FarmStateDelta>('farm:state_delta', (delta) => {
      scheduleInvalidate(delta?.kind === 'market');
      // Only show helper toast if another player performed the co-op action
      if (delta?.actorId && delta.actorId !== myUserId && delta.message) {
        const cleanMsg = sanitizeDisplayText(delta.message, { maxLen: 180 });
        if (cleanMsg) {
          useUi.getState().toast({
            kind: 'info',
            title: 'Hoạt động nông trại',
            body: cleanMsg,
          });
        }
      }
    });

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener(FARM_REFRESH_EVENT, onLocalRefresh);
      offUpdated();
      offDelta();
    };
  }, [subscribeRealtime, enabled, effectiveOwnerId, myUserId, qc]);

  return { ...query, effectiveOwnerId, isOwner };
}

/** Hydrated Floating Market Wharf query (enabled only while Market panel is open). */
export function useFloatingMarket(ownerId: string | undefined, enabled = true) {
  const effectiveOwnerId = ownerId || 'self';
  return useQuery({
    queryKey: qk.farmMarket(effectiveOwnerId),
    queryFn: () => api<FloatingMarketState>('/api/farm/market'),
    enabled: Boolean(enabled && ownerId),
    refetchInterval: jitteredPollInterval(25_000, 'http:farm_market'),
    staleTime: 3_000,
  });
}

export function useFarmActions(me: Me, ownerId?: string) {
  const effectiveOwnerId = ownerId || me.id;
  const qc = useQueryClient();
  const refreshEconomy = useRefreshEconomy();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const syncAfterMutation = useCallback(
    async (opts?: { economy?: boolean; daily?: boolean; resident?: boolean; market?: boolean }) => {
      await qc.invalidateQueries({ queryKey: qk.farm(effectiveOwnerId) });
      if (effectiveOwnerId !== me.id) {
        await qc.invalidateQueries({ queryKey: qk.farm(me.id) });
      }
      if (opts?.market) {
        void qc.invalidateQueries({ queryKey: qk.farmMarket(effectiveOwnerId) });
        if (effectiveOwnerId !== me.id) {
          void qc.invalidateQueries({ queryKey: qk.farmMarket(me.id) });
        }
      }
      if (opts?.economy !== false) {
        refreshEconomy();
      }
      if (opts?.daily !== false) {
        void qc.invalidateQueries({ queryKey: ['daily-hub'] });
      }
      if (opts?.resident) {
        void qc.invalidateQueries({ queryKey: ['resident'] });
      }
      emitFarmRefresh();
    },
    [effectiveOwnerId, me.id, qc, refreshEconomy],
  );

  const announceLevelUp = useCallback((prevLevel: number | undefined, nextLevel: number | undefined) => {
    if (prevLevel && nextLevel && nextLevel > prevLevel) {
      play('farm_level_up');
      useFarmUi.getState().pushFloatingReward(`🎉 Nông Trại Cấp ${nextLevel}!`, 'level');
      emitFarmVfx({ kind: 'level_up', text: `Cấp ${nextLevel}!` });
      useUi.getState().toast({
        kind: 'reward',
        title: `Lên Cấp Nông Trại Lv.${nextLevel}!`,
        body: 'Bạn vừa mở khóa thêm đặc quyền, tăng thưởng giá bán và cơ hội đột biến nông sản!',
      });
    }
  }, []);

  const run = useCallback(
    async <T>(key: string, fn: () => Promise<T>, errorTitle: string): Promise<T | null> => {
      setBusyKey(key);
      try {
        return await fn();
      } catch (err) {
        play('error');
        const message = err instanceof ApiError ? err.message : 'Thao tác nông trại thất bại.';
        useUi.getState().toast({ kind: 'error', title: errorTitle, body: message });
        return null;
      } finally {
        setBusyKey((cur) => (cur === key ? null : cur));
      }
    },
    [],
  );

  const unlockPlot = useCallback(
    (plotIndex: number) =>
      run(
        `unlock:${plotIndex}`,
        async () => {
          const res = await api<{ ok: boolean; plotIndex: number; coinBalance?: number }>(
            '/api/farm/plots/unlock',
            {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: { plotIndex },
            },
          );
          play('farm_unlock');
          emitFarmVfx({ kind: 'unlock', plotIndex, text: `Mở ô #${plotIndex + 1}` });
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã khai hoang Ô #${plotIndex + 1}!`,
            body: 'Bạn có thể xới đất và gieo hạt ngay lập tức.',
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể khai hoang ô đất',
      ),
    [run, syncAfterMutation],
  );

  const tillPlots = useCallback(
    (plotIndex: number, plotIndices?: number[]) =>
      run(
        `till:${plotIndex}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            plotIndices?: number[];
            tilledIndices?: number[];
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/plots/till', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { plotIndex, plotIndices },
          });
          play('farm_till');
          const indices = res.plotIndices ?? res.tilledIndices ?? plotIndices ?? [plotIndex];
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({ kind: 'till', plotIndex, plotIndices: indices });
          if (xpGain > 0) {
            useFarmUi.getState().pushFloatingReward(`+${xpGain} XP Xới đất`, 'xp');
          }
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể xới đất',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const plantPlots = useCallback(
    (
      plotIndex: number,
      seedItemId: string,
      opts?: {
        plotIndices?: number[];
        useFertilizer?: boolean;
        fertilizerType?: FertilizerType;
        farmOwnerId?: string;
      },
    ) =>
      run(
        `plant:${plotIndex}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            plotIndices?: number[];
            plantedIndices?: number[];
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/plots/plant', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: {
              plotIndex,
              plotIndices: opts?.plotIndices,
              seedItemId,
              useFertilizer: opts?.useFertilizer ?? Boolean(opts?.fertilizerType),
              fertilizerType: opts?.fertilizerType,
              farmOwnerId: opts?.farmOwnerId ?? effectiveOwnerId,
            },
          });
          play('farm_plant');
          const indices = res.plotIndices ?? res.plantedIndices ?? opts?.plotIndices ?? [plotIndex];
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          const itemName = getItemDisplay(seedItemId).name;
          emitFarmVfx({ kind: 'plant', plotIndex, plotIndices: indices, text: itemName });
          if (xpGain > 0) {
            useFarmUi.getState().pushFloatingReward(`+${xpGain} XP Gieo hạt`, 'xp');
          }
          useUi.getState().toast({
            kind: 'success',
            title:
              indices.length > 1
                ? `Đã gieo ${indices.length} ô đất!`
                : `Đã gieo hạt tại Ô #${plotIndex + 1}!`,
            body: itemName,
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể gieo hạt',
      ),
    [announceLevelUp, effectiveOwnerId, run, syncAfterMutation],
  );

  const waterPlots = useCallback(
    (plotIndex: number, plotIndices?: number[], targetOwnerId?: string) =>
      run(
        `water:${plotIndex}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            plotIndices?: number[];
            wateredIndices?: number[];
            isGuestHelper?: boolean;
            fameAwarded?: number;
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/plots/water', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: {
              plotIndex,
              plotIndices,
              farmOwnerId: targetOwnerId ?? effectiveOwnerId,
            },
          });
          play('farm_water');
          const indices = res.plotIndices ?? res.wateredIndices ?? plotIndices ?? [plotIndex];
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({ kind: 'water', plotIndex, plotIndices: indices });
          if (res.isGuestHelper) {
            if (res.fameAwarded) {
              useFarmUi.getState().pushFloatingReward(`+${res.fameAwarded} Danh tiếng`, 'fame');
            }
            useUi.getState().toast({
              kind: 'reward',
              title: 'Tưới nước giúp bạn bè!',
              body: res.fameAwarded
                ? `Bạn nhận được +${res.fameAwarded} Danh tiếng (Fame)!`
                : 'Đã tưới ẩm giúp nông trại bạn bè (đạt giới hạn Fame hôm nay).',
            });
          } else {
            if (xpGain > 0) {
              useFarmUi.getState().pushFloatingReward(`+${xpGain} XP Tưới nước`, 'xp');
            }
            useUi.getState().toast({
              kind: 'info',
              title:
                indices.length > 1
                  ? `Đã tưới ${indices.length} ô đất (+1.5× tốc độ)!`
                  : `Đã tưới ẩm Ô #${plotIndex + 1}!`,
            });
          }
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: Boolean(res.isGuestHelper) });
          return res;
        },
        'Không thể tưới nước',
      ),
    [announceLevelUp, effectiveOwnerId, run, syncAfterMutation],
  );

  const fertilizePlots = useCallback(
    (plotIndex: number, fertilizerType: FertilizerType, plotIndices?: number[]) =>
      run(
        `fert:${plotIndex}`,
        async () => {
          const res = await api<{
            ok: boolean;
            plotIndices?: number[];
            fertilizedIndices?: number[];
            xpEarned?: number;
            xpAwarded?: number;
          }>('/api/farm/plots/fertilize', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { plotIndex, plotIndices, fertilizerType },
          });
          play('farm_fertilize');
          const def = FERTILIZER_DEFS[fertilizerType];
          emitFarmVfx({
            kind: 'fertilize',
            plotIndex,
            plotIndices: res.plotIndices ?? res.fertilizedIndices ?? plotIndices ?? [plotIndex],
          });
          useUi.getState().toast({
            kind: 'success',
            title: `Đã bón ${def.name}!`,
            body: def.description,
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể bón phân',
      ),
    [run, syncAfterMutation],
  );

  const harvestPlots = useCallback(
    (plotIndex: number, plotIndices?: number[]) =>
      run(
        `harvest:${plotIndex}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            harvestedItem?: string;
            quantity?: number;
            totalQuantity?: number;
            quality?: CropQuality;
            results?: {
              plotIndex: number;
              harvestedItem?: string;
              itemId?: string;
              quantity: number;
              quality: CropQuality;
            }[];
            harvestedPlots?: { plotIndex: number; itemId: string; quantity: number; quality: CropQuality }[];
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/plots/harvest', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { plotIndex, plotIndices, farmOwnerId: effectiveOwnerId },
          });
          play('farm_harvest');
          const batch = res.results ?? res.harvestedPlots;
          const totalQty =
            res.totalQuantity ?? (batch ? batch.reduce((s, x) => s + x.quantity, 0) : (res.quantity ?? 1));
          const quality = batch?.[0]?.quality ?? res.quality ?? 'normal';
          const firstBatch = batch?.[0];
          const itemId =
            (firstBatch && 'harvestedItem' in firstBatch ? firstBatch.harvestedItem : undefined) ??
            firstBatch?.itemId ??
            res.harvestedItem ??
            '';
          const itemName = itemId ? getItemDisplay(itemId).name : 'Nông sản';
          const qLabel = quality !== 'normal' ? ` (${CROP_QUALITIES[quality].label})` : '';
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({
            kind: 'harvest',
            plotIndex,
            plotIndices: batch ? batch.map((b) => b.plotIndex) : (plotIndices ?? [plotIndex]),
            quality,
            text: `+${totalQty} ${itemName}`,
          });
          useFarmUi.getState().pushFloatingReward(`+${totalQty} ${itemName}${qLabel}`, 'item');
          if (xpGain > 0) {
            useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          }
          useUi.getState().toast({
            kind: 'reward',
            title: 'Thu hoạch bội thu!',
            body: `Thu được ${totalQty}× ${itemName}${qLabel} chuyển vào Kho Silo.`,
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false, resident: true });
          return res;
        },
        'Không thể thu hoạch',
      ),
    [announceLevelUp, effectiveOwnerId, run, syncAfterMutation],
  );

  const unlockZone = useCallback(
    (zoneId: FarmSubZoneId) =>
      run(
        `zone:${zoneId}`,
        async () => {
          const res = await api<{ ok: boolean; zoneId: FarmSubZoneId }>('/api/farm/zones/unlock', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { zoneId },
          });
          play('farm_unlock');
          const def = FARM_ZONE_UNLOCKS[zoneId];
          emitFarmVfx({ kind: 'unlock', text: def.label });
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã mở rộng ${def.label}!`,
            body: def.description,
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể mở rộng khu vực',
      ),
    [run, syncAfterMutation],
  );

  const installSprinkler = useCallback(
    (plotIndex: number, tier: SprinklerTier) =>
      run(
        `sprinkler:${plotIndex}`,
        async () => {
          const res = await api<{ ok: boolean; paidWithItem?: boolean }>('/api/farm/sprinklers/install', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { plotIndex, tier },
          });
          play('farm_water');
          emitFarmVfx({
            kind: 'water',
            plotIndex,
            text: tier === 2 ? 'Tưới Hoàng Kim 3×3' : 'Phun Sương 3 ô',
          });
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã lắp vòi tưới tại Ô #${plotIndex + 1}!`,
            body: tier === 2 ? 'Tự giữ ẩm 9 ô (3×3) & tăng +10% chất lượng.' : 'Tự giữ ẩm vĩnh viễn cụm 3 ô.',
          });
          await syncAfterMutation({ economy: !res.paidWithItem });
          return res;
        },
        'Không thể lắp vòi tưới',
      ),
    [run, syncAfterMutation],
  );

  const removeSprinkler = useCallback(
    (plotIndex: number) =>
      run(
        `sprinkler:remove:${plotIndex}`,
        async () => {
          const res = await api<{ ok: boolean; returnedItemId?: string }>('/api/farm/sprinklers/remove', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { plotIndex },
          });
          play('pop');
          useUi.getState().toast({
            kind: 'info',
            title: `Đã tháo vòi phun tại Ô #${plotIndex + 1}`,
            body: 'Vòi phun đã được cất lại vào Kho Silo để lắp ở vị trí khác!',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể tháo vòi tưới',
      ),
    [run, syncAfterMutation],
  );

  const refillWateringCan = useCallback(
    () =>
      run(
        'watering_can:refill',
        async () => {
          const res = await api<{
            ok: boolean;
            wateringCanCharges: number;
            wateringCanMaxCharges: number;
          }>('/api/farm/watering-can/refill', {
            method: 'POST',
            body: {},
          });
          play('farm_water');
          emitFarmVfx({
            kind: 'water',
            text: `🚿 Đầy nước (${res.wateringCanCharges}/${res.wateringCanMaxCharges})`,
          });
          useUi.getState().toast({
            kind: 'success',
            title: 'Đã múc đầy Bình Tưới Nước!',
            body: `Dung tích nước hiện tại: ${res.wateringCanCharges}/${res.wateringCanMaxCharges} lượt tưới (Miễn phí).`,
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể múc nước bình tưới',
      ),
    [run, syncAfterMutation],
  );

  const claimTutorialStep = useCallback(
    (step: number) =>
      run(
        `tutorial:claim:${step}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            step: number;
            coinEarned: number;
            xpEarned: number;
            level?: number;
          }>('/api/farm/tutorial/claim', {
            method: 'POST',
            body: { step },
          });
          play('farm_order_complete');
          if (res.coinEarned > 0)
            useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu`, 'coin');
          if (res.xpEarned > 0) useFarmUi.getState().pushFloatingReward(`+${res.xpEarned} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: `Hoàn thành Bước ${step}/5 Tân Thủ Nông Trại!`,
            body: `Nhận ngay +${num(res.coinEarned)} Xu & +${res.xpEarned} XP nông trại.`,
          });
          announceLevelUp(prevLv, res.level);
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể nhận thưởng hướng dẫn',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const dismissOfflineReport = useCallback(
    () =>
      run(
        'helpers:dismiss_report',
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/helpers/dismiss-report', {
            method: 'POST',
            body: {},
          });
          play('click');
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể đóng báo cáo trợ lý',
      ),
    [run, syncAfterMutation],
  );

  const plantOrchard = useCallback(
    (slotIndex: number, species: OrchardTreeSpecies) =>
      run(
        `orchard:plant:${slotIndex}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/orchard/plant', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { slotIndex, species },
          });
          play('farm_plant');
          const def = ORCHARD_TREES[species];
          useUi.getState().toast({
            kind: 'success',
            title: `Đã trồng ${def.name}!`,
            body: `Hố vườn #${slotIndex + 1} sẽ kết trái định kỳ sau khi trưởng thành.`,
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể trồng cây ăn trái',
      ),
    [run, syncAfterMutation],
  );

  const harvestOrchard = useCallback(
    (slotIndex: number, kind: 'orchard' | 'beehive' = 'orchard') =>
      run(
        `orchard:harvest:${kind}:${slotIndex}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            harvestedItem?: string;
            yieldItemId?: string;
            itemId?: string;
            quantity?: number;
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/orchard/harvest', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { slotIndex, kind },
          });
          play('farm_harvest');
          const resolvedId = res.harvestedItem ?? res.yieldItemId ?? res.itemId;
          const itemLabel = resolvedId
            ? getItemDisplay(resolvedId).name
            : kind === 'beehive'
              ? BEEHIVE_CONFIG.baseYieldName
              : 'Trái cây vườn nhà';
          const qty = res.quantity ?? 1;
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          useFarmUi.getState().pushFloatingReward(`+${qty} ${itemLabel}`, 'item');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: kind === 'beehive' ? 'Thu hoạch mật ong!' : 'Hái trái cây bội thu!',
            body: `Thu được ${qty}× ${itemLabel} vào Kho Silo.`,
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        kind === 'beehive' ? 'Không thể thu mật ong' : 'Không thể hái trái cây',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const installBeehive = useCallback(
    (slotIndex: number) =>
      run(
        `beehive:install:${slotIndex}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/orchard/plant', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { slotIndex, kind: 'beehive' },
          });
          play('farm_unlock');
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã đặt Thùng Ong #${slotIndex + 1}!`,
            body: 'Ong mật sẽ bắt đầu gom mật hoa rừng (trồng Hướng Dương/Sen Vàng để tạo Mật Hoàng Gia).',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể đặt thùng ong',
      ),
    [run, syncAfterMutation],
  );

  const removeOrchardTree = useCallback(
    (slotIndex: number, kind: 'orchard_tree' | 'beehive' = 'orchard_tree') =>
      run(
        `orchard:remove:${kind}:${slotIndex}`,
        async () => {
          const res = await api<{ ok: boolean; returnedItemId?: string | null }>('/api/farm/orchard/remove', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { slotIndex, kind },
          });
          play('pop');
          useUi.getState().toast({
            kind: 'info',
            title:
              kind === 'beehive'
                ? `Đã tháo Thùng Ong #${slotIndex + 1}`
                : `Đã đốn cây tại Hố #${slotIndex + 1}`,
            body:
              kind === 'beehive'
                ? 'Thùng ong đã được hoàn trả về Kho Silo.'
                : 'Hố vườn đã trống — bạn có thể trồng giống cây ăn trái mới!',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        kind === 'beehive' ? 'Không thể tháo thùng ong' : 'Không thể đốn cây ăn trái',
      ),
    [run, syncAfterMutation],
  );

  const buyShopItem = useCallback(
    (itemId: string, quantity: number) =>
      run(
        `buy:${itemId}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/shop/buy', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { itemId, quantity },
          });
          play('coin');
          const item = getItemDisplay(itemId);
          useUi.getState().toast({
            kind: 'reward',
            title: 'Mua vật tư thành công!',
            body: `Đã thêm ${quantity}× ${item.name} vào Kho Silo.`,
          });
          useUi
            .getState()
            .reactNpcDialogue(
              `Hạt giống và vật tư loại tuyển đó cháu! Đã chuyển ${quantity}× ${item.name} vào Kho Silo rồi nhé!`,
              'excited',
            );
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Giao dịch mua thất bại',
      ),
    [run, syncAfterMutation],
  );

  const sellProduce = useCallback(
    (itemId: string, quantity: number, contractId?: string, quality?: CropQuality) =>
      run(
        `sell:${contractId ?? itemId}`,
        async () => {
          const res = await api<{
            ok: boolean;
            coinEarned: number;
            fameEarned?: number;
            bonusPercent?: number;
          }>('/api/farm/shop/sell', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { itemId, quantity, contractId, ...(quality ? { quality } : {}) },
          });
          play(contractId ? 'farm_order_complete' : 'coin');
          useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu`, 'coin');
          if (res.fameEarned) {
            useFarmUi.getState().pushFloatingReward(`+${res.fameEarned} Danh tiếng`, 'fame');
          }
          useUi.getState().toast({
            kind: 'reward',
            title: contractId ? 'Giao hợp đồng thành công!' : 'Bán sỉ nông sản thành công!',
            body: `+${num(res.coinEarned)} Xu${res.fameEarned ? ` · +${res.fameEarned} Danh tiếng` : ''}`,
          });
          useUi
            .getState()
            .reactNpcDialogue(
              contractId
                ? `Hợp đồng giao đủ hàng chuẩn chất lượng! Bác chuyển ngay +${num(res.coinEarned)} Xu vào ví cho cháu đây!`
                : `Nông sản tươi ngon quá trời! Tiền bán +${num(res.coinEarned)} Xu bác đã trao gọn vào túi cháu rồi đó!`,
              'happy',
            );
          await syncAfterMutation({ economy: true, resident: true });
          return res;
        },
        'Giao dịch bán thất bại',
      ),
    [run, syncAfterMutation],
  );

  const shipBatch = useCallback(
    (items: { itemId: string; quality?: CropQuality; quantity: number }[]) =>
      run(
        'shipping:ship',
        async () => {
          // Backend schema caps shipping batches at 50 stacks per request; chunk automatically for large silos.
          const CHUNK_SIZE = 50;
          let totalCoin = 0;
          let totalXp = 0;
          for (let i = 0; i < items.length; i += CHUNK_SIZE) {
            const chunk = items.slice(i, i + CHUNK_SIZE);
            const res = await api<{
              ok: boolean;
              coinEarned: number;
              xpEarned?: number;
              xpAwarded?: number;
            }>('/api/farm/shipping/ship', {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: { items: chunk },
            });
            totalCoin += res.coinEarned ?? 0;
            totalXp += res.xpEarned ?? res.xpAwarded ?? 0;
          }
          play('farm_order_complete');
          emitFarmVfx({ kind: 'coin', text: `+${num(totalCoin)} Xu` });
          useFarmUi.getState().pushFloatingReward(`+${num(totalCoin)} Xu`, 'coin');
          if (totalXp > 0) useFarmUi.getState().pushFloatingReward(`+${totalXp} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Xuất hàng thành công!',
            body: `Thu về +${num(totalCoin)} Xu (đã tính thưởng chất lượng & Cấp độ Nông trại).`,
          });
          await syncAfterMutation({ economy: true });
          return { ok: true, coinEarned: totalCoin, xpEarned: totalXp };
        },
        'Không thể xuất hàng',
      ),
    [run, syncAfterMutation],
  );

  const fulfillOrder = useCallback(
    (orderId: string) =>
      run(
        `order:${orderId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            coinEarned: number;
            fameEarned?: number;
            xpEarned?: number;
            xpAwarded?: number;
            reputationEarned?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/orders/fulfill', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { orderId },
          });
          play('farm_order_complete');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({ kind: 'order_complete', text: `+${num(res.coinEarned)} Xu` });
          useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu`, 'coin');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          if (res.fameEarned) useFarmUi.getState().pushFloatingReward(`+${res.fameEarned} Fame`, 'fame');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Hoàn thành đơn hàng nông trại!',
            body: `+${num(res.coinEarned)} Xu${xpGain > 0 ? ` · +${xpGain} XP` : ''}${res.fameEarned ? ` · +${res.fameEarned} Danh tiếng` : ''}`,
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: true, resident: true });
          return res;
        },
        'Không thể giao đơn hàng',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const rerollOrders = useCallback(
    () =>
      run(
        'orders:reroll',
        async () => {
          const res = await api<{
            ok: boolean;
            rerolledCount: number;
            usedFreeReroll: boolean;
            coinSpent: number;
          }>('/api/farm/orders/reroll', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: {},
          });
          play('pop');
          useUi.getState().toast({
            kind: 'success',
            title: `Đã đổi mới ${res.rerolledCount} đơn hàng!`,
            body: res.usedFreeReroll
              ? 'Sử dụng lượt đổi miễn phí từ Uy tín Nông Trại!'
              : `Phí đổi mới: ${num(res.coinSpent)} Xu.`,
          });
          await syncAfterMutation({ economy: !res.usedFreeReroll });
          return res;
        },
        'Không thể đổi mới đơn hàng',
      ),
    [run, syncAfterMutation],
  );

  const raiseAnimal = useCallback(
    (stockItemId: string) =>
      run(
        `animal:raise:${stockItemId}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/care', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { kind: 'raise', id: stockItemId },
          });
          play('pop');
          useUi.getState().toast({
            kind: 'success',
            title: 'Đã thả vật nuôi vào chuồng!',
            body: getItemDisplay(stockItemId).name,
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể thả vật nuôi vào chuồng',
      ),
    [run, syncAfterMutation],
  );

  const buyAnimalDirect = useCallback(
    (animalType: AnimalType) =>
      run(
        `animal:buy:${animalType}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/animals/buy', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { animalType },
          });
          play('coin');
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã nhận nuôi ${ANIMALS[animalType].name}!`,
            body: 'Vật nuôi đã vào chuồng, hãy cho ăn & vuốt ve để tăng hạnh phúc.',
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể mua vật nuôi',
      ),
    [run, syncAfterMutation],
  );

  const sellAnimal = useCallback(
    (animalId: string, name?: string) =>
      run(
        `animal:sell:${animalId}`,
        async () => {
          const res = await api<{ ok: boolean; coinEarned: number; name?: string }>(
            '/api/farm/animals/sell',
            {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: { animalId },
            },
          );
          play('coin');
          useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu`, 'coin');
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã bán ${name ?? res.name ?? 'vật nuôi'}`,
            body: `Thu hồi +${num(res.coinEarned)} Xu (60% giá gốc) và giải phóng chỗ chuồng.`,
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể bán vật nuôi',
      ),
    [run, syncAfterMutation],
  );

  const feedAnimal = useCallback(
    (animalId: string, feedItemId: string) =>
      run(
        `animal:feed:${animalId}`,
        async () => {
          const res = await api<{ ok: boolean; xpEarned?: number; xpAwarded?: number }>(
            '/api/farm/animals/feed',
            {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: { animalId, feedItemId },
            },
          );
          play('pop');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể cho vật nuôi ăn',
      ),
    [run, syncAfterMutation],
  );

  const petAnimal = useCallback(
    (animalId: string, targetOwnerId?: string) =>
      run(
        `animal:pet:${animalId}`,
        async () => {
          const res = await api<{
            ok: boolean;
            happiness?: number;
            fameAwarded?: number;
            xpEarned?: number;
            xpAwarded?: number;
            isGuestHelper?: boolean;
          }>('/api/farm/animals/pet', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { animalId, farmOwnerId: targetOwnerId ?? effectiveOwnerId },
          });
          play('farm_pet');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({ kind: 'pet', text: '♥ Hạnh phúc!' });
          if (res.isGuestHelper && res.fameAwarded) {
            useFarmUi.getState().pushFloatingReward(`+${res.fameAwarded} Danh tiếng`, 'fame');
          } else if (xpGain > 0) {
            useFarmUi.getState().pushFloatingReward(`+${xpGain} XP ♥`, 'xp');
          }
          await syncAfterMutation({ economy: Boolean(res.isGuestHelper) });
          return res;
        },
        'Không thể vuốt ve vật nuôi',
      ),
    [effectiveOwnerId, run, syncAfterMutation],
  );

  const collectAnimal = useCallback(
    (animalId: string, yieldName?: string) =>
      run(
        `animal:collect:${animalId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            yieldItemId?: string;
            itemId?: string;
            quantity?: number;
            quality?: CropQuality;
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/animals/collect', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { animalId },
          });
          play('farm_animal_collect');
          const resolvedId = res.yieldItemId ?? res.itemId;
          const label = resolvedId ? getItemDisplay(resolvedId).name : (yieldName ?? 'Sản phẩm chăn nuôi');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          useFarmUi.getState().pushFloatingReward(`+${res.quantity ?? 1} ${label}`, 'item');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          emitFarmVfx({ kind: 'collect', text: label, quality: res.quality });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể thu sản phẩm chăn nuôi',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const stockPond = useCallback(
    (fishSpecies: PondFishSpecies) =>
      run(
        `pond:stock:${fishSpecies}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/pond/stock', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { fishSpecies },
          });
          play('splash');
          useUi.getState().toast({
            kind: 'success',
            title: `Đã thả ${POND_FISHES[fishSpecies].name} xuống ao!`,
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể thả cá giống',
      ),
    [run, syncAfterMutation],
  );

  const feedPondFish = useCallback(
    (fishId: string) =>
      run(
        `pond:feed:${fishId}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/pond/feed', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { fishId },
          });
          play('splash');
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể cho cá ao ăn',
      ),
    [run, syncAfterMutation],
  );

  const harvestPondFish = useCallback(
    (fishId: string, species?: PondFishSpecies) =>
      run(
        `pond:harvest:${fishId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            quantity?: number;
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/pond/harvest', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { fishId },
          });
          play('farm_harvest');
          const label = species ? POND_FISHES[species].name : 'Cá ao nhà';
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          useFarmUi.getState().pushFloatingReward(`+${res.quantity ?? 1} ${label}`, 'item');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể thu hoạch cá ao',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const startArtisan = useCallback(
    (stationId: ArtisanStationId, recipeId: ArtisanRecipeId, quantity = 1, quality?: CropQuality) =>
      run(
        `artisan:start:${recipeId}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/artisan/start', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: quality ? { stationId, recipeId, quantity, quality } : { stationId, recipeId, quantity },
          });
          play('farm_artisan_start');
          emitFarmVfx({ kind: 'artisan', text: ARTISAN_RECIPES[recipeId].name });
          useUi.getState().toast({
            kind: 'info',
            title: `Bắt đầu chế biến ${ARTISAN_RECIPES[recipeId].name}!`,
            body: 'Quay lại thu thành phẩm khi dây chuyền hoàn tất.',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể bắt đầu chế biến',
      ),
    [run, syncAfterMutation],
  );

  const collectArtisan = useCallback(
    (jobId: string, outputName?: string) =>
      run(
        `artisan:collect:${jobId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok: boolean;
            outputItemId?: string;
            quantity?: number;
            xpEarned?: number;
            xpAwarded?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/artisan/collect', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { jobId },
          });
          play('farm_artisan_done');
          const label = res.outputItemId
            ? getItemDisplay(res.outputItemId).name
            : (outputName ?? 'Đặc sản thủ công');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          useFarmUi.getState().pushFloatingReward(`+${res.quantity ?? 1} ${label}`, 'item');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Thu thành phẩm thủ công!',
            body: `Đã nhận ${res.quantity ?? 1}× ${label} vào Kho Silo.`,
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể nhận thành phẩm',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const cancelArtisan = useCallback(
    (jobId: string) =>
      run(
        `artisan:cancel:${jobId}`,
        async () => {
          const res = await api<{ ok: boolean }>('/api/farm/artisan/cancel', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { jobId },
          });
          play('click');
          useUi.getState().toast({
            kind: 'info',
            title: 'Đã hủy mẻ chế biến',
            body: 'Nguyên liệu đã được hoàn trả về Kho Silo.',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể hủy mẻ chế biến',
      ),
    [run, syncAfterMutation],
  );

  const upgradeTool = useCallback(
    (toolId: GameFarmToolId) =>
      run(
        `upgrade:tool:${toolId}`,
        async () => {
          const res = await api<{ ok: boolean; level?: number }>('/api/farm/upgrades/tool', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { toolId },
          });
          play('farm_unlock');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Nâng cấp nông cụ thành công!',
            body: `Phạm vi canh tác đã được mở rộng lên Cấp ${res.level ?? ''}!`,
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể nâng cấp nông cụ',
      ),
    [run, syncAfterMutation],
  );

  const upgradeFacility = useCallback(
    (facilityId: FarmFacilityId) =>
      run(
        `upgrade:facility:${facilityId}`,
        async () => {
          const res =
            facilityId === 'silo'
              ? await api<{ ok: boolean; newCapacity?: number }>('/api/farm/warehouse/upgrade', {
                  method: 'POST',
                  idempotencyKey: newIdempotencyKey(),
                })
              : await api<{ ok: boolean; level?: number }>('/api/farm/upgrades/facility', {
                  method: 'POST',
                  idempotencyKey: newIdempotencyKey(),
                  body: { facilityId },
                });
          play('farm_unlock');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Nâng cấp công trình thành công!',
            body: 'Trang trại của bạn ngày càng khang trang và năng suất hơn.',
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể nâng cấp công trình',
      ),
    [run, syncAfterMutation],
  );

  const updateSettings = useCallback(
    (isPublic: boolean, password?: string | null) =>
      run(
        'settings',
        async () => {
          const res = await api<{ ok: boolean; isPublic: boolean; hasPassword: boolean }>(
            '/api/farm/settings',
            {
              method: 'PUT',
              body: { isPublic, ...(password !== undefined ? { password } : {}) },
            },
          );
          play('pop');
          useUi.getState().toast({
            kind: 'success',
            title: 'Đã lưu cài đặt quyền riêng tư!',
            body: res.isPublic
              ? 'Bạn bè có thể ghé thăm và tưới nước hộ tự do.'
              : res.hasPassword
                ? 'Trang trại đang khóa bằng mã PIN.'
                : 'Trang trại đang đóng cửa với khách.',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể cập nhật cài đặt nông trại',
      ),
    [run, syncAfterMutation],
  );

  // ------------------------------------------------------------------ Farm 3.0: Tractor
  const unlockTractor = useCallback(
    () =>
      run(
        'tractor:unlock',
        async () => {
          const res = await api<{ ok?: boolean; tractor?: FarmTractorState }>('/api/farm/tractor/unlock', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: {},
          });
          play('farm_tractor_start');
          emitFarmVfx({ kind: 'unlock', text: '🚜 Máy Cày Lv.1!' });
          useUi.getState().toast({
            kind: 'reward',
            title: 'Mở khóa Máy Cày Nông Trang thành công!',
            body: 'Nhấn phím [T] bất kỳ lúc nào trong Nông Trại hoặc Thung Lũng Hoa để lên lái ngay.',
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể mở khóa Máy Cày',
      ),
    [run, syncAfterMutation],
  );

  const upgradeTractor = useCallback(
    () =>
      run(
        'tractor:upgrade',
        async () => {
          const res = await api<{ ok?: boolean; tractor?: FarmTractorState }>('/api/farm/tractor/upgrade', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: {},
          });
          play('farm_unlock');
          const tier = (res.tractor?.tier ?? 2) as ActiveTractorTier;
          const def = TRACTOR_TIERS[tier];
          emitFarmVfx({ kind: 'unlock', text: `🚜 ${def?.name ?? `Máy Cày Lv.${tier}`}` });
          useUi.getState().toast({
            kind: 'reward',
            title: `Nâng cấp Máy Cày lên Cấp ${tier}!`,
            body: def?.description ?? 'Bình nhiên liệu đã được đổ đầy và mở rộng vùng quét.',
          });
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể nâng cấp Máy Cày',
      ),
    [run, syncAfterMutation],
  );

  const refuelTractor = useCallback(
    (source: 'fuel_item' | 'coin', quantity = 1) =>
      run(
        `tractor:refuel:${source}`,
        async () => {
          const res = await api<{ ok?: boolean; fuelAdded?: number; tractor?: FarmTractorState }>(
            '/api/farm/tractor/refuel',
            {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: { source, quantity },
            },
          );
          play('farm_tractor_start');
          emitFarmVfx({ kind: 'tractor_refuel', text: `+${res.fuelAdded ?? 30} ⛽` });
          useUi.getState().toast({
            kind: 'success',
            title: 'Đã tiếp nhiên liệu Máy Cày!',
            body: res.tractor
              ? `Bình nhiên liệu hiện tại: ${res.tractor.fuel}/${res.tractor.maxFuel}.`
              : 'Máy cày đã sẵn sàng xuống đồng.',
          });
          await syncAfterMutation({ economy: source === 'coin' });
          return res;
        },
        'Không thể tiếp nhiên liệu',
      ),
    [run, syncAfterMutation],
  );

  const tractorSweep = useCallback(
    (payload: {
      mode: TractorSweepMode;
      plotIndices: number[];
      seedItemId?: string;
      fertilizerType?: FertilizerType;
    }) =>
      run(
        'tractor:sweep',
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<
            FarmTractorSweepResult & { ok?: boolean; level?: number; farmLevel?: number }
          >('/api/farm/tractor/sweep', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: payload,
          });
          play('farm_tractor_sweep');
          const cd = Number.isFinite(res.cooldownMs) ? res.cooldownMs : 1500;
          useFarmUi.getState().setTractorCooldownUntilMs(Date.now() + cd);

          const count = res.affectedPlots?.length ?? 0;
          const modeLabel =
            payload.mode === 'till'
              ? 'Xới đất'
              : payload.mode === 'water'
                ? 'Tưới ẩm'
                : payload.mode === 'plant'
                  ? 'Gieo hạt'
                  : 'Thu hoạch';
          emitFarmVfx({
            kind: 'tractor_sweep',
            sweepMode: payload.mode,
            mapKind: res.mapKind,
            plotIndices: res.affectedPlots,
            text: `🚜 ${modeLabel} ${count} ô`,
          });

          const totalHarvested = (res.harvestedItems ?? []).reduce((sum, it) => sum + it.quantity, 0);
          if (totalHarvested > 0) {
            useFarmUi.getState().pushFloatingReward(`+${totalHarvested} Nông sản 🚜`, 'item');
          }
          if (res.xpEarned > 0) {
            useFarmUi.getState().pushFloatingReward(`+${res.xpEarned} XP`, 'xp');
          }
          if (res.siloFullPaused) {
            useUi.getState().toast({
              kind: 'info',
              title: 'Kho Silo đã đầy — tạm dừng thu hoạch',
              body: `Máy cày đã xử lý ${count} ô an toàn. Hãy bán nông sản hoặc nâng cấp Kho Silo!`,
            });
          } else {
            useUi.getState().toast({
              kind: payload.mode === 'harvest' ? 'reward' : 'success',
              title: `Máy cày ${modeLabel.toLowerCase()} ${count} ô đất!`,
              body: `Tiêu hao ${res.fuelUsed} nhiên liệu · Còn ${res.fuelRemaining} ⛽${res.xpEarned ? ` · +${res.xpEarned} XP` : ''}`,
            });
          }
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false, resident: payload.mode === 'harvest' });
          return res;
        },
        'Máy cày không thể quét luống',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  // ------------------------------------------------------------------ Farm 3.0: Helpers & AI Scarecrow
  const hireHelper = useCallback(
    (helperId: FarmHelperId, useVoucher = false) =>
      run(
        `helper:hire:${helperId}`,
        async () => {
          const res = await api<{ ok?: boolean }>('/api/farm/helpers/hire', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { helperId, useVoucher },
          });
          play('farm_unlock');
          const def = FARM_HELPERS[helperId];
          useUi.getState().toast({
            kind: 'reward',
            title: `Đã kích hoạt ${def.name}!`,
            body: 'Trợ lý đã nhận ca 6 giờ và bắt đầu tuần tra nông trại.',
          });
          await syncAfterMutation({ economy: !useVoucher });
          return res;
        },
        'Không thể thuê trợ lý nông trại',
      ),
    [run, syncAfterMutation],
  );

  const renewHelper = useCallback(
    (helperId: FarmHelperId, useVoucher = false) =>
      run(
        `helper:renew:${helperId}`,
        async () => {
          const res = await api<{ ok?: boolean }>('/api/farm/helpers/renew', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { helperId, useVoucher },
          });
          play('pop');
          const def = FARM_HELPERS[helperId];
          useUi.getState().toast({
            kind: 'success',
            title: `Đã gia hạn ca cho ${def.name}!`,
            body: 'Cộng thêm +6 giờ làm việc và hồi đầy năng lượng.',
          });
          await syncAfterMutation({ economy: !useVoucher });
          return res;
        },
        'Không thể gia hạn ca trợ lý',
      ),
    [run, syncAfterMutation],
  );

  const upgradeHelper = useCallback(
    (helperId: FarmHelperId) =>
      run(
        `helper:upgrade:${helperId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok?: boolean;
            tier?: number;
            helper?: { tier?: number };
            xpEarned?: number;
            level?: number;
          }>('/api/farm/helpers/upgrade', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { helperId },
          });
          play('farm_unlock');
          const def = FARM_HELPERS[helperId];
          const nextTier = res.helper?.tier ?? res.tier;
          if (res.xpEarned) useFarmUi.getState().pushFloatingReward(`+${res.xpEarned} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: `Nâng cấp ${def.name} thành công!`,
            body: `Đã lên Cấp ${nextTier ?? ''} — tăng tốc chu kỳ làm việc và sức chứa năng lượng.`,
          });
          announceLevelUp(prevLv, res.level);
          await syncAfterMutation({ economy: true });
          return res;
        },
        'Không thể nâng cấp trợ lý',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const assignHelper = useCallback(
    (
      helperId: FarmHelperId,
      payload: { isActive: boolean; assignedScope: FarmHelperScope; replantSeedId?: string | null },
    ) =>
      run(
        `helper:assign:${helperId}`,
        async () => {
          const res = await api<{ ok?: boolean }>('/api/farm/helpers/assign', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { helperId, ...payload },
          });
          play('click');
          useUi.getState().toast({
            kind: 'info',
            title: `Đã cập nhật phân công ${FARM_HELPERS[helperId].name}`,
            body: payload.isActive ? 'Trợ lý đang hoạt động theo cấu hình mới.' : 'Trợ lý đang tạm nghỉ.',
          });
          await syncAfterMutation({ economy: false });
          return res;
        },
        'Không thể cập nhật phân công trợ lý',
      ),
    [run, syncAfterMutation],
  );

  const syncHelpers = useCallback(
    () =>
      run(
        'helper:sync',
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<FarmHelperSyncResult & { ok?: boolean; level?: number; farmLevel?: number }>(
            '/api/farm/helpers/sync',
            {
              method: 'POST',
              idempotencyKey: newIdempotencyKey(),
              body: {},
            },
          );
          play(res.syncedActions > 0 ? 'farm_helper_sync' : 'pop');
          const totalItems = (res.collectedItems ?? []).reduce((s, it) => s + it.quantity, 0);
          if (res.syncedActions > 0) {
            emitFarmVfx({
              kind: 'helper_work',
              text: totalItems > 0 ? `🤖 +${totalItems} Nông sản` : `🤖 ${res.syncedActions} công việc`,
            });
            if (totalItems > 0) {
              useFarmUi.getState().pushFloatingReward(`+${totalItems} Thu gom trợ lý`, 'item');
            }
            if (res.xpEarned > 0) {
              useFarmUi.getState().pushFloatingReward(`+${res.xpEarned} XP Trợ lý`, 'xp');
            }
          }
          const parts: string[] = [];
          if (res.wateredPlots > 0) parts.push(`Tưới ${res.wateredPlots} ô`);
          if (res.harvestedPlots > 0) parts.push(`Thu ${res.harvestedPlots} ô`);
          if (res.replantedPlots > 0) parts.push(`Gieo lại ${res.replantedPlots} ô`);
          if (res.animalActions > 0) parts.push(`Chăm thú ${res.animalActions} lượt`);
          if (res.orchardActions + res.beehiveActions > 0) {
            parts.push(`Vườn/Ong ${res.orchardActions + res.beehiveActions} lượt`);
          }
          useUi.getState().toast({
            kind: res.siloFullPaused ? 'info' : res.syncedActions > 0 ? 'reward' : 'info',
            title:
              res.syncedActions > 0
                ? `Đã đồng bộ ${res.syncedActions} công việc của trợ lý!`
                : 'Đội trợ lý đã được đồng bộ mới nhất',
            body:
              parts.length > 0
                ? `${parts.join(' · ')}${res.xpEarned ? ` · +${res.xpEarned} XP` : ''}${res.siloFullPaused ? ' (Kho Silo đầy nên tạm dừng thu thêm)' : ''}`
                : 'Hiện chưa có chu kỳ mới hoàn thành. Trợ lý sẽ tự động tích lũy theo ca làm việc.',
          });
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: false, resident: res.harvestedPlots > 0 });
          return res;
        },
        'Không thể đồng bộ trợ lý',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  // ------------------------------------------------------------------ Farm 3.0: Floating Market Wharf
  const sellFloatingMarketBulk = useCallback(
    (boatId: MerchantBoatId, items: { itemId: string; quality?: CropQuality; quantity: number }[]) =>
      run(
        `market:sell:${boatId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok?: boolean;
            coinEarned: number;
            totalItems?: number;
            xpEarned?: number;
            level?: number;
          }>('/api/farm/market/sell', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { boatId, items },
          });
          play('farm_boat_horn');
          emitFarmVfx({ kind: 'market_sale', text: `+${num(res.coinEarned)} Xu ⛵` });
          useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu Chợ Nổi`, 'coin');
          if (res.xpEarned) useFarmUi.getState().pushFloatingReward(`+${res.xpEarned} XP`, 'xp');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Bán nông sản giá đột biến thành công!',
            body: `Thu về +${num(res.coinEarned)} Xu từ Ghe Thương Lái Chợ Nổi${res.xpEarned ? ` · +${res.xpEarned} XP` : ''}.`,
          });
          useUi
            .getState()
            .reactNpcDialogue(
              `Chốt kèo Chợ Nổi cực hời! Chúc mừng thu về +${num(res.coinEarned)} Xu giá đột biến nhé!`,
              'excited',
            );
          announceLevelUp(prevLv, res.level);
          await syncAfterMutation({ economy: true, market: true });
          return res;
        },
        'Không thể bán hàng cho Ghe Chợ Nổi',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  const buyFloatingMarketSupply = useCallback(
    (boatId: MerchantBoatId, itemId: string, quantity: number) =>
      run(
        `market:buy:${boatId}:${itemId}`,
        async () => {
          const res = await api<{ ok?: boolean }>('/api/farm/market/buy', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { boatId, itemId, quantity },
          });
          play('coin');
          const disp = getItemDisplay(itemId);
          useUi.getState().toast({
            kind: 'reward',
            title: 'Mua vật tư Chợ Nổi thành công!',
            body: `Đã nhập ${quantity}× ${disp.name} vào Kho Silo.`,
          });
          useUi
            .getState()
            .reactNpcDialogue(
              `Hàng tuyển trên ghe đã giao gọn ${quantity}× ${disp.name} vào Kho Silo của trang trại rồi nhé!`,
              'happy',
            );
          await syncAfterMutation({ economy: true, market: true });
          return res;
        },
        'Không thể mua vật tư Chợ Nổi',
      ),
    [run, syncAfterMutation],
  );

  const fulfillBoatShipment = useCallback(
    (boatId: MerchantBoatId, orderId: string) =>
      run(
        `market:ship:${boatId}:${orderId}`,
        async () => {
          const prevLv = useFarmUi.getState().snapshot?.farm.level;
          const res = await api<{
            ok?: boolean;
            coinEarned: number;
            xpEarned?: number;
            xpAwarded?: number;
            fameEarned?: number;
            reputationEarned?: number;
            level?: number;
            farmLevel?: number;
          }>('/api/farm/market/ship-order', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: { boatId, orderId },
          });
          play('farm_boat_horn');
          const xpGain = res.xpEarned ?? res.xpAwarded ?? 0;
          emitFarmVfx({ kind: 'market_sale', text: `⛵ +${num(res.coinEarned)} Xu` });
          useFarmUi.getState().pushFloatingReward(`+${num(res.coinEarned)} Xu Chuyến Ghe`, 'coin');
          if (xpGain > 0) useFarmUi.getState().pushFloatingReward(`+${xpGain} XP`, 'xp');
          if (res.fameEarned) useFarmUi.getState().pushFloatingReward(`+${res.fameEarned} Fame`, 'fame');
          useUi.getState().toast({
            kind: 'reward',
            title: 'Hoàn tất chuyến hàng Chợ Nổi (+50%)!',
            body: `+${num(res.coinEarned)} Xu${xpGain > 0 ? ` · +${xpGain} XP` : ''}${res.fameEarned ? ` · +${res.fameEarned} Danh tiếng` : ''}`,
          });
          useUi
            .getState()
            .reactNpcDialogue(
              `Chuyến hàng +50% đã chất đầy khoang tàu! Cảm ơn trang trại — nhận ngay +${num(res.coinEarned)} Xu nhé!`,
              'excited',
            );
          announceLevelUp(prevLv, res.level ?? res.farmLevel);
          await syncAfterMutation({ economy: true, resident: true, market: true });
          return res;
        },
        'Không thể giao chuyến hàng Chợ Nổi',
      ),
    [announceLevelUp, run, syncAfterMutation],
  );

  return {
    busyKey,
    unlockPlot,
    tillPlots,
    plantPlots,
    waterPlots,
    fertilizePlots,
    harvestPlots,
    unlockZone,
    installSprinkler,
    removeSprinkler,
    refillWateringCan,
    claimTutorialStep,
    dismissOfflineReport,
    plantOrchard,
    harvestOrchard,
    installBeehive,
    removeOrchardTree,
    buyShopItem,
    sellProduce,
    shipBatch,
    fulfillOrder,
    rerollOrders,
    raiseAnimal,
    buyAnimalDirect,
    sellAnimal,
    feedAnimal,
    petAnimal,
    collectAnimal,
    stockPond,
    feedPondFish,
    harvestPondFish,
    startArtisan,
    collectArtisan,
    cancelArtisan,
    upgradeTool,
    upgradeFacility,
    updateSettings,
    unlockTractor,
    upgradeTractor,
    refuelTractor,
    tractorSweep,
    hireHelper,
    renewHelper,
    upgradeHelper,
    assignHelper,
    syncHelpers,
    sellFloatingMarketBulk,
    buyFloatingMarketSupply,
    fulfillBoatShipment,
  };
}

export const FARM_BED_LIST = [...FARM_PLOT_BEDS, ...FARM_VALLEY_PLOT_BEDS];
export const FARM_CROPS_LIST = Object.values(CROPS);
