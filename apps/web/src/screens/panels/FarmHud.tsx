import {
  BEEHIVE_CONFIG,
  CROPS,
  FARM_COLS,
  FARM_GARDEN,
  FARM_ROWS,
  FARM_TUTORIAL_STEPS,
  FARM_VALLEY_COLS,
  FARM_VALLEY_REQUIRED_LEVEL,
  FARM_VALLEY_ROWS,
  FARM_VALLEY_ZONES,
  FARM_ZONES,
  FERTILIZER_DEFS,
  getAnyFarmPlotRect,
  getCropGrowthProgress,
  getFarmPlotMapKind,
  getTractorSweepTargetPlots,
  getWeatherFarmBuff,
  ORCHARD_TREES,
  TILE,
  TRACTOR_SWEEP_MODES,
  TRACTOR_TIERS,
  type ActiveTractorTier,
  type CropId,
  type FarmMapKind,
  type FarmSnapshot,
  type FarmTractorRealtimeState,
  type FarmValleyZoneId,
  type FarmZoneId,
  type FertilizerType,
  type MerchantBoatId,
  type TractorSweepMode,
} from '@cozy/game-data';
import {
  Anchor,
  Award,
  Box,
  CloudRain,
  Cog,
  Globe,
  Lock,
  Map as MapIcon,
  ScrollText,
  Settings,
  Sparkles,
  Store,
  Sun,
  Tractor,
  Users,
  Wrench,
} from 'lucide-react';
import { getStateCallbacks } from 'colyseus.js';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { net } from '../../game/net';
import type { Me } from '../../lib/api';
import {
  filterEligibleTractorPlots,
  formatDurationVi,
  getAoEPlotIndices,
  getItemDisplay,
  getWarehouseStock,
  useFarmActions,
  useFarmClock,
  useFarmSnapshot,
} from '../../lib/farm-api';
import {
  fertilizerTypeFromItemId,
  getActiveFarmTool,
  useFarmUi,
  type FarmBarnTab,
  type FarmNearbyTarget,
} from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import './farm.css';

const FERTILIZER_CYCLE: readonly string[] = ['fertilizer_bio', 'fertilizer_worm', 'fertilizer_golden'];

const MINIMAP_COLORS: Partial<Record<FarmZoneId, string>> = {
  farm_gate: '#92400e',
  farm_valley_portal: '#db2777',
  farm_homestead: '#b45309',
  farm_orders: '#ca8a04',
  farm_shipping: '#a16207',
  farm_shop: '#d97706',
  farm_warehouse: '#78350f',
  farm_artisan: '#7c3aed',
  farm_pond: '#0284c7',
  farm_greenhouse: '#059669',
  farm_plots: '#65a30d',
  farm_orchard: '#15803d',
  farm_apiary: '#eab308',
  barn_poultry: '#b91c1c',
  barn_goat: '#9a3412',
  barn_pig: '#be185d',
  barn_cattle: '#4d7c0f',
};

const MINIMAP_SHORT_LABELS: Partial<Record<FarmZoneId, string>> = {
  farm_gate: '',
  farm_valley_portal: 'Hoa→',
  farm_homestead: 'Nhà',
  farm_orders: '',
  farm_shipping: '',
  farm_shop: 'Shop',
  farm_warehouse: 'Silo',
  farm_artisan: 'Xưởng',
  farm_pond: 'Ao Sen',
  farm_greenhouse: 'Nhà Kính',
  farm_plots: 'Ruộng',
  farm_orchard: 'Vườn',
  farm_apiary: 'Ong',
  barn_poultry: 'Gà/Vịt',
  barn_goat: 'Dê/Cừu',
  barn_pig: 'Heo',
  barn_cattle: 'Bò',
};

const VALLEY_MINIMAP_COLORS: Record<FarmValleyZoneId, string> = {
  valley_return_portal: '#b45309',
  valley_tractor_depot: '#dc2626',
  valley_helper_lodge: '#2563eb',
  valley_scarecrow_hub: '#7c3aed',
  valley_flower_terrace: '#db2777',
  valley_highland_terrace: '#15803d',
  valley_pavilion: '#d97706',
  valley_floating_market: '#0284c7',
};

const VALLEY_MINIMAP_LABELS: Record<FarmValleyZoneId, string> = {
  valley_return_portal: '←Về',
  valley_tractor_depot: 'Máy Cày',
  valley_helper_lodge: 'Trợ Lý',
  valley_scarecrow_hub: 'AI',
  valley_flower_terrace: 'Đồi Hoa',
  valley_highland_terrace: 'Trà/CP',
  valley_pavilion: 'Đình Hoa',
  valley_floating_market: 'Cảng',
};

const SHORT_SEED_LABELS: Record<string, string> = {
  seed_rice: 'Lúa',
  seed_carrot: 'Cà Rốt',
  seed_corn: 'Bắp Ngô',
  seed_watermelon: 'Dưa Hấu',
  seed_tomato: 'Cà Chua',
  seed_chili: 'Ớt Hiểm',
  seed_sunflower: 'H.Dương',
  seed_strawberry: 'Dâu Tây',
  seed_golden_lotus: 'Sen Vàng',
  seed_jasmine: 'Hoa Nhài',
  seed_lavender: 'OảiHương',
  seed_oolong_tea: 'TràOol',
  seed_robusta_coffee: 'Cà Phê',
  seed_velvet_rose: 'Hồng Cổ',
};

const TRACTOR_MODE_META: Record<
  TractorSweepMode,
  { key: string; icon: string; short: string; label: string }
> = {
  till: { key: '1', icon: '⛏️', short: 'Xới', label: 'Xới cả hàng' },
  water: { key: '2', icon: '💧', short: 'Tưới', label: 'Tưới cả luống' },
  plant: { key: '3', icon: '🌱', short: 'Gieo', label: 'Gieo cả luống' },
  harvest: { key: '4', icon: '🌾', short: 'Gặt', label: 'Gặt sạch luống' },
};

function shortSeedLabel(itemId: string | null): string {
  if (!itemId) return 'Trống';
  if (SHORT_SEED_LABELS[itemId]) return SHORT_SEED_LABELS[itemId]!;
  const crop = Object.values(CROPS).find((c) => c.seedItemId === itemId);
  if (!crop) return getItemDisplay(itemId).name.slice(0, 7);
  return crop.name.split(' ').slice(0, 2).join(' ');
}

function seedEmoji(itemId: string | null): string {
  switch (itemId) {
    case 'seed_rice':
      return '🌾';
    case 'seed_carrot':
      return '🥕';
    case 'seed_corn':
      return '🌽';
    case 'seed_watermelon':
      return '🍉';
    case 'seed_tomato':
      return '🍅';
    case 'seed_chili':
      return '🌶️';
    case 'seed_sunflower':
      return '🌻';
    case 'seed_strawberry':
      return '🍓';
    case 'seed_golden_lotus':
      return '🪷';
    case 'seed_jasmine':
      return '🌼';
    case 'seed_lavender':
      return '🪻';
    case 'seed_oolong_tea':
      return '🍵';
    case 'seed_robusta_coffee':
      return '☕';
    case 'seed_velvet_rose':
      return '🌹';
    default:
      return itemId ? getItemDisplay(itemId).icon : '🌱';
  }
}

function buildContextPrompt(
  target: FarmNearbyTarget | null,
  snapshot: FarmSnapshot | null,
  isOwner: boolean,
  activeSlot: number,
  pinnedSlots: Record<number, string | null>,
  activeFertilizerId: string | null,
  now: number,
): { title: string; subtitle: string; cta: string } | null {
  if (!target) return null;

  if (target.kind === 'gate') {
    return { title: 'Cổng Về Thị Trấn Biên Hòa', subtitle: 'Quay lại khu phố thị trấn', cta: 'Về thị trấn' };
  }

  if (target.kind === 'portal') {
    const dest = String(target.poiId ?? target.id);
    if (dest === 'valley_return_portal' || dest === 'farm') {
      return {
        title: 'Cổng Về Nông Trại Chính',
        subtitle: 'Quay lại khuôn viên Nông Trại 64×44 (giữ nguyên máy cày nếu đang lái)',
        cta: 'Về Nông Trại',
      };
    }
    return {
      title: 'Cổng Thung Lũng Hoa & Chợ Nổi',
      subtitle: 'Khám phá Đồi Hoa Lai, Máy Cày, Trợ Lý AI & Ghe Chợ Nổi',
      cta: 'Sang Thung Lũng',
    };
  }

  if (target.kind === 'tractor') {
    const tier = snapshot?.tractor?.tier ?? 0;
    return {
      title: tier >= 1 ? `Máy Cày Nông Trang Lv.${tier}` : 'Nhà Xe Máy Cày & Nhiên Liệu',
      subtitle:
        tier >= 1
          ? `Nhiên liệu ${snapshot?.tractor?.fuel ?? 0}/${snapshot?.tractor?.maxFuel ?? 100} · Nhấn [T] để lái ngay hoặc [E] mở Trạm`
          : 'Mở khóa Máy Cày Lv.1 để quét hàng/luống siêu tốc',
      cta: 'Mở Trạm Máy Cày',
    };
  }

  if (target.kind === 'helper' || target.kind === 'scarecrow') {
    return {
      title: target.label || 'Trợ Lý Nông Trại & Bù Nhìn AI',
      subtitle: target.sublabel ?? 'Thu gom kết quả tự động hóa, gia hạn ca & phân công',
      cta: 'Quản Lý Trợ Lý',
    };
  }

  if (target.kind === 'boat') {
    return {
      title: target.label || 'Ghe Thương Lái Chợ Nổi',
      subtitle: target.sublabel ?? 'Bán nông sản giá đột biến +35%–65% & mua vật tư quý',
      cta: 'Mở Chợ Nổi',
    };
  }

  if (target.kind === 'plot') {
    const plotIndex = Number(target.id);
    const plot = snapshot?.plots.find((p) => p.plotIndex === plotIndex);
    if (!plot) {
      return { title: `Ô Đất #${plotIndex + 1}`, subtitle: 'Mở bảng chi tiết ô đất', cta: 'Xem ô đất' };
    }
    if (!plot.isUnlocked) {
      const unlockLabel =
        plot.unlockPrice > 0
          ? `Chi phí mở khóa: ${plot.unlockPrice.toLocaleString('vi-VN')} Xu`
          : 'Mở khu vực tương ứng trong Nhà Chính để nhận miễn phí!';
      return {
        title: `Ô Đất #${plotIndex + 1} · Chưa khai hoang`,
        subtitle: isOwner ? unlockLabel : 'Chỉ chủ nông trại mới có thể khai hoang',
        cta: isOwner ? 'Khai hoang' : 'Xem',
      };
    }

    const tool = getActiveFarmTool({ activeSlot, pinnedSlots, activeFertilizerId, snapshot });

    if (plot.cropId && plot.plantedAt) {
      const cropDef = CROPS[plot.cropId as CropId];
      const prog = cropDef
        ? getCropGrowthProgress(
            plot.plantedAt,
            cropDef,
            {
              isFertilized: plot.isFertilized,
              fertilizerType: plot.fertilizerType,
              isMoist: plot.isMoist,
              weatherSpeedMultiplier: snapshot?.weatherBuff?.growthSpeedMultiplier,
              preferredZoneMatch: plot.preferredZoneBonus,
              accumulatedSec: plot.growthAccumulatedSec,
              growthUpdatedAtMs:
                plot.growthAccumulatedSec !== undefined && snapshot?.serverTime
                  ? Date.parse(snapshot.serverTime)
                  : undefined,
            },
            now,
          )
        : null;
      const isMature = plot.growthStage === 'mature' || prog?.stage === 'mature';
      if (isMature) {
        return {
          title: `Ô #${plotIndex + 1} · ${cropDef?.name ?? plot.cropId} (Chín 100%!)`,
          subtitle: isOwner
            ? tool.tool === 'scythe' && tool.aoeCount > 1
              ? `Liềm Lv.${snapshot?.farm.tools.scythe ?? 1}: Thu hoạch tối đa ${tool.aoeCount} ô chín cùng lúc`
              : 'Sẵn sàng thu hoạch vào Kho Silo'
            : 'Cây của chủ trang trại đã chín rộ',
          cta: isOwner ? 'Thu hoạch' : 'Xem',
        };
      }

      if (!plot.isMoist && (tool.tool === 'watering_can' || tool.tool === 'inspect' || !isOwner)) {
        return {
          title: `Ô #${plotIndex + 1} · ${cropDef?.name ?? plot.cropId} (${prog?.progressPct ?? plot.progressPct}%)`,
          subtitle: isOwner
            ? `Đất khô · Còn ${formatDurationVi(prog?.remainingSec ?? 0)} · Tưới để tăng 1.5× tốc độ`
            : 'Tưới nước hộ chủ trại nhận +15 Danh tiếng!',
          cta: isOwner ? 'Tưới nước' : 'Tưới hộ +Fame',
        };
      }

      if (tool.tool === 'fertilizer' && isOwner && !plot.isFertilized) {
        const fType = fertilizerTypeFromItemId(tool.itemId);
        return {
          title: `Ô #${plotIndex + 1} · ${cropDef?.name ?? plot.cropId}`,
          subtitle: `Bón ${FERTILIZER_DEFS[fType].name} cho ô đất này`,
          cta: 'Bón phân',
        };
      }

      return {
        title: `Ô #${plotIndex + 1} · ${cropDef?.name ?? plot.cropId} (${prog?.progressPct ?? plot.progressPct}%)`,
        subtitle: `Còn ${formatDurationVi(prog?.remainingSec ?? 0)} · ${plot.isMoist ? 'Đất ẩm (+1.5×)' : 'Đất khô'}`,
        cta: 'Chi tiết',
      };
    }

    if (!isOwner) {
      return {
        title: `Ô #${plotIndex + 1} · Đất trống`,
        subtitle:
          plot.isTilled && !plot.isMoist ? 'Có thể tưới ẩm giúp chủ trại (+15 Fame)' : 'Ô đất của chủ trại',
        cta: plot.isTilled && !plot.isMoist ? 'Tưới hộ +Fame' : 'Xem',
      };
    }

    if (tool.tool === 'hoe') {
      return {
        title: `Ô #${plotIndex + 1} · ${plot.isTilled ? 'Đã xới đất' : 'Đất chưa xới'}`,
        subtitle: `Cuốc Lv.${snapshot?.farm.tools.hoe ?? 1} · Xới tối đa ${tool.aoeCount} ô (+XP)`,
        cta: 'Xới đất',
      };
    }
    if (tool.tool === 'watering_can') {
      return {
        title: `Ô #${plotIndex + 1} · ${plot.isMoist ? 'Đất đã ẩm' : 'Đất khô'}`,
        subtitle: `Bình tưới Lv.${snapshot?.farm.tools.watering_can ?? 1} · Tưới tối đa ${tool.aoeCount} ô`,
        cta: 'Tưới nước',
      };
    }
    if (tool.tool === 'seed' && tool.itemId) {
      const stock = getWarehouseStock(snapshot, tool.itemId);
      const item = getItemDisplay(tool.itemId);
      if (!plot.isTilled) {
        return {
          title: `Ô #${plotIndex + 1} · Chưa cuốc đất`,
          subtitle: 'Đổi sang Cuốc [2] để xới đất trước khi gieo hạt giống!',
          cta: 'Đổi Cuốc [2]',
        };
      }
      return {
        title: `Ô #${plotIndex + 1} · Gieo ${item.name}`,
        subtitle:
          stock > 0 ? `Trong kho Silo còn ${stock} túi giống` : 'Hết hạt giống — nhấn E để mở Tiệm Bác Sáu',
        cta: stock > 0 ? 'Gieo ngay' : 'Mua giống',
      };
    }
    if (tool.tool === 'fertilizer') {
      const fType = fertilizerTypeFromItemId(tool.itemId);
      return {
        title: `Ô #${plotIndex + 1} · Bón lót ${FERTILIZER_DEFS[fType].name}`,
        subtitle: 'Hoặc nhấn 5–8 để chọn hạt giống gieo nhanh',
        cta: 'Bón phân',
      };
    }
    return {
      title: `Ô Đất #${plotIndex + 1} · ${plot.isTilled ? 'Đã cuốc · Sẵn sàng gieo' : 'Đất trống chưa cuốc'}`,
      subtitle: plot.isTilled
        ? 'Chọn hạt giống [5–8] hoặc nhấn E để mở bảng trồng trọt'
        : 'Chọn Cuốc [2] để xới đất trước khi gieo hạt!',
      cta: plot.isTilled ? 'Gieo trồng' : 'Mở ô đất',
    };
  }

  if (target.kind === 'orchard') {
    const slotIdx = Number(target.id);
    const slot = snapshot?.orchard?.find((o) => o.slotIndex === slotIdx);
    if (slot?.species) {
      const def = ORCHARD_TREES[slot.species];
      return {
        title: `Cây #${slotIdx + 1} · ${def.name}`,
        subtitle: slot.readyToHarvest
          ? 'Trái chín mọng — sẵn sàng thu hoạch!'
          : `Đang phát triển (${slot.progressPct}%)`,
        cta: slot.readyToHarvest && isOwner ? 'Hái trái' : 'Xem vườn',
      };
    }
    return {
      title: `Hố Vườn Ăn Trái #${slotIdx + 1}`,
      subtitle: 'Trồng cây xoài, cam sành, bưởi Tân Triều hoặc sầu riêng Ri6',
      cta: 'Trồng cây',
    };
  }

  if (target.kind === 'beehive') {
    const slotIdx = Number(target.id);
    const hive = snapshot?.beehives?.find((b) => b.slotIndex === slotIdx);
    if (hive?.installed) {
      return {
        title: `Thùng Ong #${slotIdx + 1} · ${hive.synergyActive ? BEEHIVE_CONFIG.royalYieldName : BEEHIVE_CONFIG.baseYieldName}`,
        subtitle: hive.readyToHarvest
          ? 'Mật đầy cầu ong — sẵn sàng quay mật!'
          : `Đang tạo mật (${hive.progressPct}%)`,
        cta: hive.readyToHarvest && isOwner ? 'Thu mật' : 'Xem trại ong',
      };
    }
    return {
      title: `Bệ Đặt Thùng Ong #${slotIdx + 1}`,
      subtitle: 'Lắp Thùng Ong Gỗ Langstroth để thu mật ong tự động',
      cta: 'Đặt thùng ong',
    };
  }

  return {
    title: target.label,
    subtitle: target.sublabel ?? target.actionHint ?? 'Nhấn E để tương tác',
    cta: target.actionHint ?? 'Mở',
  };
}

export function FarmHud({ me }: { me: Me }) {
  const room = useUi((s) => s.room);
  const panel = useUi((s) => s.panel);
  const activity = useUi((s) => s.activity);
  const weather = useUi((s) => s.weather);
  const setPanel = useUi((s) => s.setPanel);
  const setActivePlotIndex = useUi((s) => s.setActivePlotIndex);

  const mapKind: FarmMapKind = room.kind === 'farm_valley' ? 'farm_valley' : 'farm';

  const { data: snapshot, effectiveOwnerId, isOwner } = useFarmSnapshot(room.ownerId, me.id, true, true);
  const actions = useFarmActions(me, effectiveOwnerId);

  const activeSlot = useFarmUi((s) => s.activeSlot);
  const setActiveSlot = useFarmUi((s) => s.setActiveSlot);
  const pinnedSlots = useFarmUi((s) => s.pinnedSlots);
  const pinSlotItem = useFarmUi((s) => s.pinSlotItem);
  const activeFertilizerId = useFarmUi((s) => s.activeFertilizerId);
  const setActiveFertilizerId = useFarmUi((s) => s.setActiveFertilizerId);
  const toolGuidance = useFarmUi((s) => s.toolGuidance);
  const showToolGuidance = useFarmUi((s) => s.showToolGuidance);
  const nearbyTarget = useFarmUi((s) => s.nearbyTarget);
  const currentSubZone = useFarmUi((s) => s.currentSubZone);
  const minimapOpen = useFarmUi((s) => s.minimapOpen);
  const setMinimapOpen = useFarmUi((s) => s.setMinimapOpen);
  const floatingRewards = useFarmUi((s) => s.floatingRewards);

  // Farm 3.0 Tractor state
  const tractorDriving = useFarmUi((s) => s.tractorDriving);
  const tractorMode = useFarmUi((s) => s.tractorMode);
  const setTractorMode = useFarmUi((s) => s.setTractorMode);
  const tractorScope = useFarmUi((s) => s.tractorScope);
  const setTractorScope = useFarmUi((s) => s.setTractorScope);
  const tractorSeedItemId = useFarmUi((s) => s.tractorSeedItemId);
  const setTractorSeedItemId = useFarmUi((s) => s.setTractorSeedItemId);
  const tractorFertilizerType = useFarmUi((s) => s.tractorFertilizerType);
  const setTractorFertilizerType = useFarmUi((s) => s.setTractorFertilizerType);
  const tractorPreviewPlotIndices = useFarmUi((s) => s.tractorPreviewPlotIndices);
  const tractorCooldownUntilMs = useFarmUi((s) => s.tractorCooldownUntilMs);

  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [pickingTractorSeed, setPickingTractorSeed] = useState(false);
  const [minimapView, setMinimapView] = useState<FarmMapKind>(mapKind);
  const [guestCount, setGuestCount] = useState(0);
  const [artisanReadyEpoch, setArtisanReadyEpoch] = useState(0);
  const [tutorialCollapsed, setTutorialCollapsed] = useState(false);

  // Live co-op guest counter: strictly event-driven via players.onAdd / onRemove (+ 1 initial count)
  // so 20Hz Colyseus movement patches NEVER iterate peers or re-render FarmHud.
  useEffect(() => {
    let cleanupRoomListeners: (() => void) | null = null;
    const offRoom = net.onRoom((r) => {
      cleanupRoomListeners?.();
      cleanupRoomListeners = null;

      type RoomPlayerLike = { userId?: string; connected?: boolean };
      let lastGuests = -1;
      const countGuests = (stateOverride?: unknown) => {
        const st = (stateOverride ?? r.state) as { players?: Map<string, RoomPlayerLike> } | undefined;
        const players = st?.players;
        let guests = 0;
        if (players && typeof players.forEach === 'function') {
          players.forEach((p) => {
            if (!p || p.connected === false) return;
            if (!p.userId || p.userId !== effectiveOwnerId) {
              guests += 1;
            }
          });
        }
        if (guests !== lastGuests) {
          lastGuests = guests;
          setGuestCount(guests);
        }
      };

      countGuests();
      const unsubs: Array<() => void> = [];
      const playerUnsubs = new Map<string, () => void>();
      let hasEventDrivenPlayers = false;
      try {
        const $ = getStateCallbacks(r);
        if ($) {
          const playersCb = (
            $(r.state as never) as unknown as {
              players?: {
                onAdd?: (cb: (p: RoomPlayerLike, sid: string) => void, immediate?: boolean) => () => void;
                onRemove?: (cb: (p: RoomPlayerLike, sid: string) => void) => () => void;
              };
            }
          )?.players;
          if (playersCb?.onAdd && playersCb?.onRemove) {
            hasEventDrivenPlayers = true;
            unsubs.push(
              playersCb.onAdd((p, sid) => {
                countGuests();
                try {
                  const pCb = $(p as never) as unknown as {
                    listen?: (prop: string, cb: () => void) => () => void;
                  };
                  if (pCb?.listen) {
                    playerUnsubs.get(sid)?.();
                    playerUnsubs.set(
                      sid,
                      pCb.listen('connected', () => countGuests()),
                    );
                  }
                } catch {
                  // Ignore if field listener is unavailable on this schema object
                }
              }, true),
            );
            unsubs.push(
              playersCb.onRemove((_p, sid) => {
                playerUnsubs.get(sid)?.();
                playerUnsubs.delete(sid);
                countGuests();
              }),
            );
          }
        }
      } catch {
        // Fallback below when schema callbacks are unavailable
      }
      if (!hasEventDrivenPlayers) {
        // One-shot initial state hydration only — never attach a 20Hz onStateChange peer loop.
        const onInitialState = (state: unknown) => countGuests(state);
        r.onStateChange.once(onInitialState as never);
        unsubs.push(() => r.onStateChange.remove(onInitialState as never));
      }
      cleanupRoomListeners = () => {
        for (const fn of playerUnsubs.values()) fn();
        playerUnsubs.clear();
        for (const fn of unsubs) fn();
      };
    });

    return () => {
      cleanupRoomListeners?.();
      offRoom();
    };
  }, [effectiveOwnerId]);

  // Keep store activeFarmMap & minimap tab synced cleanly across farm <-> farm_valley transitions
  useEffect(() => {
    const farmUi = useFarmUi.getState();
    farmUi.setActiveFarmMap(mapKind);
    farmUi.resetTransientSubMapState();
    setMinimapView(mapKind);
  }, [mapKind]);

  // Reset entire session ONLY when leaving both farm rooms
  useEffect(() => {
    return () => {
      useFarmUi.getState().registerInteractHandler(null);
      useFarmUi.getState().resetFarmSession();
    };
  }, []);

  // Authoritative Colyseus Tractor state sync (works across portal handoff + reconnect)
  useEffect(() => {
    const applyRealtimeTractor = (st?: Partial<FarmTractorRealtimeState>) => {
      if (!st) return;
      const farmUi = useFarmUi.getState();
      if (typeof st.isDrivingTractor === 'boolean') {
        farmUi.setTractorDriving(st.isDrivingTractor);
      }
      if (typeof st.tractorTier === 'number') {
        farmUi.setTractorTier(st.tractorTier);
      }
      if (
        st.tractorMode === 'till' ||
        st.tractorMode === 'water' ||
        st.tractorMode === 'plant' ||
        st.tractorMode === 'harvest'
      ) {
        farmUi.setTractorMode(st.tractorMode);
      }
    };

    const offTractor = net.onRoomMessage<FarmTractorRealtimeState>('tractor:state', applyRealtimeTractor);
    const offRoom = net.onRoom((r) => {
      const state = r.state as { players?: Map<string, Partial<FarmTractorRealtimeState>> } | undefined;
      const selfPlayer = state?.players?.get(r.sessionId);
      if (selfPlayer) applyRealtimeTractor(selfPlayer);
    });
    return () => {
      offTractor();
      offRoom();
    };
  }, []);

  const tractor = snapshot?.tractor;
  const tractorTier = tractor?.tier ?? 0;
  const tractorUnlocked = tractorTier >= 1;
  const tractorDef = tractorUnlocked ? TRACTOR_TIERS[tractorTier as ActiveTractorTier] : null;
  const tractorFuel = tractor?.fuel ?? 0;
  const tractorMaxFuel = tractor?.maxFuel ?? 100;
  const tractorFuelPct = tractorMaxFuel > 0 ? Math.round((tractorFuel / tractorMaxFuel) * 100) : 0;

  // Resolve active candidate & eligible plots for Tractor Sweep
  const candidateTractorPlots = useMemo(() => {
    if (tractorPreviewPlotIndices.length > 0) return tractorPreviewPlotIndices;
    if (tractorUnlocked && nearbyTarget?.kind === 'plot') {
      const anchor = Number(nearbyTarget.id);
      if (Number.isInteger(anchor)) {
        return getTractorSweepTargetPlots(tractorTier as ActiveTractorTier, anchor, tractorScope);
      }
    }
    return [];
  }, [nearbyTarget, tractorPreviewPlotIndices, tractorScope, tractorTier, tractorUnlocked]);

  const eligibleTractorPlots = useMemo(() => {
    if (!snapshot || candidateTractorPlots.length === 0) return [];
    return filterEligibleTractorPlots(tractorMode, candidateTractorPlots, snapshot.plots, tractorSeedItemId);
  }, [candidateTractorPlots, snapshot, tractorMode, tractorSeedItemId]);

  const switchFarmSubMap = useCallback(
    (targetMap: FarmMapKind) => {
      if (targetMap === mapKind) return;
      if (targetMap === 'farm_valley') {
        const lv = snapshot?.farm.level ?? 1;
        if (lv < FARM_VALLEY_REQUIRED_LEVEL) {
          play('pop');
          useUi.getState().toast({
            kind: 'info',
            title: `Thung Lũng Hoa mở ở Cấp ${FARM_VALLEY_REQUIRED_LEVEL}`,
            body: `Nông trại hiện ở Lv.${lv}. Hãy trồng trọt & giao đơn để đạt Lv.${FARM_VALLEY_REQUIRED_LEVEL} mở khóa Thung Lũng Hoa & Chợ Nổi!`,
          });
          return;
        }
      }
      setMinimapOpen(false);
      play('farm_portal_warp');
      if (targetMap === 'farm_valley') {
        net.requestFarmPortalValley();
      } else {
        net.requestFarmPortalMain();
      }
    },
    [mapKind, setMinimapOpen, snapshot?.farm.level],
  );

  const toggleTractorMount = useCallback(() => {
    if (!isOwner) {
      useUi.getState().toast({
        kind: 'info',
        title: 'Chỉ chủ trang trại được lái Máy Cày',
        body: 'Bạn có thể tham quan Nhà Xe Máy Cày tại Thung Lũng Hoa!',
      });
      return;
    }
    if (!tractorUnlocked) {
      play('pop');
      setPanel('farm-tractor');
      useUi.getState().toast({
        kind: 'info',
        title: 'Chưa mở khóa Máy Cày',
        body: 'Mở khóa Máy Cày Nông Trang Lv.1 tại Trạm Máy Cày (yêu cầu Lv.3).',
      });
      return;
    }
    play('farm_tractor_start');
    setPickingSlot(null);
    setPickingTractorSeed(false);
    net.send('tractor:toggle', {});
  }, [isOwner, setPanel, tractorUnlocked]);

  const selectTractorMode = useCallback(
    (mode: TractorSweepMode) => {
      play('click');
      setTractorMode(mode);
      setPickingTractorSeed(false);
      net.send('tractor:mode', { mode });
    },
    [setTractorMode],
  );

  const executeTractorSweep = useCallback(() => {
    if (!isOwner || !tractorUnlocked || !tractorDef) return;
    if (actions.busyKey) return;
    if (Date.now() < useFarmUi.getState().tractorCooldownUntilMs) return;

    if (tractorFuel < tractorDef.fuelPerSweep) {
      play('error');
      useUi.getState().toast({
        kind: 'error',
        title: 'Máy cày sắp cạn nhiên liệu!',
        body: `Cần ${tractorDef.fuelPerSweep} nhiên liệu (hiện còn ${tractorFuel}). Đang mở Trạm Nhiên Liệu!`,
      });
      setPanel('farm-tractor');
      return;
    }

    if (tractorMode === 'plant') {
      if (!tractorSeedItemId) {
        setPickingTractorSeed(true);
        return;
      }
      const stock = getWarehouseStock(snapshot, tractorSeedItemId);
      if (stock <= 0) {
        play('error');
        useUi.getState().toast({
          kind: 'info',
          title: `Hết ${getItemDisplay(tractorSeedItemId).name}`,
          body: 'Hãy chọn loại hạt khác hoặc mua thêm hạt giống!',
        });
        setPickingTractorSeed(true);
        return;
      }
    }

    if (eligibleTractorPlots.length === 0) {
      play('pop');
      const modeName = TRACTOR_MODE_META[tractorMode].label;
      useUi.getState().toast({
        kind: 'info',
        title: `Chưa có ô đất hợp lệ để ${modeName.toLowerCase()}`,
        body: 'Lái Máy Cày áp sát luống đất đã mở khóa phù hợp với chế độ đang chọn rồi nhấn [Space].',
      });
      return;
    }

    void actions.tractorSweep({
      mode: tractorMode,
      plotIndices: eligibleTractorPlots,
      seedItemId: tractorMode === 'plant' ? (tractorSeedItemId ?? undefined) : undefined,
      fertilizerType: tractorMode === 'plant' ? (tractorFertilizerType ?? undefined) : undefined,
    });
  }, [
    actions,
    eligibleTractorPlots,
    isOwner,
    setPanel,
    snapshot,
    tractorDef,
    tractorFertilizerType,
    tractorFuel,
    tractorMode,
    tractorSeedItemId,
    tractorUnlocked,
  ]);

  const openPoi = useCallback(
    (poiId: string) => {
      play('pop');
      setMinimapOpen(false);
      const farmUi = useFarmUi.getState();
      switch (poiId) {
        case 'farm_valley_portal':
          switchFarmSubMap('farm_valley');
          return;
        case 'valley_return_portal':
          switchFarmSubMap('farm');
          return;
        case 'valley_tractor_depot':
        case 'tractor_depot':
          setPanel('farm-tractor');
          return;
        case 'valley_helper_lodge':
        case 'helper_lodge':
        case 'valley_scarecrow_hub':
        case 'scarecrow_hub':
          setPanel('farm-helpers');
          return;
        case 'valley_floating_market':
        case 'floating_market':
        case 'merchant_boat':
          setPanel('farm-market');
          return;
        case 'valley_flower_terrace':
        case 'valley_highland_terrace':
          farmUi.setUpgradesTab('zones');
          setPanel('farm-upgrades');
          return;
        case 'valley_pavilion':
          useUi.getState().toast({
            kind: 'info',
            title: 'Đình Vọng Hoa · Thung Lũng Hoa',
            body: 'Ngắm gió sông Đồng Nai, ngắm đoàn Ghe Chợ Nổi lấp lánh ánh đèn lồng về đêm.',
          });
          return;
        case 'farm_shop':
        case 'shop_bac_sau':
          setPanel('farm-shop');
          return;
        case 'farm_warehouse':
        case 'silo_warehouse':
          setPanel('farm-silo');
          return;
        case 'farm_artisan':
        case 'artisan_mill':
          setPanel('farm-artisan');
          return;
        case 'farm_orders':
        case 'order_board':
          farmUi.setOrderBoardTab('orders');
          setPanel('farm-orders');
          return;
        case 'farm_shipping':
        case 'shipping_bin':
          farmUi.setOrderBoardTab('shipping');
          setPanel('farm-orders');
          return;
        case 'farm_homestead':
        case 'homestead_house':
          farmUi.setUpgradesTab('tools');
          setPanel('farm-upgrades');
          return;
        case 'farm_greenhouse':
        case 'greenhouse':
          farmUi.setUpgradesTab('zones');
          setPanel('farm-upgrades');
          return;
        case 'farm_orchard':
        case 'orchard_grove':
        case 'farm_apiary':
        case 'apiary_yard':
          farmUi.setUpgradesTab('orchard');
          setPanel('farm-upgrades');
          return;
        case 'barn_poultry':
        case 'poultry_coop':
          farmUi.setBarnFacilityFilter('poultry_coop');
          setPanel('farm-barn');
          return;
        case 'barn_cattle':
        case 'cattle_pasture':
          farmUi.setBarnFacilityFilter('cattle_pasture');
          setPanel('farm-barn');
          return;
        case 'barn_pig':
        case 'pig_pen':
          farmUi.setBarnFacilityFilter('pig_pen');
          setPanel('farm-barn');
          return;
        case 'barn_goat':
        case 'goat_pen':
          farmUi.setBarnFacilityFilter('goat_pen');
          setPanel('farm-barn');
          return;
        case 'farm_pond':
        case 'aquaculture_pond': {
          const uiState = useFarmUi.getState();
          const tool = getActiveFarmTool(uiState);
          const charges = uiState.snapshot?.farm.wateringCanCharges ?? 24;
          const maxCharges = uiState.snapshot?.farm.wateringCanMaxCharges ?? 24;
          if (isOwner && tool.tool === 'watering_can' && charges < maxCharges) {
            void actions.refillWateringCan();
            return;
          }
          farmUi.setBarnFacilityFilter('pond');
          setPanel('farm-barn');
          return;
        }
        case 'farm_plots':
          farmUi.requestFarmWalk(33 * TILE, 26 * TILE);
          return;
        case 'farm_gate':
          farmUi.requestFarmWalk(2 * TILE, 16.5 * TILE, () => {
            void net.goTown(mapKind);
          });
          return;
        case 'well':
          if (isOwner) {
            void actions.refillWateringCan();
          } else {
            play('farm_water');
            useUi.getState().toast({
              kind: 'info',
              title: 'Giếng Nước Cổ Nông Trang',
              body: 'Dòng nước giếng ngầm mát trong giúp chủ nông trại múc đầy bình tưới miễn phí.',
            });
          }
          return;
        case 'bench':
          useUi.getState().toast({
            kind: 'info',
            title: 'Ghế Gỗ Dưới Giàn Hoa',
            body: 'Thư giãn ngắm nhìn nông trại Đồng Nai xanh mát.',
          });
          return;
        default:
          farmUi.setBarnFacilityFilter('all');
          setPanel('farm-barn');
      }
    },
    [actions, isOwner, mapKind, setMinimapOpen, setPanel, switchFarmSubMap],
  );

  // Unified React interaction handler for FarmScene & FarmValleyScene clicks + [E]
  const handleInteract = useCallback(
    (target: FarmNearbyTarget, opts?: { inspect?: boolean; shiftKey?: boolean }) => {
      const snap = useFarmUi.getState().snapshot;
      if (target.kind === 'gate') {
        play('pop');
        void net.goTown(mapKind);
        return;
      }

      if (target.kind === 'portal') {
        const dest = String(target.poiId ?? target.id);
        if (dest === 'valley_return_portal' || dest === 'farm') {
          switchFarmSubMap('farm');
        } else {
          switchFarmSubMap('farm_valley');
        }
        return;
      }

      if (target.kind === 'tractor') {
        play('pop');
        setPanel('farm-tractor');
        return;
      }

      if (target.kind === 'helper' || target.kind === 'scarecrow') {
        play('pop');
        useUi.getState().openNpcDialogue(String(target.id));
        return;
      }

      if (target.kind === 'boat') {
        play('farm_boat_horn');
        const boatId = (target.meta?.boatId ?? target.id) as MerchantBoatId | undefined;
        useFarmUi.getState().setActiveMarketBoatId(boatId ?? null);
        if (boatId) {
          useUi.getState().openNpcDialogue(boatId, { openShop: true });
        } else {
          setPanel('farm-market');
        }
        return;
      }

      if (target.kind === 'poi') {
        openPoi(String(target.poiId ?? target.id));
        return;
      }

      if (target.kind === 'orchard') {
        const slotIndex = Number(target.id);
        const slot = snap?.orchard?.find((o) => o.slotIndex === slotIndex);
        if (isOwner && slot?.readyToHarvest && !opts?.inspect && !opts?.shiftKey) {
          void actions.harvestOrchard(slotIndex, 'orchard');
          return;
        }
        useFarmUi.getState().setUpgradesTab('orchard');
        play('pop');
        setPanel('farm-upgrades');
        return;
      }

      if (target.kind === 'beehive') {
        const slotIndex = Number(target.id);
        const hive = snap?.beehives?.find((b) => b.slotIndex === slotIndex);
        if (isOwner && hive?.readyToHarvest && !opts?.inspect && !opts?.shiftKey) {
          void actions.harvestOrchard(slotIndex, 'beehive');
          return;
        }
        useFarmUi.getState().setUpgradesTab('orchard');
        play('pop');
        setPanel('farm-upgrades');
        return;
      }

      if (target.kind === 'animal') {
        const animalId = String(target.id);
        const animal = snap?.animals?.find((a) => a.id === animalId);
        if (animal && !opts?.inspect && !opts?.shiftKey) {
          if (isOwner && animal.yieldReady) {
            void actions.collectAnimal(animal.id);
            return;
          }
          if (animal.canPet) {
            void actions.petAnimal(animal.id, effectiveOwnerId);
            return;
          }
        }
        const facilityTab = (target.meta?.facility as FarmBarnTab | undefined) ?? 'all';
        useFarmUi.getState().setBarnFacilityFilter(facilityTab);
        play('pop');
        setPanel('farm-barn');
        return;
      }

      if (target.kind === 'plot') {
        const plotIndex = Number(target.id);
        const plot = snap?.plots.find((p) => p.plotIndex === plotIndex);
        if (!plot || opts?.inspect || opts?.shiftKey || !plot.isUnlocked) {
          play('pop');
          setActivePlotIndex(plotIndex);
          setPanel('farm-plot');
          return;
        }

        // If driving Tractor on owner's farm, clicking a plot triggers Tractor Sweep directly!
        if (isOwner && useFarmUi.getState().tractorDriving && tractorUnlocked) {
          executeTractorSweep();
          return;
        }

        if (!isOwner) {
          if (!plot.isMoist && plot.cropId && plot.growthStage !== 'mature') {
            void actions.waterPlots(plotIndex, [plotIndex], effectiveOwnerId);
          } else {
            play('pop');
            setActivePlotIndex(plotIndex);
            setPanel('farm-plot');
          }
          return;
        }

        const uiState = useFarmUi.getState();
        const tool = getActiveFarmTool(uiState);
        const plots = snap?.plots ?? [];
        const waterCharges = snap?.farm.wateringCanCharges ?? 24;

        if (tool.tool === 'inspect') {
          if (plot.growthStage === 'mature') {
            const scytheAoe = getActiveFarmTool({ ...uiState, activeSlot: 3 }).aoeCount;
            const targets = getAoEPlotIndices(plotIndex, scytheAoe, plots, (p) => p.growthStage === 'mature');
            void actions.harvestPlots(plotIndex, targets);
            return;
          }
          if (plot.cropId && !plot.isMoist && waterCharges > 0) {
            const waterAoe = getActiveFarmTool({ ...uiState, activeSlot: 2 }).aoeCount;
            const targets = getAoEPlotIndices(
              plotIndex,
              waterAoe,
              plots,
              (p) => !p.isMoist && p.growthStage !== 'mature' && (p.isTilled || Boolean(p.cropId)),
            );
            void actions.waterPlots(plotIndex, targets);
            return;
          }
          play('pop');
          setActivePlotIndex(plotIndex);
          setPanel('farm-plot');
          return;
        }

        if (tool.tool === 'hoe') {
          if (plot.cropId) {
            play('pop');
            setActivePlotIndex(plotIndex);
            setPanel('farm-plot');
            return;
          }
          if (plot.isTilled) {
            play('pop');
            showToolGuidance({
              message: `Ô #${plotIndex + 1} đã được xới sẵn! Chọn Hạt Giống [5–8] để gieo ngay.`,
              suggestedSlot: 4,
              suggestedLabel: 'Chọn Hạt Giống [5]',
            });
            return;
          }
          const targets = getAoEPlotIndices(plotIndex, tool.aoeCount, plots, (p) => !p.isTilled && !p.cropId);
          void actions.tillPlots(plotIndex, targets);
          return;
        }

        if (tool.tool === 'watering_can') {
          if (!plot.isTilled && !plot.cropId) {
            play('pop');
            showToolGuidance({
              message: `Ô #${plotIndex + 1} chưa được cuốc! Hãy dùng Cuốc [2] xới đất trước khi tưới.`,
              suggestedSlot: 1,
              suggestedLabel: 'Đổi sang Cuốc [2]',
            });
            return;
          }
          if (plot.growthStage === 'mature') {
            play('pop');
            showToolGuidance({
              message: `Cây tại Ô #${plotIndex + 1} đã chín 100%! Hãy dùng Liềm [4] để thu hoạch.`,
              suggestedSlot: 3,
              suggestedLabel: 'Đổi sang Liềm [4]',
            });
            return;
          }
          if (waterCharges <= 0) {
            play('error');
            useUi.getState().toast({
              kind: 'info',
              title: 'Bình tưới đã cạn nước (0)!',
              body: 'Đang dẫn bạn ra Giếng Nước Cổ để múc đầy miễn phí...',
            });
            const well = FARM_GARDEN.well;
            useFarmUi.getState().requestFarmWalk(well.x + well.w / 2, well.y + well.h + 14, () => {
              void actions.refillWateringCan();
            });
            return;
          }
          if (plot.isMoist) {
            play('pop');
            useUi.getState().toast({
              kind: 'info',
              title: `Ô #${plotIndex + 1} đã đủ độ ẩm`,
              body: 'Đất vẫn đang ẩm mát, không cần tưới thêm lúc này!',
            });
            return;
          }
          const targets = getAoEPlotIndices(
            plotIndex,
            tool.aoeCount,
            plots,
            (p) => !p.isMoist && p.growthStage !== 'mature' && (p.isTilled || Boolean(p.cropId)),
          );
          void actions.waterPlots(plotIndex, targets);
          return;
        }

        if (tool.tool === 'scythe') {
          const targets = getAoEPlotIndices(
            plotIndex,
            tool.aoeCount,
            plots,
            (p) => p.growthStage === 'mature',
          );
          const matureTargets = targets.filter(
            (idx) => plots.find((p) => p.plotIndex === idx)?.growthStage === 'mature',
          );
          if (matureTargets.length === 0) {
            play('pop');
            if (!plot.cropId) {
              showToolGuidance({
                message: `Ô #${plotIndex + 1} đang trống! Hãy Cuốc [2] rồi Gieo Hạt [5–8].`,
                suggestedSlot: plot.isTilled ? 4 : 1,
                suggestedLabel: plot.isTilled ? 'Chọn Hạt Giống [5]' : 'Đổi sang Cuốc [2]',
              });
            } else {
              useUi.getState().toast({
                kind: 'info',
                title: `Ô #${plotIndex + 1} chưa chín (${Math.round(plot.progressPct)}%)`,
                body: plot.isMoist
                  ? 'Hãy chờ cây trưởng thành 100% hoặc bón phân để thúc nhanh!'
                  : 'Cây đang khô — chọn Bình Tưới [3] để tăng tốc độ lớn 1.5×!',
              });
            }
            return;
          }
          void actions.harvestPlots(matureTargets[0]!, matureTargets);
          return;
        }

        if (tool.tool === 'fertilizer') {
          if (!plot.isTilled && !plot.cropId) {
            play('pop');
            showToolGuidance({
              message: `Ô #${plotIndex + 1} chưa được cuốc! Hãy chọn Cuốc [2] trước khi bón phân.`,
              suggestedSlot: 1,
              suggestedLabel: 'Đổi sang Cuốc [2]',
            });
            return;
          }
          const fertItem = tool.itemId ?? 'fertilizer_bio';
          const stock = getWarehouseStock(snap, fertItem);
          if (stock <= 0) {
            play('error');
            useUi.getState().toast({
              kind: 'info',
              title: `Hết ${getItemDisplay(fertItem).name}`,
              body: 'Đang mở Tiệm Bác Sáu để bạn bổ sung phân bón!',
            });
            setPanel('farm-shop');
            return;
          }
          void actions.fertilizePlots(plotIndex, fertilizerTypeFromItemId(fertItem));
          return;
        }

        if (tool.tool === 'seed') {
          if (plot.cropId) {
            if (plot.growthStage === 'mature') {
              showToolGuidance({
                message: `Cây tại Ô #${plotIndex + 1} đã chín rộ! Dùng Liềm [4] để thu hoạch.`,
                suggestedSlot: 3,
                suggestedLabel: 'Đổi sang Liềm [4]',
              });
            } else {
              play('pop');
              setActivePlotIndex(plotIndex);
              setPanel('farm-plot');
            }
            return;
          }
          if (!plot.isTilled) {
            play('pop');
            showToolGuidance({
              message: `Ô #${plotIndex + 1} chưa được cuốc! Chọn Cuốc [2] xới đất trước khi gieo hạt.`,
              suggestedSlot: 1,
              suggestedLabel: 'Đổi sang Cuốc [2]',
            });
            return;
          }
          if (!tool.itemId) {
            setPickingSlot(tool.slotIndex);
            return;
          }
          const stock = getWarehouseStock(snap, tool.itemId);
          if (stock <= 0) {
            play('error');
            useUi.getState().toast({
              kind: 'info',
              title: `Hết ${getItemDisplay(tool.itemId).name}`,
              body: 'Đang mở Tiệm Bác Sáu để bạn mua thêm hạt giống!',
            });
            setPanel('farm-shop');
            return;
          }
          // Support smooth AoE planting matching Hoe tier (capped by seed stock!)
          const targets = getAoEPlotIndices(
            plotIndex,
            Math.min(tool.aoeCount, stock),
            plots,
            (p) => p.isTilled && !p.cropId,
          ).slice(0, stock);
          void actions.plantPlots(plotIndex, tool.itemId, { plotIndices: targets });
        }
      }
    },
    [
      actions,
      effectiveOwnerId,
      executeTractorSweep,
      isOwner,
      mapKind,
      openPoi,
      setActivePlotIndex,
      setPanel,
      showToolGuidance,
      switchFarmSubMap,
      tractorUnlocked,
    ],
  );

  useEffect(() => {
    useFarmUi.getState().registerInteractHandler(handleInteract);
  }, [handleInteract]);

  // Global keyboard shortcuts inside Farm / Farm Valley: 1-9 hotbar, T tractor, Space/E sweep/interact, R mode, M mini-map, Esc popover
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable)
      ) {
        return;
      }
      if (panel || activity || useUi.getState().activeDialogue || document.querySelector('.backdrop')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (pickingSlot !== null || pickingTractorSeed || useFarmUi.getState().minimapOpen) {
          e.preventDefault();
          setPickingSlot(null);
          setPickingTractorSeed(false);
          setMinimapOpen(false);
        }
        return;
      }

      if ((e.key === 't' || e.key === 'T') && !e.repeat) {
        e.preventDefault();
        toggleTractorMount();
        return;
      }

      if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
        e.preventDefault();
        play('click');
        setMinimapOpen((v) => !v);
        return;
      }

      const driving = useFarmUi.getState().tractorDriving;
      if (driving) {
        if (e.key >= '1' && e.key <= '4' && !e.repeat) {
          e.preventDefault();
          const mode = TRACTOR_SWEEP_MODES[Number(e.key) - 1]!;
          selectTractorMode(mode);
          return;
        }
        if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
          e.preventDefault();
          const curIdx = TRACTOR_SWEEP_MODES.indexOf(useFarmUi.getState().tractorMode);
          const nextMode = TRACTOR_SWEEP_MODES[(curIdx + 1) % TRACTOR_SWEEP_MODES.length]!;
          selectTractorMode(nextMode);
          return;
        }
        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault();
          executeTractorSweep();
          return;
        }
        if ((e.key === 'e' || e.key === 'E') && !e.repeat) {
          const target = useFarmUi.getState().nearbyTarget;
          if (target && target.kind !== 'plot') {
            e.preventDefault();
            handleInteract(target, { shiftKey: e.shiftKey });
          } else {
            e.preventDefault();
            executeTractorSweep();
          }
          return;
        }
        return;
      }

      // On-foot 1-9 hotbar
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const idx = Number(e.key) - 1;
        play('click');
        if (idx === 8 && useFarmUi.getState().activeSlot === 8) {
          const cur = useFarmUi.getState().activeFertilizerId ?? 'fertilizer_bio';
          const next = FERTILIZER_CYCLE[(FERTILIZER_CYCLE.indexOf(cur) + 1) % FERTILIZER_CYCLE.length]!;
          setActiveFertilizerId(next);
        } else {
          setActiveSlot(idx);
        }
        setPickingSlot(null);
        return;
      }

      if ((e.key === 'e' || e.key === 'E') && !e.repeat) {
        const target = useFarmUi.getState().nearbyTarget;
        if (target) {
          e.preventDefault();
          handleInteract(target, { shiftKey: e.shiftKey });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    activity,
    executeTractorSweep,
    handleInteract,
    panel,
    pickingSlot,
    pickingTractorSeed,
    selectTractorMode,
    setActiveFertilizerId,
    setActiveSlot,
    setMinimapOpen,
    toggleTractorMount,
  ]);

  // Wake up radarItems ONLY at the exact moment the next processing artisan job completes (0Hz idle).
  const nextArtisanReadyAt = useMemo(() => {
    void artisanReadyEpoch;
    if (!snapshot?.artisanJobs?.length) return null;
    const nowMs = Date.now();
    let earliest: number | null = null;
    for (const j of snapshot.artisanJobs) {
      if (j.status !== 'processing') continue;
      const readyMs = Date.parse(j.readyAt);
      if (Number.isFinite(readyMs) && readyMs > nowMs && (earliest === null || readyMs < earliest)) {
        earliest = readyMs;
      }
    }
    return earliest;
  }, [artisanReadyEpoch, snapshot]);

  useEffect(() => {
    if (nextArtisanReadyAt === null) return;
    const delayMs = Math.max(50, Math.min(nextArtisanReadyAt - Date.now() + 50, 2_147_483_647));
    const id = window.setTimeout(() => setArtisanReadyEpoch((e) => e + 1), delayMs);
    return () => window.clearTimeout(id);
  }, [nextArtisanReadyAt]);

  // Ready status radar counters (prioritized, capped to 3 inline pills so 720p has zero overlap!)
  const radarItems = useMemo(() => {
    void artisanReadyEpoch;
    if (!snapshot) return [];
    const nowMs = Date.now();
    const items: { id: string; label: string; title: string; gold?: boolean; onClick: () => void }[] = [];

    const maxSurge = snapshot.floatingMarket?.maxSurgePct ?? 0;
    if (maxSurge > 0) {
      items.push({
        id: 'market',
        label: `⛵ +${maxSurge}%`,
        title: `Cảng Chợ Nổi đang có mặt hàng đột biến +${maxSurge}% Xu! Nhấn để mở Chợ Nổi.`,
        gold: true,
        onClick: () => {
          play('click');
          setPanel('farm-market');
        },
      });
    }

    const pendingCycles = snapshot.pendingHelperCycles ?? 0;
    if (isOwner && pendingCycles > 0) {
      items.push({
        id: 'helpers',
        label: `🤖 ${pendingCycles}`,
        title: `Trợ lý có ${pendingCycles} chu kỳ chờ đồng bộ kết quả — nhấn để thu gom!`,
        gold: true,
        onClick: () => {
          play('click');
          setPanel('farm-helpers');
        },
      });
    }

    const maturePlots = snapshot.plots.filter((p) => p.growthStage === 'mature');
    if (maturePlots.length > 0) {
      items.push({
        id: 'plots',
        label: `🌾 ${maturePlots.length}`,
        title: `${maturePlots.length} ô đất đã chín — chọn Liềm [4] & đi đến ô chín`,
        onClick: () => {
          play('click');
          setActiveSlot(3);
          const sameMapPlot = maturePlots.find((p) => getFarmPlotMapKind(p.plotIndex) === mapKind);
          if (sameMapPlot) {
            const rect = getAnyFarmPlotRect(sameMapPlot.plotIndex);
            useFarmUi.getState().requestFarmWalk(rect.x + rect.w / 2, rect.y + rect.h / 2);
          } else {
            switchFarmSubMap(mapKind === 'farm' ? 'farm_valley' : 'farm');
          }
        },
      });
    }

    const readyAnimalsCount = snapshot.animals.filter((a) => a.yieldReady).length;
    const readyPondCount = snapshot.pondFishes.filter((f) => f.readyToHarvest).length;
    const readyAnimals = readyAnimalsCount + readyPondCount;
    if (readyAnimals > 0) {
      items.push({
        id: 'animals',
        label: `🥚 ${readyAnimals}`,
        title: `${readyAnimals} vật nuôi/ao cá sẵn sàng thu hoạch`,
        onClick: () => {
          play('pop');
          useFarmUi.getState().setBarnFacilityFilter(readyAnimalsCount > 0 ? 'all' : 'pond');
          setPanel('farm-barn');
        },
      });
    }

    const readyArtisan = snapshot.artisanJobs.filter(
      (j) => j.status === 'ready' || (j.status === 'processing' && Date.parse(j.readyAt) <= nowMs),
    ).length;
    if (readyArtisan > 0) {
      items.push({
        id: 'artisan',
        label: `⚙️ ${readyArtisan}`,
        title: `${readyArtisan} mẻ đặc sản trong Xưởng đã hoàn tất`,
        gold: true,
        onClick: () => openPoi('farm_artisan'),
      });
    }

    const readyOrders = snapshot.orders.filter(
      (o) => !o.completed && o.items.every((req) => getWarehouseStock(snapshot, req.itemId) >= req.quantity),
    ).length;
    if (readyOrders > 0) {
      items.push({
        id: 'orders',
        label: `📜 ${readyOrders}`,
        title: `${readyOrders} đơn hàng có thể giao ngay`,
        gold: true,
        onClick: () => openPoi('farm_orders'),
      });
    }

    const readyOrchard =
      snapshot.orchard.filter((o) => o.readyToHarvest).length +
      snapshot.beehives.filter((b) => b.readyToHarvest).length;
    if (readyOrchard > 0) {
      items.push({
        id: 'orchard',
        label: `🍊 ${readyOrchard}`,
        title: `${readyOrchard} cây ăn trái / thùng ong sẵn sàng thu`,
        onClick: () => openPoi('farm_orchard'),
      });
    }

    return items;
  }, [artisanReadyEpoch, isOwner, mapKind, openPoi, setActiveSlot, setPanel, snapshot, switchFarmSubMap]);

  const visibleRadarItems = radarItems.slice(0, 3);
  const overflowRadarCount = Math.max(0, radarItems.length - 3);

  const weatherBuff = snapshot?.weatherBuff ?? getWeatherFarmBuff(weather.condition);
  const zoneLabel = useMemo(() => {
    if (mapKind === 'farm_valley') {
      return FARM_VALLEY_ZONES.find((z) => z.id === currentSubZone)?.label ?? 'Thung Lũng Hoa';
    }
    return FARM_ZONES.find((z) => z.id === currentSubZone)?.label ?? 'Khuôn Viên Nông Trại';
  }, [currentSubZone, mapKind]);

  const tools = snapshot?.farm.tools ?? { hoe: 1, watering_can: 1, scythe: 1 };
  const farmLevel = snapshot?.farm.level ?? 1;
  const currentLevelXp = snapshot?.farm.currentLevelXp ?? 0;
  const xpToNext = snapshot?.farm.xpToNext ?? 100;
  const xpPct = xpToNext > 0 ? Math.min(100, Math.round((currentLevelXp / xpToNext) * 100)) : 100;

  const availableSeeds = useMemo(
    () =>
      Object.values(CROPS).map((c) => ({
        itemId: c.seedItemId,
        name: c.name,
        valleyOnly: Boolean(c.valleyOnly),
        greenhouseOnly: Boolean(c.greenhouseOnly),
        stock: getWarehouseStock(snapshot, c.seedItemId),
      })),
    [snapshot],
  );

  const activeFertItem = activeFertilizerId ?? 'fertilizer_bio';
  const activeFertStock = getWarehouseStock(snapshot, activeFertItem);
  const activeFertDef = FERTILIZER_DEFS[fertilizerTypeFromItemId(activeFertItem)];
  const tractorSeedStock = tractorSeedItemId ? getWarehouseStock(snapshot, tractorSeedItemId) : 0;
  const wateringCanCharges = snapshot?.farm.wateringCanCharges ?? 24;
  const wateringCanMaxCharges = snapshot?.farm.wateringCanMaxCharges ?? 24;
  const wateringCanPct =
    wateringCanMaxCharges > 0 ? Math.round((wateringCanCharges / wateringCanMaxCharges) * 100) : 100;
  const valleyUnlocked = (snapshot?.farm.level ?? 1) >= FARM_VALLEY_REQUIRED_LEVEL;

  // 5-Step Beginner Onboarding Tutorial status
  const tutorialStep = snapshot?.farm.tutorialStep ?? 5;
  const activeTutorialDef =
    isOwner && snapshot && tutorialStep < FARM_TUTORIAL_STEPS.length
      ? FARM_TUTORIAL_STEPS[tutorialStep]
      : null;
  const tutorialStepReady = useMemo(() => {
    if (!activeTutorialDef || !snapshot) return false;
    const discovered = snapshot.discoveredItems?.length ?? 0;
    const tilledCount = snapshot.plots.filter((p) => p.isTilled || Boolean(p.cropId)).length;
    const plantedCount = snapshot.plots.filter((p) => Boolean(p.cropId)).length;
    const wateredCount = snapshot.plots.filter((p) => Boolean(p.wateredAt) || p.isMoist).length;
    const caredAnimalCount = snapshot.animals.filter((a) => Boolean(a.fedAt || a.pettedAt)).length;
    switch (activeTutorialDef.step) {
      case 1:
        return tilledCount >= 4 || discovered > 0;
      case 2:
        return plantedCount >= 4 || discovered > 0;
      case 3:
        return wateredCount >= 4 || discovered > 0;
      case 4:
        return caredAnimalCount >= 1;
      case 5:
        return discovered >= 1;
      default:
        return false;
    }
  }, [activeTutorialDef, snapshot]);

  const offlineReport = isOwner ? (snapshot?.offlineReport ?? null) : null;

  return (
    <>
      {/* Top-Left Farm Telemetry Bar (Zero-Wrap / Zero-Overlap at 1280x720 & 1920x1080) */}
      <div className="farm-hud-bar" role="region" aria-label="Thông số nông trại">
        <button
          type="button"
          className="farm-pill farm-pill-btn"
          onClick={() => {
            play('click');
            useFarmUi.getState().setUpgradesTab('tools');
            setPanel('farm-upgrades');
          }}
          title={`${snapshot?.farm.title ?? 'Nông Dân Khởi Nghiệp'} · Thưởng giá bán +${snapshot?.farm.sellBonusPct ?? 0}% · Nhấn để mở Nâng cấp`}
          aria-label={`Nông trại cấp ${farmLevel}, kinh nghiệm ${currentLevelXp} trên ${xpToNext}`}
        >
          <span className="farm-level-badge">LV.{farmLevel}</span>
          <div className="farm-xp-track" aria-hidden>
            <div className="farm-xp-fill" style={{ width: `${xpPct}%` }} />
          </div>
          <span className="tabular farm-pill-label-lg" style={{ fontSize: 11.5, color: '#d8d1e8' }}>
            {xpToNext > 0 ? `${currentLevelXp}/${xpToNext}` : 'MAX'}
          </span>
        </button>

        {/* Contextual Sub-Map Switcher Pill */}
        <div
          className="farm-submap-switch"
          role="group"
          aria-label="Chuyển đổi Nông Trại Chính và Thung Lũng Hoa"
        >
          <button
            type="button"
            className="farm-submap-btn"
            aria-pressed={mapKind === 'farm'}
            onClick={() => switchFarmSubMap('farm')}
            title="Nông Trại Chính (64×44)"
          >
            <span aria-hidden>🏡</span> Nông Trại
          </button>
          <button
            type="button"
            className="farm-submap-btn"
            aria-pressed={mapKind === 'farm_valley'}
            onClick={() => switchFarmSubMap('farm_valley')}
            title={
              valleyUnlocked
                ? 'Thung Lũng Hoa & Cảng Chợ Nổi Giao Thương (56×40)'
                : `Cần Nông Trại cấp ${FARM_VALLEY_REQUIRED_LEVEL} để mở Thung Lũng Hoa`
            }
          >
            <span aria-hidden>{valleyUnlocked ? '🌸' : '🔒'}</span> Thung Lũng
          </button>
        </div>

        {/* Combined Weather Buff + Current Sub-Zone Pill */}
        <div
          className={`farm-pill farm-weather-buff ${weatherBuff.autoWatersOutdoor ? 'is-rain' : ''}`}
          title={`${weatherBuff.label} — ${weatherBuff.description}`}
          aria-label={`Khu vực ${zoneLabel}, thời tiết ${weatherBuff.label}`}
        >
          {weatherBuff.autoWatersOutdoor ? (
            <CloudRain size={14} color="#38bdf8" aria-hidden />
          ) : (
            <Sun size={14} color="#fbbf24" aria-hidden />
          )}
          <span style={{ maxWidth: 145, overflow: 'hidden', textOverflow: 'ellipsis' }}>{zoneLabel}</span>
        </div>

        {isOwner ? (
          <button
            type="button"
            className="farm-pill farm-pill-btn"
            onClick={() => {
              play('click');
              useFarmUi.getState().setUpgradesTab('privacy');
              setPanel('farm-upgrades');
            }}
            title={
              snapshot?.farm.isPublic
                ? 'Công khai · Nhấn để cài đặt quyền riêng tư'
                : 'Riêng tư · Nhấn để cài đặt mã PIN'
            }
            aria-label={snapshot?.farm.isPublic ? 'Nông trại công khai' : 'Nông trại riêng tư'}
          >
            {snapshot?.farm.isPublic ? (
              <>
                <Globe size={14} color="#34d399" aria-hidden />
                <span className="farm-pill-label-lg">Công khai</span>
              </>
            ) : (
              <>
                <Lock size={14} color="#fbbf24" aria-hidden />
                <span className="farm-pill-label-lg">Riêng tư</span>
              </>
            )}
          </button>
        ) : (
          <div className="farm-pill farm-visitor-pill" role="status">
            <Award size={14} aria-hidden />
            <span>
              Khách · <span className="farm-pill-label-lg">Còn </span>
              {snapshot?.dailyCoopFameRemaining ?? 0}F
            </span>
          </div>
        )}

        {/* Compact Co-op Visitor & Watering Buff Pill whenever guests are present */}
        {guestCount > 0 ? (
          <div
            className="farm-pill farm-visitor-pill"
            role="status"
            aria-live="polite"
            title={`Có ${guestCount} khách đang tham quan vườn — Tưới nước phụ giúp cây lớn nhanh hơn 1.5× và nhận +15 Danh tiếng!`}
          >
            <span aria-hidden>👥</span>
            <span>
              {guestCount} khách đang thăm vườn
              <span className="farm-pill-label-lg"> · Tưới phụ +tốc độ lớn</span>
            </span>
          </div>
        ) : null}
      </div>

      {/* 5-Step Beginner Onboarding Tracker (Only shown to Owner until all 5 starter milestones claimed) */}
      {activeTutorialDef && !panel && !activity ? (
        <div
          className={`farm-tutorial-card ${tutorialCollapsed ? 'is-collapsed' : ''} ${tutorialStepReady ? 'is-ready' : ''}`}
          role="region"
          aria-label="Hướng dẫn nông trại tân thủ"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#fde047' }}>
              🌱 Tân Thủ ({activeTutorialDef.step}/5)
            </span>
            <button
              type="button"
              onClick={() => setTutorialCollapsed((c) => !c)}
              style={{
                background: 'none',
                border: 'none',
                color: '#cbd5e1',
                cursor: 'pointer',
                fontSize: 11,
                padding: '0 4px',
              }}
              aria-label={tutorialCollapsed ? 'Mở rộng hướng dẫn' : 'Thu gọn hướng dẫn'}
            >
              {tutorialCollapsed ? '▾' : '▴'}
            </button>
          </div>
          {!tutorialCollapsed ? (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700 }}>{activeTutorialDef.title}</div>
              <div style={{ fontSize: 11.5, color: '#d8d1e8', lineHeight: 1.35 }}>
                {activeTutorialDef.instruction}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginTop: 2,
                }}
              >
                <span style={{ fontSize: 11, color: '#a7f3d0', fontWeight: 700 }}>
                  🎁 +{activeTutorialDef.rewardCoin} Xu · +{activeTutorialDef.rewardXp} XP
                </span>
                {tutorialStepReady ? (
                  <button
                    type="button"
                    className="farm-context-btn"
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    disabled={Boolean(actions.busyKey)}
                    onClick={() => void actions.claimTutorialStep(activeTutorialDef.step)}
                  >
                    Nhận thưởng!
                  </button>
                ) : (
                  <button
                    type="button"
                    className="farm-qty-btn"
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                    onClick={() => {
                      play('click');
                      const step = activeTutorialDef.step;
                      const starterPlot = getAnyFarmPlotRect(0);
                      const plotX = (starterPlot.x + starterPlot.w / 2) * TILE;
                      const plotY = (starterPlot.y + starterPlot.h / 2) * TILE;
                      if (step === 1) {
                        setActiveSlot(1);
                        useFarmUi.getState().requestFarmWalk(plotX, plotY);
                      } else if (step === 2) {
                        setActiveSlot(4);
                        useFarmUi.getState().requestFarmWalk(plotX, plotY);
                      } else if (step === 3) {
                        setActiveSlot(2);
                        useFarmUi.getState().requestFarmWalk(plotX, plotY);
                      } else if (step === 4) {
                        useFarmUi.getState().setBarnFacilityFilter('poultry_coop');
                        setPanel('farm-barn');
                      } else {
                        useFarmUi.getState().setOrderBoardTab('shipping');
                        setPanel('farm-orders');
                      }
                    }}
                  >
                    🧭 Đi tới
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Offline Helper Summary Modal (Auto-catchup report when returning after being offline) */}
      {offlineReport && !panel && !activity ? (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Báo cáo Trợ Lý khi bạn vắng mặt"
          style={{ zIndex: 60 }}
        >
          <div className="farm-minimap-card" style={{ width: 390, maxWidth: '92vw', padding: 18, gap: 12 }}>
            <div className="farm-minimap-head">
              <span style={{ fontSize: 15, fontWeight: 800, color: '#fde047' }}>
                🤖 Báo Cáo Trợ Lý Ngoại Tuyến
              </span>
              <span style={{ fontSize: 11.5, color: '#a7f3d0', fontWeight: 700 }}>
                {offlineReport.totalActions} lượt việc
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.45 }}>
              Trong lúc bạn nghỉ ngơi ({offlineReport.elapsedMinutes} phút), đội trợ lý nông trại đã chăm chỉ
              hoàn thành:
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: 8,
                fontSize: 12,
              }}
            >
              {offlineReport.wateredPlots > 0 ? (
                <div className="farm-pill">💧 Tưới ẩm: {offlineReport.wateredPlots} ô</div>
              ) : null}
              {offlineReport.harvestedPlots > 0 ? (
                <div className="farm-pill">🌾 Thu hoạch: {offlineReport.harvestedPlots} ô</div>
              ) : null}
              {offlineReport.replantedPlots > 0 ? (
                <div className="farm-pill">🌱 Gieo lại: {offlineReport.replantedPlots} ô</div>
              ) : null}
              {offlineReport.fedAnimals + offlineReport.collectedAnimals > 0 ? (
                <div className="farm-pill">
                  🐄 Chăm thú: {offlineReport.fedAnimals + offlineReport.collectedAnimals} lượt
                </div>
              ) : null}
              {offlineReport.harvestedOrchards + offlineReport.harvestedBeehives > 0 ? (
                <div className="farm-pill">
                  🍊 Vườn & Ong: {offlineReport.harvestedOrchards + offlineReport.harvestedBeehives} lượt
                </div>
              ) : null}
              {offlineReport.xpEarned > 0 ? (
                <div className="farm-pill" style={{ color: '#fde047' }}>
                  ✨ Tổng thưởng: +{offlineReport.xpEarned} XP
                </div>
              ) : null}
            </div>
            {offlineReport.siloFullPaused ? (
              <div style={{ fontSize: 11.5, color: '#fca5a5' }}>
                ⚠️ Kho Silo đã đầy trong quá trình thu hoạch nên trợ lý tạm dừng thu thêm.
              </div>
            ) : null}
            <button
              type="button"
              className="farm-context-btn"
              style={{ width: '100%', justifyContent: 'center', padding: '9px 14px' }}
              disabled={Boolean(actions.busyKey)}
              onClick={() => void actions.dismissOfflineReport()}
            >
              Đã hiểu · Tiếp tục canh tác
            </button>
          </div>
        </div>
      ) : null}

      {/* Top-Right Status Radar (Capped <= 3 inline pills) & Dual-Map Collapsible Mini-Map */}
      <div className="farm-radar-wrap" role="region" aria-label="Bản đồ và thông báo nông trại">
        <div className="farm-radar-row">
          {visibleRadarItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`farm-ready-pill ${item.gold ? 'is-gold' : ''}`}
              onClick={item.onClick}
              title={item.title}
            >
              {item.label}
            </button>
          ))}
          {overflowRadarCount > 0 ? (
            <button
              type="button"
              className="farm-ready-pill"
              onClick={() => {
                play('click');
                setMinimapOpen(true);
              }}
              title={`Còn ${overflowRadarCount} mục sẵn sàng khác — mở Bản đồ`}
            >
              +{overflowRadarCount}
            </button>
          ) : null}
          <button
            type="button"
            className="farm-pill farm-pill-btn"
            aria-expanded={minimapOpen}
            onClick={() => {
              play('click');
              setMinimapOpen((v) => !v);
            }}
            title="Ẩn / hiện bản đồ 2 khu vực (Phím M)"
          >
            <MapIcon size={14} color="#fbbf24" aria-hidden />
            <span className="farm-pill-label-lg">Bản đồ</span>
            <span className="farm-kbd">M</span>
          </button>
        </div>

        {minimapOpen ? (
          <div className="farm-minimap-card" role="region" aria-label="Bản đồ thu nhỏ 2 khu vực nông trại">
            <div className="farm-minimap-head">
              <span style={{ whiteSpace: 'nowrap' }}>
                {minimapView === 'farm' ? '🏡 Nông Trại 64×44' : '🌸 Thung Lũng 56×40'}
              </span>
              <span
                className="tabular"
                style={{ fontSize: 11, color: '#cbd5e1', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                {snapshot
                  ? `${snapshot.plots.filter((p) => p.isUnlocked).length}/${snapshot.plots.length} ô`
                  : ''}
              </span>
            </div>

            {/* Dual-Map Selector Tabs inside Mini-Map */}
            <div className="farm-minimap-tabs" role="tablist" aria-label="Chọn bản đồ hiển thị">
              <button
                type="button"
                role="tab"
                aria-selected={minimapView === 'farm'}
                onClick={() => {
                  play('click');
                  setMinimapView('farm');
                }}
              >
                🏡 Nông Trại
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={minimapView === 'farm_valley'}
                onClick={() => {
                  play('click');
                  setMinimapView('farm_valley');
                }}
              >
                🌸 Thung Lũng
              </button>
            </div>

            {/* Mini-Map Canvas */}
            {minimapView === 'farm' ? (
              <div className="farm-minimap-canvas">
                {FARM_ZONES.map((z) => {
                  const leftPct = (z.rect.x / (FARM_COLS * TILE)) * 100;
                  const topPct = (z.rect.y / (FARM_ROWS * TILE)) * 100;
                  const widthPct = Math.max(4, (z.rect.w / (FARM_COLS * TILE)) * 100);
                  const heightPct = Math.max(5, (z.rect.h / (FARM_ROWS * TILE)) * 100);
                  const showText = widthPct >= 7 && heightPct >= 8;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      className={`farm-minimap-zone ${mapKind === 'farm' && currentSubZone === z.id ? 'is-active' : ''}`}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        background: MINIMAP_COLORS[z.id] ?? '#475569',
                      }}
                      title={`${z.label} — ${z.prompt}`}
                      aria-label={`${z.label}: ${z.prompt}`}
                      onClick={() => openPoi(z.id)}
                    >
                      {showText ? (MINIMAP_SHORT_LABELS[z.id] ?? '') : null}
                    </button>
                  );
                })}
                <FarmMinimapLiveDots view="farm" activeMapKind={mapKind} cols={FARM_COLS} rows={FARM_ROWS} />
              </div>
            ) : (
              <div className="farm-minimap-canvas is-valley">
                {FARM_VALLEY_ZONES.map((z) => {
                  const leftPct = (z.rect.x / (FARM_VALLEY_COLS * TILE)) * 100;
                  const topPct = (z.rect.y / (FARM_VALLEY_ROWS * TILE)) * 100;
                  const widthPct = Math.max(5, (z.rect.w / (FARM_VALLEY_COLS * TILE)) * 100);
                  const heightPct = Math.max(7, (z.rect.h / (FARM_VALLEY_ROWS * TILE)) * 100);
                  return (
                    <button
                      key={z.id}
                      type="button"
                      className={`farm-minimap-zone ${mapKind === 'farm_valley' && currentSubZone === z.id ? 'is-active' : ''}`}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        background: VALLEY_MINIMAP_COLORS[z.id],
                      }}
                      title={`${z.label} — ${z.prompt}`}
                      aria-label={`${z.label}: ${z.prompt}`}
                      onClick={() => openPoi(z.id)}
                    >
                      {VALLEY_MINIMAP_LABELS[z.id]}
                    </button>
                  );
                })}
                <FarmMinimapLiveDots
                  view="farm_valley"
                  activeMapKind={mapKind}
                  cols={FARM_VALLEY_COLS}
                  rows={FARM_VALLEY_ROWS}
                />
              </div>
            )}

            {minimapView !== mapKind ? (
              <button
                type="button"
                className="farm-context-btn"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => switchFarmSubMap(minimapView)}
              >
                <Sparkles size={13} />
                {minimapView === 'farm_valley' ? 'Đi sang Thung Lũng Hoa →' : '← Quay về Nông Trại Chính'}
              </button>
            ) : null}

            {/* 3×3 Quick-Jump Shortcuts (Farm 2.0 + Farm 3.0) */}
            <div className="farm-quick-shortcuts is-3col">
              <button type="button" onClick={() => openPoi('farm_shop')}>
                <span>Bác Sáu</span>
                <Store size={12} />
              </button>
              <button type="button" onClick={() => openPoi('farm_warehouse')}>
                <span>Silo</span>
                <Box size={12} />
              </button>
              <button type="button" onClick={() => openPoi('farm_artisan')}>
                <span>Xưởng</span>
                <Cog size={12} />
              </button>
              <button type="button" onClick={() => openPoi('farm_orders')}>
                <span>Đơn</span>
                <ScrollText size={12} />
              </button>
              <button
                type="button"
                onClick={() => {
                  play('pop');
                  setMinimapOpen(false);
                  useFarmUi.getState().setBarnFacilityFilter('all');
                  setPanel('farm-barn');
                }}
              >
                <span>Chuồng</span>
                <span aria-hidden>🐄</span>
              </button>
              <button type="button" onClick={() => openPoi('farm_homestead')}>
                <span>N.Cấp</span>
                <Wrench size={12} />
              </button>
              <button
                type="button"
                className="farm-quick-shortcut-v3"
                onClick={() => openPoi('valley_tractor_depot')}
              >
                <span>Máy Cày</span>
                <Tractor size={12} />
              </button>
              <button
                type="button"
                className="farm-quick-shortcut-v3"
                onClick={() => openPoi('valley_helper_lodge')}
              >
                <span>Trợ Lý</span>
                <Users size={12} />
              </button>
              <button
                type="button"
                className="farm-quick-shortcut-v3"
                onClick={() => openPoi('valley_floating_market')}
              >
                <span>Chợ Nổi</span>
                <Anchor size={12} />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Floating Coin / XP / Fame Fly-Up Overlay */}
      {floatingRewards.length > 0 ? (
        <div className="farm-flyups" aria-live="polite">
          {floatingRewards.map((r) => (
            <div
              key={r.id}
              className={`farm-flyup ${
                r.kind === 'xp'
                  ? 'is-xp'
                  : r.kind === 'fame'
                    ? 'is-fame'
                    : r.kind === 'level'
                      ? 'is-level'
                      : ''
              }`}
            >
              {r.text}
            </div>
          ))}
        </div>
      ) : null}

      {/* Bottom-Center Dock: Tool Guidance + Contextual Prompt + (On-Foot 1-9 Hotbar OR Driving Tractor Control Bar) */}
      {!panel && !activity ? (
        <div className="farm-bottom-dock">
          {toolGuidance && toolGuidance.expiresAt > Date.now() ? (
            <div
              className="farm-context-prompt"
              role="status"
              aria-live="polite"
              style={{ borderColor: 'rgba(250, 204, 21, 0.72)' }}
            >
              <div className="farm-context-text">
                <strong>💡 Gợi ý công cụ</strong>
                <span>{toolGuidance.message}</span>
              </div>
              <button
                type="button"
                className="farm-context-btn"
                onClick={() => {
                  play('click');
                  setActiveSlot(toolGuidance.suggestedSlot);
                  showToolGuidance(null);
                }}
              >
                {toolGuidance.suggestedLabel}
              </button>
            </div>
          ) : null}

          {nearbyTarget && (!tractorDriving || nearbyTarget.kind !== 'plot') ? (
            <FarmContextPrompt
              nearbyTarget={nearbyTarget}
              snapshot={snapshot ?? null}
              isOwner={isOwner}
              activeSlot={activeSlot}
              pinnedSlots={pinnedSlots}
              activeFertilizerId={activeFertilizerId}
              busy={Boolean(actions.busyKey)}
              onInteract={handleInteract}
            />
          ) : null}

          {/* Seed Picker Popover (Shared by Hotbar Slots 5–8 & Tractor Plant Mode) */}
          {pickingSlot !== null || pickingTractorSeed ? (
            <div
              className="farm-minimap-card"
              style={{ width: 344, maxWidth: '92vw' }}
              role="dialog"
              aria-label={
                pickingTractorSeed
                  ? 'Chọn hạt giống gieo luống cho Máy Cày'
                  : `Gán hạt giống vào phím ${(pickingSlot ?? 4) + 1}`
              }
            >
              <div className="farm-minimap-head">
                <span>
                  {pickingTractorSeed
                    ? '🚜 Chọn hạt giống cho Máy Cày (Gieo cả luống)'
                    : `🌱 Chọn hạt giống cho Phím ${(pickingSlot ?? 4) + 1}`}
                </span>
                <button
                  type="button"
                  className="farm-qty-btn"
                  onClick={() => {
                    setPickingSlot(null);
                    setPickingTractorSeed(false);
                  }}
                  aria-label="Đóng chọn hạt"
                >
                  ✕
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                  maxHeight: 200,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {availableSeeds.map((s) => {
                  const selected = pickingTractorSeed
                    ? tractorSeedItemId === s.itemId
                    : pinnedSlots[pickingSlot ?? 4] === s.itemId;
                  return (
                    <button
                      key={s.itemId}
                      type="button"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 2,
                        padding: '6px 4px',
                        borderRadius: 8,
                        border: selected ? '1.5px solid #fbbf24' : '1px solid rgba(255,255,255,0.16)',
                        background: selected ? 'rgba(251,191,36,0.2)' : 'rgba(255,255,255,0.06)',
                        color: '#faf5ea',
                        cursor: 'pointer',
                        fontSize: 10.5,
                      }}
                      onClick={() => {
                        play('click');
                        if (pickingTractorSeed) {
                          setTractorSeedItemId(s.itemId);
                          setPickingTractorSeed(false);
                        } else if (pickingSlot !== null) {
                          pinSlotItem(pickingSlot, s.itemId);
                          setActiveSlot(pickingSlot);
                          setPickingSlot(null);
                        }
                      }}
                    >
                      <span style={{ fontSize: 15 }}>{seedEmoji(s.itemId)}</span>
                      <span
                        style={{
                          maxWidth: 92,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {shortSeedLabel(s.itemId)}
                      </span>
                      {s.valleyOnly ? (
                        <span style={{ fontSize: 9, color: '#f9a8d4', fontWeight: 700 }}>🌸 Thung Lũng</span>
                      ) : s.greenhouseOnly ? (
                        <span style={{ fontSize: 9, color: '#6ee7b7', fontWeight: 700 }}>🌿 Nhà Kính</span>
                      ) : null}
                      <span style={{ fontSize: 10, color: s.stock > 0 ? '#a7f3d0' : '#fca5a5' }}>
                        ×{s.stock}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Contextual Bottom Bar: Driving Tractor Console OR Standard 1-9 Hotbar */}
          {tractorDriving && tractorUnlocked ? (
            <div
              className="farm-tractor-bar"
              role="toolbar"
              aria-label="Bảng điều khiển Máy Cày (Phím 1-4 đổi chế độ, Space quét, T xuống máy)"
            >
              {/* Fuel Gauge */}
              <button
                type="button"
                className="farm-tractor-fuel-btn"
                onClick={() => {
                  play('click');
                  setPanel('farm-tractor');
                }}
                title={`Nhiên liệu Máy Cày Lv.${tractorTier}: ${tractorFuel}/${tractorMaxFuel} · Nhấn để tiếp nhiên liệu`}
                aria-label={`Nhiên liệu ${tractorFuel} trên ${tractorMaxFuel}`}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    fontSize: 10.5,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap' }}>⛽ {tractorFuel}</span>
                  <span style={{ color: '#c4bcd4', whiteSpace: 'nowrap' }}>/{tractorMaxFuel}</span>
                </div>
                <div className="farm-tractor-fuel-track" aria-hidden>
                  <div
                    className={`farm-tractor-fuel-fill ${tractorFuelPct <= 15 ? 'is-low' : ''}`}
                    style={{ width: `${tractorFuelPct}%` }}
                  />
                </div>
              </button>

              {/* 4 Tractor Modes */}
              <div className="farm-tractor-modes" role="group" aria-label="Chế độ quét Máy Cày">
                {TRACTOR_SWEEP_MODES.map((m) => {
                  const meta = TRACTOR_MODE_META[m];
                  const active = tractorMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      className="farm-tractor-mode-btn"
                      aria-pressed={active}
                      title={`[${meta.key}] ${meta.label}`}
                      onClick={() => {
                        if (m === 'plant' && active) {
                          setPickingTractorSeed((v) => !v);
                        } else {
                          selectTractorMode(m);
                        }
                      }}
                    >
                      <span className="farm-slot-key">{meta.key}</span>
                      <span style={{ fontSize: 16, lineHeight: 1 }} aria-hidden>
                        {m === 'plant' ? seedEmoji(tractorSeedItemId) : meta.icon}
                      </span>
                      <span>{meta.short}</span>
                    </button>
                  );
                })}
              </div>

              {/* Compact Seed + Fertilizer Chips when in Plant Mode */}
              {tractorMode === 'plant' ? (
                <>
                  <button
                    type="button"
                    className="farm-tractor-action-btn"
                    onClick={() => {
                      play('click');
                      setPickingTractorSeed((v) => !v);
                    }}
                    title="Chọn hạt giống gieo cả luống"
                  >
                    <span>{shortSeedLabel(tractorSeedItemId)}</span>
                    <span style={{ color: tractorSeedStock > 0 ? '#a7f3d0' : '#fca5a5' }}>
                      ×{tractorSeedStock}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="farm-tractor-action-btn"
                    onClick={() => {
                      play('click');
                      const cycle: Array<FertilizerType | null> = [null, 'bio', 'worm', 'golden'];
                      const next = cycle[(cycle.indexOf(tractorFertilizerType) + 1) % cycle.length]!;
                      setTractorFertilizerType(next);
                    }}
                    title="Bón lót phân kèm khi gieo bằng Máy Cày (nhấn để đổi)"
                  >
                    <span>
                      {tractorFertilizerType === 'golden'
                        ? '✨ H.Kim'
                        : tractorFertilizerType === 'worm'
                          ? '🪱 Trùn'
                          : tractorFertilizerType === 'bio'
                            ? '🧪 ViSinh'
                            : 'Phân: Tắt'}
                    </span>
                  </button>
                </>
              ) : null}

              {/* Row / Full-Bed Scope Toggle (Lv.2+) */}
              {tractorTier >= 2 ? (
                <button
                  type="button"
                  className="farm-tractor-action-btn"
                  onClick={() => {
                    play('click');
                    setTractorScope(tractorScope === 'bed' ? 'row' : 'bed');
                  }}
                  title="Chuyển phạm vi quét: 1 Hàng (4 ô) hoặc Cả Luống (8–12 ô)"
                >
                  <span>{tractorScope === 'bed' ? '📐 Cả luống' : '📏 1 hàng'}</span>
                </button>
              ) : null}

              {/* Primary Execute Sweep Button (isolated cooldown clock leaf) */}
              <FarmTractorSweepButton
                tractorCooldownUntilMs={tractorCooldownUntilMs}
                busy={Boolean(actions.busyKey)}
                insufficientFuel={tractorFuel < (tractorDef?.fuelPerSweep ?? 5)}
                fuelPerSweep={tractorDef?.fuelPerSweep ?? 5}
                tractorMode={tractorMode}
                eligibleCount={eligibleTractorPlots.length}
                onSweep={executeTractorSweep}
              />

              {/* Dismount & Depot Settings */}
              <button
                type="button"
                className="farm-tractor-action-btn"
                onClick={toggleTractorMount}
                title="Xuống Máy Cày (Phím T)"
              >
                <span className="farm-kbd">T</span>
                <span className="farm-pill-label-lg">Xuống</span>
              </button>
              <button
                type="button"
                className="farm-tractor-action-btn"
                style={{ padding: '0 8px' }}
                aria-label="Mở Trạm Máy Cày & Nhiên Liệu"
                title="Mở Trạm Máy Cày & Nâng Cấp"
                onClick={() => {
                  play('click');
                  setPanel('farm-tractor');
                }}
              >
                <Settings size={15} />
              </button>
            </div>
          ) : (
            <div
              className="farm-hotbar"
              role="toolbar"
              aria-label="Thanh công cụ nông trại (Phím 1 đến 9 và T)"
            >
              {/* Slots 1..4: Tools */}
              {[
                {
                  idx: 0,
                  icon: '✋',
                  label: 'Xem',
                  badge: null as string | null,
                  tip: '[1] Tương tác thông minh / Xem chi tiết',
                },
                {
                  idx: 1,
                  icon: '⛏️',
                  label: 'Cuốc',
                  badge: `Lv${tools.hoe}`,
                  tip: `[2] Cuốc đất Lv.${tools.hoe} (Xới nhiều ô +XP)`,
                },
                {
                  idx: 2,
                  icon: '🚿',
                  label: 'Tưới',
                  badge: `${wateringCanCharges}/${wateringCanMaxCharges}`,
                  isWaterEmpty: wateringCanCharges <= 0,
                  waterPct: wateringCanPct,
                  tip: `[3] Bình tưới Lv.${tools.watering_can} (${wateringCanCharges}/${wateringCanMaxCharges} nước · Múc miễn phí tại Giếng Nước Cổ hoặc Ao Sen)`,
                },
                {
                  idx: 3,
                  icon: '🌾',
                  label: 'Liềm',
                  badge: `Lv${tools.scythe}`,
                  tip: `[4] Liềm thu hoạch Lv.${tools.scythe} (Gặt hàng loạt)`,
                },
              ].map((slot) => (
                <button
                  key={slot.idx}
                  type="button"
                  className={`farm-slot ${activeSlot === slot.idx ? 'is-active' : ''}`}
                  aria-pressed={activeSlot === slot.idx}
                  aria-label={slot.tip}
                  title={slot.tip}
                  onClick={() => {
                    play('click');
                    setActiveSlot(slot.idx);
                    setPickingSlot(null);
                  }}
                >
                  <span className="farm-slot-key">{slot.idx + 1}</span>
                  {slot.badge ? (
                    <span
                      className={`farm-slot-badge ${
                        'isWaterEmpty' in slot && slot.isWaterEmpty
                          ? 'is-empty'
                          : slot.idx === 2
                            ? 'is-fuel-ok'
                            : 'is-tier'
                      }`}
                    >
                      {slot.badge}
                    </span>
                  ) : null}
                  <span className="farm-slot-icon" aria-hidden>
                    {slot.icon}
                  </span>
                  <span className="farm-slot-label">{slot.label}</span>
                  {'waterPct' in slot && typeof slot.waterPct === 'number' ? (
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        left: 5,
                        right: 5,
                        height: 3,
                        borderRadius: 99,
                        background: 'rgba(15, 23, 42, 0.7)',
                        overflow: 'hidden',
                      }}
                    >
                      <span
                        style={{
                          display: 'block',
                          height: '100%',
                          width: `${slot.waterPct}%`,
                          background: slot.waterPct <= 15 ? '#f87171' : '#38bdf8',
                        }}
                      />
                    </span>
                  ) : null}
                </button>
              ))}

              <div className="farm-slot-sep" aria-hidden />

              {/* Slots 5..8: Pinned Seeds */}
              {[4, 5, 6, 7].map((slotIdx) => {
                const itemId = pinnedSlots[slotIdx] ?? null;
                const stock = itemId ? getWarehouseStock(snapshot, itemId) : 0;
                const isSelected = activeSlot === slotIdx;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    className={`farm-slot ${isSelected ? 'is-active' : ''}`}
                    aria-pressed={isSelected}
                    aria-label={`Phím ${slotIdx + 1}: ${itemId ? getItemDisplay(itemId).name : 'Ô hạt giống trống'} (còn ${stock}). Nhấp lại hoặc chuột phải để đổi hạt.`}
                    title={`[${slotIdx + 1}] ${itemId ? getItemDisplay(itemId).name : 'Ô hạt giống trống'} (Còn ${stock}) · Nhấp lại hoặc chuột phải để đổi hạt`}
                    onClick={() => {
                      play('click');
                      if (isSelected) {
                        setPickingSlot((cur) => (cur === slotIdx ? null : slotIdx));
                      } else {
                        setActiveSlot(slotIdx);
                        setPickingSlot(null);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      play('click');
                      setPickingSlot((cur) => (cur === slotIdx ? null : slotIdx));
                    }}
                  >
                    <span className="farm-slot-key">{slotIdx + 1}</span>
                    <span className={`farm-slot-badge ${stock <= 0 ? 'is-empty' : ''}`}>{stock}</span>
                    <span className="farm-slot-icon" aria-hidden>
                      {seedEmoji(itemId)}
                    </span>
                    <span className="farm-slot-label">{shortSeedLabel(itemId)}</span>
                  </button>
                );
              })}

              <div className="farm-slot-sep" aria-hidden />

              {/* Slot 9: Fertilizer Cycle */}
              <button
                type="button"
                className={`farm-slot ${activeSlot === 8 ? 'is-active' : ''}`}
                aria-pressed={activeSlot === 8}
                aria-label={`Phím 9: ${activeFertDef.name} (còn ${activeFertStock}). Nhấn lại để đổi loại phân.`}
                title={`[9] ${activeFertDef.name} (Còn ${activeFertStock}) · Nhấn lại để đổi Vi Sinh / Trùn Quế / Hoàng Kim`}
                onClick={() => {
                  play('click');
                  if (activeSlot === 8) {
                    const next =
                      FERTILIZER_CYCLE[
                        (FERTILIZER_CYCLE.indexOf(activeFertItem) + 1) % FERTILIZER_CYCLE.length
                      ]!;
                    setActiveFertilizerId(next);
                  } else {
                    setActiveSlot(8);
                  }
                  setPickingSlot(null);
                }}
              >
                <span className="farm-slot-key">9</span>
                <span className={`farm-slot-badge ${activeFertStock <= 0 ? 'is-empty' : ''}`}>
                  {activeFertStock}
                </span>
                <span className="farm-slot-icon" aria-hidden>
                  {activeFertItem === 'fertilizer_golden'
                    ? '✨'
                    : activeFertItem === 'fertilizer_worm'
                      ? '🪱'
                      : '🧪'}
                </span>
                <span className="farm-slot-label">
                  {activeFertItem === 'fertilizer_golden'
                    ? 'H.Kim'
                    : activeFertItem === 'fertilizer_worm'
                      ? 'Trùn'
                      : 'ViSinh'}
                </span>
              </button>

              {isOwner ? (
                <>
                  <div className="farm-slot-sep" aria-hidden />
                  {/* Integrated Compact [T] Tractor Mount Chip */}
                  <button
                    type="button"
                    className={`farm-slot farm-slot-tractor ${tractorUnlocked ? '' : 'is-locked'}`}
                    aria-label={
                      tractorUnlocked
                        ? `Phím T: Lên Máy Cày Lv.${tractorTier} (Nhiên liệu ${tractorFuelPct}%)`
                        : 'Phím T: Mở khóa Máy Cày Nông Trang'
                    }
                    title={
                      tractorUnlocked
                        ? `[T] Lên lái Máy Cày Lv.${tractorTier} (⛽ ${tractorFuel}/${tractorMaxFuel}) · Chuột phải mở Trạm`
                        : '[T] Mở khóa Máy Cày Nông Trang (Lv.3)'
                    }
                    onClick={toggleTractorMount}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      play('click');
                      setPanel('farm-tractor');
                    }}
                  >
                    <span className="farm-slot-key">T</span>
                    <span
                      className={`farm-slot-badge ${
                        !tractorUnlocked ? '' : tractorFuelPct <= 15 ? 'is-fuel-low' : 'is-fuel-ok'
                      }`}
                    >
                      {tractorUnlocked ? `${tractorFuelPct}%` : '🔒'}
                    </span>
                    <span className="farm-slot-icon" aria-hidden>
                      🚜
                    </span>
                    <span className="farm-slot-label">MáyCày</span>
                  </button>
                  {tractorUnlocked ? (
                    <button
                      type="button"
                      className="farm-slot farm-slot-tractor-depot"
                      style={{ width: 34, minWidth: 34 }}
                      aria-label="Mở Trạm Máy Cày & Tiếp Nhiên Liệu"
                      title="Mở Trạm Máy Cày, Nâng Cấp & Tiếp Nhiên Liệu"
                      onClick={() => {
                        play('click');
                        setPanel('farm-tractor');
                      }}
                    >
                      <Settings size={15} />
                      <span className="farm-slot-label">Trạm</span>
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

/**
 * Isolated bottom context prompt so the 1Hz crop-growth countdown ONLY runs when the player
 * stands next to a growing crop plot — NEVER triggering 1Hz root FarmHud re-renders while walking.
 */
const FarmContextPrompt = memo(function FarmContextPrompt({
  nearbyTarget,
  snapshot,
  isOwner,
  activeSlot,
  pinnedSlots,
  activeFertilizerId,
  busy,
  onInteract,
}: {
  nearbyTarget: FarmNearbyTarget;
  snapshot: FarmSnapshot | null;
  isOwner: boolean;
  activeSlot: number;
  pinnedSlots: Record<number, string | null>;
  activeFertilizerId: string | null;
  busy: boolean;
  onInteract: (target: FarmNearbyTarget) => void;
}) {
  const needsLiveCropClock = useMemo(() => {
    if (nearbyTarget.kind !== 'plot') return false;
    const plotIndex = Number(nearbyTarget.id);
    const plot = snapshot?.plots.find((p) => p.plotIndex === plotIndex);
    return Boolean(plot?.isUnlocked && plot.cropId && plot.plantedAt && plot.growthStage !== 'mature');
  }, [nearbyTarget, snapshot]);

  const now = useFarmClock(needsLiveCropClock);
  const contextPrompt = buildContextPrompt(
    nearbyTarget,
    snapshot,
    isOwner,
    activeSlot,
    pinnedSlots,
    activeFertilizerId,
    now,
  );
  if (!contextPrompt) return null;

  return (
    <div className="farm-context-prompt" role="status" aria-live="polite">
      <div className="farm-context-text">
        <strong>{contextPrompt.title}</strong>
        <span>{contextPrompt.subtitle}</span>
      </div>
      <button
        type="button"
        className="farm-context-btn"
        disabled={busy}
        onClick={() => onInteract(nearbyTarget)}
      >
        <span className="farm-kbd">E</span>
        {contextPrompt.cta}
      </button>
    </div>
  );
});

/** Isolated tractor sweep button whose cooldown timer runs ONLY during the short post-sweep cooldown. */
const FarmTractorSweepButton = memo(function FarmTractorSweepButton({
  tractorCooldownUntilMs,
  busy,
  insufficientFuel,
  fuelPerSweep,
  tractorMode,
  eligibleCount,
  onSweep,
}: {
  tractorCooldownUntilMs: number;
  busy: boolean;
  insufficientFuel: boolean;
  fuelPerSweep: number;
  tractorMode: TractorSweepMode;
  eligibleCount: number;
  onSweep: () => void;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (tractorCooldownUntilMs <= Date.now()) return;

    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (tractorCooldownUntilMs <= Date.now()) {
        window.clearInterval(id);
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [tractorCooldownUntilMs]);

  const remMs = Math.max(0, tractorCooldownUntilMs - Date.now());

  return (
    <button
      type="button"
      className="farm-tractor-sweep-btn"
      disabled={busy || remMs > 0 || insufficientFuel}
      onClick={onSweep}
      title={`[Space / E] ${TRACTOR_MODE_META[tractorMode].label} (${eligibleCount} ô hợp lệ · -${fuelPerSweep} ⛽)`}
    >
      <span className="farm-kbd">Space</span>
      <span>
        {remMs > 0
          ? `Chờ ${(remMs / 1000).toFixed(1)}g`
          : `${TRACTOR_MODE_META[tractorMode].short} (${eligibleCount})`}
      </span>
    </button>
  );
});

/** Isolated live minimap markers so tile-steps & 450ms helper ticks never re-render FarmHud when closed. */
function FarmMinimapLiveDots({
  view,
  activeMapKind,
  cols,
  rows,
}: {
  view: 'farm' | 'farm_valley';
  activeMapKind: 'farm' | 'farm_valley';
  cols: number;
  rows: number;
}) {
  const playerTilePos = useFarmUi((s) => s.playerTilePos);
  const helperMarkers = useFarmUi((s) => s.helperMarkers);
  const dots = useMemo(() => helperMarkers.filter((h) => h.mapKind === view), [helperMarkers, view]);

  return (
    <>
      {dots.map((h) => (
        <div
          key={h.helperId}
          className="farm-minimap-helper-dot"
          style={{
            left: `${Math.max(2, Math.min(98, (h.col / cols) * 100))}%`,
            top: `${Math.max(2, Math.min(98, (h.row / rows) * 100))}%`,
          }}
          title="Trợ lý đang làm việc"
        />
      ))}
      {activeMapKind === view && playerTilePos ? (
        <div
          className="farm-minimap-dot"
          style={{
            left: `${Math.max(2, Math.min(98, (playerTilePos.col / cols) * 100))}%`,
            top: `${Math.max(2, Math.min(98, (playerTilePos.row / rows) * 100))}%`,
          }}
          title="Vị trí của bạn"
        />
      ) : null}
    </>
  );
}
