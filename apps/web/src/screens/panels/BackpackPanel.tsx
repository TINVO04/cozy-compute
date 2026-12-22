import {
  CAVE_RESOURCES,
  DEFAULT_LPC,
  FISHING_RODS,
  FISH,
  LPC_CLOTH_COLORS,
  LPC_DEFAULT_HEAD_IDS,
  LPC_SHOP_BY_ID,
  RARITY_LABELS,
  SKIN_TONES,
  defaultLpcHead,
  HERO_HAIR_IDS,
  HERO_HEAD_ID,
  clothingVariant,
  lpcEntriesForSlot,
  lpcWeaponForSword,
  caveSaleValue,
  normalizeRodId,
  type Appearance,
  type CaveResource,
  type LpcLook,
  type Rarity,
} from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CircleAlert,
  CircleDollarSign,
  Gem,
  Hand,
  Package,
  RotateCcw,
  RotateCw,
  Save,
  Shirt,
  Sparkles,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { net } from '../../game/net';
import { setLocalAppearance, setLocalHeldFish } from '../../game/scenes';

import { chibiItemIcon } from '../../art/chibi';
import { chibiFaceIcon, isolatedItemIcon } from '../../art/isolated-item';
import { loadLpcCatalog, lpcItemThumb, type CatalogItem } from '../../art/lpc-avatar';
import { isBasic } from '../../art/lpc-basic';
import { LiveAvatar } from '../../ui/LiveAvatar';
import {
  COMBINABLE_WING_BADGE,
  GRID_PAGE_SIZE,
  MERGED_SLOTS,
  clearLpcLayers,
  combinableWingLayerChips,
  combinableWingSet,
  lpcCandidatesFor,
  lpcLayerForShopSlot,
  lpcOptions,
  shopSlotForLpcLayer,
  type MergedSlotKey,
} from '../../art/lpc-wardrobe';
import { useInViewOnce } from '../../lib/use-in-view-once';
import { fishIcon, FISH_EFFECT_CLASS, ROD_EFFECT_CLASS } from '../../art/fish';
import {
  getAppearanceAuraClass,
  prestigeClassForRarity,
  rarityBorder,
  spritePrestigeClass,
  wardrobeCardFrame,
} from '../../art/prestige';
import { itemIcon } from '../../art/items';
import {
  api,
  ApiError,
  formatDateSafe,
  newIdempotencyKey,
  num,
  type BackpackFish,
  type FishJournalEntry,
  type Me,
  type ShopItem,
} from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { useFishArt } from '../../lib/use-fish-art';
import {
  Button,
  CoinIcon,
  ConfirmDialog,
  EmptyState,
  IconButton,
  LoadingState,
  Panel,
  toastError,
} from '../../ui/primitives';

function draftFrom(a: Appearance) {
  return {
    skin: a.skin,
    hairStyle: a.hairStyle,
    hairColor: a.hairColor,
    baseTop: a.baseTop,
    lpc: a.lpc ?? DEFAULT_LPC,
  };
}

/**
 * Equipping a shop item wins over the free layer in the same slot (renderer rule).
 * Every unequip action shares the single concise label "Tháo" so one slot can never read as two
 * different states; the equip side stays descriptive for each item family.
 */
const equipLabel = (item: ShopItem, equipped: boolean): string => {
  if (equipped) return 'Tháo';
  if (item.type === 'sword') return 'Vác kiếm';
  if (item.type === 'rod') return 'Cầm cần câu';
  if (item.slot === 'back') return 'Đeo cánh';
  return 'Trang bị';
};

function shopItemArtSrc(item: ShopItem): string {
  if (item.slot === 'rod') return itemIcon(item.sprite, 'rod', item.size, 4);
  if (item.slot === 'sword') return itemIcon(item.sprite, 'sword', item.size, 4);
  if (item.slot === 'boat') return itemIcon(item.id, 'boat');
  // Custom-draw apparel (chef toque, beret, halo, wings, face pins…) has bespoke pixel art but
  // no LPC twin — show the isolated item instead of a bald chibi mannequin head.
  if (item.slot === 'hat' || item.slot === 'face' || item.slot === 'back') {
    const isolated = isolatedItemIcon(item.sprite, item.slot, 72);
    if (isolated) return isolated;
  }
  // Face accessories always render alone on transparency (glasses, masks, blush, eyepatches,
  // pins) — the card must never show the brown mannequin bust behind them.
  if (item.slot === 'face') {
    const face = chibiFaceIcon(item.sprite, 72);
    if (face) return face;
  }
  return chibiItemIcon(item.sprite, (item.slot as 'hat' | 'top' | 'face' | 'back') ?? 'top', 72);
}

/**
 * Isolated item thumbnail for the unified wardrobe grid. The pack sprite is self-complete, so no
 * mannequin is drawn (see `lpcItemThumb`), and the render itself is frame-throttled by the shared
 * thumbnail queue while the card stays lazy until it scrolls into view.
 */
function LpcThumb({
  item,
  layerKey,
  look,
  skin,
  hairColor,
  clothTint,
}: {
  item: CatalogItem;
  layerKey: string;
  look: LpcLook;
  skin: number;
  hairColor: number;
  clothTint: string;
}) {
  const [src, setSrc] = useState('');
  // Defer the canvas render until the card scrolls into view. `lpcItemThumb` bounds its own
  // concurrency; skipping off-screen cards keeps a large wardrobe tab from queueing 60-89 renders.
  const { ref, inView } = useInViewOnce<HTMLElement>();
  useEffect(() => {
    if (!inView) return;
    let alive = true;
    lpcItemThumb(item, layerKey, look, skin, hairColor, clothTint)
      .then((url) => alive && setSrc(url))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [inView, item, layerKey, look, skin, hairColor, clothTint, look.head, look.hair]);
  return src ? (
    <img
      ref={ref}
      className="lpc-thumb"
      src={src}
      alt={item.name}
      decoding="async"
      // Fill the card: the class pins this at 84px, which wastes a third of the 110px well and more
      // of the wide one. Filling the well and letting `object-fit` fit the square tile inside keeps
      // the art as large as the card allows, and the empty placeholder below matches it exactly.
      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
    />
  ) : (
    <span
      ref={ref}
      className="lpc-thumb lpc-thumb-empty"
      aria-hidden="true"
      style={{ width: '100%', height: '100%' }}
    />
  );
}

/** Shop clothing slot → { sprite kind → LPC catalog id } used for isolated item previews. */
const SHOP_LPC_BY_SLOT: Record<string, Record<string, string>> = {
  hat: lpcEntriesForSlot('hat'),
  top: lpcEntriesForSlot('top'),
  face: lpcEntriesForSlot('face'),
  back: lpcEntriesForSlot('back'),
};

/**
 * Wardrobe grid preview for an owned shop item. Apparel that has an LPC twin renders ONLY that
 * layer on transparency — the isolated item preview — instead of repeating the full chibi
 * mannequin on every card. Items with no LPC equivalent (custom-draw-needed, rods, swords,
 * boats) keep their dedicated icon.
 */
function ShopThumb({
  item,
  look,
  skin,
  hairColor,
  byId,
}: {
  item: ShopItem;
  look: LpcLook;
  skin: number;
  hairColor: number;
  byId: Map<string, CatalogItem>;
}) {
  // Start empty so an LPC-mapped item never flashes the old chibi mannequin fallback before its
  // real pack sprite loads.
  const [src, setSrc] = useState('');
  const { ref, inView } = useInViewOnce<HTMLElement>();
  useEffect(() => {
    if (!inView) return;
    let alive = true;
    const kind = item.sprite.split(':')[0] ?? '';
    const catalogId = item.slot ? SHOP_LPC_BY_SLOT[item.slot]?.[kind] : undefined;
    if (!catalogId) {
      setSrc(shopItemArtSrc(item));
      return;
    }
    const catalogItem = byId.get(catalogId);
    if (!catalogItem) {
      // Catalogue not loaded yet: keep the placeholder instead of flashing the chibi fallback.
      setSrc('');
      return;
    }
    const variant = clothingVariant(kind);
    lpcItemThumb(catalogItem, item.slot!, look, skin, hairColor, item.sprite.split(':')[1] ?? '', {
      variant,
    })
      .then((url) => alive && setSrc(url || shopItemArtSrc(item)))
      .catch(() => alive && setSrc(shopItemArtSrc(item)));
    return () => {
      alive = false;
    };
  }, [inView, item, look, skin, hairColor, byId]);
  if (!src)
    return (
      <span
        ref={ref}
        className="lpc-thumb lpc-thumb-empty"
        aria-hidden="true"
        style={{ width: '100%', height: '100%' }}
      />
    );
  return (
    <img
      ref={ref}
      className="lpc-thumb"
      src={src}
      alt={item.name}
      decoding="async"
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.4))',
      }}
    />
  );
}

const RARITY_COLORS: Record<string, string> = {
  common: '#57534e',
  rare: '#0369a1',
  epic: '#7e22ce',
  legendary: '#b45309',
  defiant: '#be123c',
  sovereign: '#0e7490',
  divine: '#a16207',
  eternal: '#86198f',
};

export function BackpackPanel({
  me,
  initialTab = 'backpack',
  onClose,
}: {
  me: Me;
  initialTab?: 'backpack' | 'tackle' | 'wardrobe' | 'profile';
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'backpack' | 'tackle' | 'wardrobe' | 'profile'>(initialTab);
  useFishArt();
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const setPanel = useUi((s) => s.setPanel);

  // Backpack fish query
  const fishQuery = useQuery({
    queryKey: ['backpack-fish'],
    queryFn: () => api<BackpackFish[]>('/backpack/fish'),
    staleTime: 15_000,
  });

  // Cave mineral / ore bag query (only needed on backpack tab; always fetch fresh so recent cave loot shows immediately)
  const oresQuery = useQuery({
    queryKey: ['backpack-ores'],
    queryFn: () =>
      api<{ resources: Record<CaveResource, number>; coin: number; highestFloor: number }>('/backpack/ores'),
    enabled: activeTab === 'backpack',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Shop inventory query
  const shop = useQuery({
    queryKey: qk.shop,
    queryFn: () => api<ShopItem[]>('/shop'),
    staleTime: 30_000,
  });

  // Fish journal query for compendium stats (only shown on backpack/profile tabs)
  const journalQuery = useQuery({
    queryKey: ['fish-journal'],
    queryFn: () => api<FishJournalEntry[]>('/activities/fishing/journal'),
    enabled: activeTab === 'backpack' || activeTab === 'profile',
    staleTime: 30_000,
  });

  // Wardrobe draft state
  const [draft, setDraft] = useState(() => draftFrom(me.appearance));
  // Shop clothing equip is staged alongside LPC layers and committed only with Save. Keep the
  // resolved appearance sprite for preview; the save handler maps it back to an owned inventory id.
  // Rods/swords are staged the same way purely for instant preview feedback — they still persist
  // through `/inventory/equip`, so switching a rod updates the mirror without a server roundtrip.
  const [shopDraft, setShopDraft] = useState(() => ({
    hat: me.appearance.hat ?? null,
    top: me.appearance.top ?? null,
    face: me.appearance.face ?? null,
    back: me.appearance.back ?? null,
    rod: me.appearance.rod ?? null,
    sword: me.appearance.sword ?? null,
  }));
  const [status, setStatus] = useState(me.statusText);
  const [confirmSellAll, setConfirmSellAll] = useState(false);
  const [mergedSlot, setMergedSlot] = useState<MergedSlotKey>('top');
  const [gridPage, setGridPage] = useState(1);
  const [subKey, setSubKey] = useState('all');
  const [previewDir, setPreviewDir] = useState<number>(0);

  const preview: Appearance = { ...me.appearance, ...draft, ...shopDraft };
  // Drives the explicit "Lưu diện mạo" / "Hoàn tác" actions; wardrobe edits are never auto-saved.
  const wardrobeDirty =
    JSON.stringify(draft.lpc) !== JSON.stringify(me.appearance.lpc ?? DEFAULT_LPC) ||
    draft.skin !== me.appearance.skin ||
    draft.hairColor !== me.appearance.hairColor ||
    (['hat', 'top', 'face', 'back'] as const).some(
      (slot) => shopDraft[slot] !== (me.appearance[slot] ?? null),
    );

  // Layered LPC catalog + preview for the in-world look.
  const [lpcItems, setLpcItems] = useState<CatalogItem[]>([]);
  const clothTintFor = (key: keyof LpcLook): string => {
    const palette = LPC_CLOTH_COLORS;
    if (key === 'top') return palette[draft.lpc.topColor] ?? palette[0]!;
    if (key === 'pants') return palette[draft.lpc.pantsColor] ?? palette[0]!;
    if (key === 'shoes') return palette[draft.lpc.shoesColor] ?? palette[0]!;
    return palette[0]!;
  };
  useEffect(() => {
    let alive = true;
    loadLpcCatalog()
      .then((map) => alive && setLpcItems([...map.values()]))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const lpcById = useMemo(() => new Map(lpcItems.map((i) => [i.id, i])), [lpcItems]);

  // Wardrobe edits are local-only: every control updates `draft` in React state. Nothing is
  // written to the server until the player presses "Lưu diện mạo" (or "Hoàn tác" to discard).

  // Sell all cave ores mutation
  const sellAllOresMutation = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; coinEarned: number; coin?: number; resources: Record<CaveResource, number> }>(
        '/backpack/ores/sell',
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: {},
        },
      ),
    onSuccess: (data) => {
      play('coin');
      qc.setQueryData(
        ['backpack-ores'],
        (old: { resources: Record<CaveResource, number>; coin: number; highestFloor: number } | undefined) =>
          old ? { ...old, resources: data.resources, coin: data.coin ?? old.coin + data.coinEarned } : old,
      );
      void qc.invalidateQueries({ queryKey: ['backpack-ores'] });
      refresh();
      if (useUi.getState().room.kind === 'cave' || net.room?.name === 'cave') {
        net.send('cave:action', { action: 'refresh' });
      }
      useUi.getState().toast({
        kind: 'reward',
        title: 'Đã bán toàn bộ khoáng sản!',
        body: `Nhận +${num(data.coinEarned)} Xu từ quặng Hang Ngọc.`,
      });
    },
    onError: (err) => {
      play('error');
      toastError(err, 'Không thể bán khoáng sản');
      void qc.invalidateQueries({ queryKey: ['backpack-ores'] });
    },
  });

  const oreResources = oresQuery.data?.resources;
  const totalOreCount = oreResources
    ? CAVE_RESOURCES.reduce((sum, r) => sum + (oreResources[r.id] ?? 0), 0)
    : 0;
  const totalOreCoin = oreResources ? caveSaleValue(oreResources) : 0;

  // Hold fish mutation
  const holdFishMutation = useMutation({
    mutationFn: (fishId: string) =>
      api<{ ok: boolean; appearance: Appearance }>(`/backpack/fish/${fishId}/hold`, { method: 'POST' }),
    onSuccess: (data) => {
      play('click');
      setLocalAppearance(data.appearance);
      qc.invalidateQueries({ queryKey: ['backpack-fish'] });
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: data.appearance } : old));
      useUi.getState().toast({
        kind: 'success',
        title: 'Đang cầm cá trên tay',
        body: 'Mọi người trong thị trấn sẽ nhìn thấy chú cá chiến lợi phẩm của bạn!',
      });
    },
    onError: (err) => toastError(err, 'Không thể cầm cá'),
  });

  // Unhold fish mutation
  const unholdFishMutation = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; appearance: Appearance }>('/backpack/fish/unhold', { method: 'POST' }),
    onSuccess: (data) => {
      play('click');
      setLocalHeldFish(null);
      setLocalAppearance(data.appearance);
      qc.invalidateQueries({ queryKey: ['backpack-fish'] });
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: data.appearance } : old));
      useUi.getState().toast({
        kind: 'info',
        title: 'Đã cất cá vào balo (Phím F)',
        body: 'Bạn đã cất cá vào túi đồ.',
      });
    },
    onError: (err) => toastError(err, 'Không thể cất cá'),
  });

  // Sell individual fish mutation
  const sellFishMutation = useMutation({
    mutationFn: (fishId: string) =>
      api<{ ok: boolean; coinEarned: number; appearance?: Appearance }>(`/backpack/fish/${fishId}/sell`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      play('coin');
      qc.invalidateQueries({ queryKey: ['backpack-fish'] });
      refresh();
      if (data.appearance) {
        qc.setQueryData(qk.me, (old: Me | undefined) =>
          old ? { ...old, appearance: data.appearance! } : old,
        );
      }
      useUi.getState().toast({
        kind: 'reward',
        title: 'Bán cá thành công!',
        body: `+${num(data.coinEarned)} Xu đã được cộng vào tài khoản.`,
      });
    },
    onError: (err) => toastError(err, 'Không thể bán cá'),
  });

  // Sell all fish mutation
  const sellAllFishMutation = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; totalCoin: number; count: number; appearance?: Appearance }>(
        '/backpack/fish/sell-all',
        { method: 'POST' },
      ),
    onSuccess: (data) => {
      play('coin');
      setConfirmSellAll(false);
      qc.invalidateQueries({ queryKey: ['backpack-fish'] });
      refresh();
      if (data.appearance) {
        qc.setQueryData(qk.me, (old: Me | undefined) =>
          old ? { ...old, appearance: data.appearance! } : old,
        );
      }
      useUi.getState().toast({
        kind: 'reward',
        title: `Đã bán toàn bộ ${data.count} con cá!`,
        body: `+${num(data.totalCoin)} Xu đã được chuyển vào ví của bạn.`,
      });
    },
    onError: (err) => toastError(err, 'Không thể bán toàn bộ cá'),
  });

  // Explicit save for the whole wardrobe draft + status text; the only writer of /me/profile.
  const saveProfile = useMutation({
    mutationFn: async () => {
      // Sync staged shop equipment first, then persist the LPC/body-colour draft. Previously these
      // were mutated immediately while LPC changes were local-only, so cancelling could strip the
      // old shop layer without ever saving the replacement LPC layer.
      for (const slot of ['hat', 'top', 'face', 'back'] as const) {
        const desiredSprite = shopDraft[slot];
        if (desiredSprite === (me.appearance[slot] ?? null)) continue;
        const item = desiredSprite
          ? ownedClothing.find((candidate) => candidate.slot === slot && candidate.sprite === desiredSprite)
          : null;
        if (desiredSprite && !item) throw new Error(`Không tìm thấy vật phẩm ${slot} trong túi đồ.`);
        await api('/inventory/equip', {
          body: { itemId: item?.id ?? null, slot },
        });
      }
      return api<Me>('/me/profile', { method: 'PUT', body: { appearance: draft, statusText: status } });
    },
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      if (data?.appearance) {
        setLocalAppearance(data.appearance);
        // Task 60 — the server decides the single main hand (an LPC weapon write unequips the
        // shop sword and vice versa); resync the staged cell so the mirror never double-renders.
        setShopDraft((current) => ({ ...current, sword: data.appearance.sword ?? null }));
      }
      useUi.getState().toast({
        kind: 'success',
        title: 'Đã lưu diện mạo & hồ sơ',
        body: 'Thông tin nhân vật của bạn đã được cập nhật.',
      });
    },
    onError: (err) => toastError(err, 'Không thể lưu'),
  });

  const grantAllWardrobe = useMutation({
    mutationFn: () => api<Me & { grantedLpcCount: number }>('/me/grant-all-wardrobe', { method: 'POST' }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      void qc.invalidateQueries({ queryKey: qk.shop });
      refresh();
      useUi.getState().toast({
        kind: 'success',
        title: 'Đã mở khóa toàn bộ tủ đồ',
        body: `${data.grantedLpcCount} món LPC và toàn bộ trang phục cửa hàng đã sẵn sàng để thử.`,
      });
    },
    onError: (err) => toastError(err, 'Không thể mở khóa tủ đồ thử nghiệm'),
  });

  // Equip clothing mutation
  const equipItem = useMutation({
    mutationFn: (v: {
      itemId: string | null;
      slot: 'hat' | 'top' | 'face' | 'back' | 'rod' | 'boat' | 'sword';
    }) => api<{ appearance: Appearance }>('/inventory/equip', { body: v }),
    onSuccess: (data, variables) => {
      refresh();
      if (data?.appearance) {
        setLocalAppearance(data.appearance);
        // Task 73 P0 — the wardrobe draft is captured when the panel opens, so an equip from
        // another tab (or the LPC picker) left `draft.lpc.weapon` stale and a later "Lưu diện
        // mạo" shipped the old value. Resync the main-hand layer from the server's authoritative
        // appearance so a save can never unarm a sword the player just equipped.
        if (variables.slot === 'sword' || variables.slot === 'rod') {
          setDraft((current) => ({
            ...current,
            lpc: {
              ...current.lpc,
              weapon: data.appearance.lpc?.weapon ?? null,
              tool: data.appearance.lpc?.tool ?? null,
            },
          }));
        }
      } else if (variables.slot === 'rod' && variables.itemId === null) {
        setLocalAppearance({ ...me.appearance, rod: null });
      }
    },
    onError: (err) => toastError(err, 'Không thể thay đổi trang bị'),
  });

  const fishList = useMemo(() => fishQuery.data ?? [], [fishQuery.data]);
  const heldFishInfo = useMemo(() => {
    if (!me.appearance.heldFish) return null;
    return fishList.find((f) => f.speciesId === me.appearance.heldFish?.speciesId);
  }, [me.appearance.heldFish, fishList]);
  const sellableFish = useMemo(
    () => fishList.filter((f) => !f.favorite && f.aquariumSlot === null && !f.isHeld),
    [fishList],
  );
  const totalBackpackCoin = useMemo(
    () => sellableFish.reduce((acc, f) => acc + f.coinValue, 0),
    [sellableFish],
  );
  const ownedClothing = useMemo(
    () =>
      (shop.data ?? []).filter(
        (i) =>
          (i.type === 'clothing' || i.type === 'rod' || i.type === 'boat' || i.type === 'sword') &&
          i.owned > 0,
      ),
    [shop.data],
  );
  const lpcOwnedIds = useMemo(() => me.appearance.lpcOwned ?? [], [me.appearance.lpcOwned]);
  const activeDef = MERGED_SLOTS.find((d) => d.key === mergedSlot) ?? MERGED_SLOTS[0]!;
  const activeShopItems = useMemo(
    () => ownedClothing.filter((i) => i.slot === activeDef.key),
    [ownedClothing, activeDef.key],
  );
  const activeLpcCandidates = useMemo(
    () => lpcCandidatesFor(lpcItems, lpcOwnedIds, activeDef),
    [lpcItems, lpcOwnedIds, activeDef],
  );
  // The count mirrors the grid exactly: the two fixed cards plus every merged candidate card.
  const slotCounts = useMemo(() => {
    const counts = new Map<MergedSlotKey, { total: number; detail?: string }>();
    for (const def of MERGED_SLOTS) {
      const shopCount = ownedClothing.filter((i) => i.slot === def.key).length;
      const lpcCount = lpcCandidatesFor(lpcItems, lpcOwnedIds, def).length;
      if (def.layers.length > 1) {
        const perLayer = def.layers.map(
          (layer) =>
            lpcOptions(lpcItems, layer).filter(
              (i) => isBasic(String(layer.key), i.id) || lpcOwnedIds.includes(i.id),
            ).length,
        );
        counts.set(def.key, {
          total: shopCount + perLayer.reduce((a, b) => a + b, 0),
          detail: perLayer.join('/'),
        });
      } else {
        counts.set(def.key, { total: shopCount + lpcCount });
      }
    }
    return counts;
  }, [ownedClothing, lpcItems, lpcOwnedIds]);

  // Pack-creator style paging: 60 cards per page, reset when the slot changes.
  // Sub-category filter (pack-creator style): 'all' shows every owned shop item for the slot
  // side by side with the LPC layers, while any real chip key narrows the grid to the LPC
  // candidates its test matches (shop items are not sub-categorised, so they step aside).
  const activeSub = activeDef.subs?.find((s) => s.key === subKey) ?? null;
  const gridShopItems = activeSub ? [] : activeShopItems;
  const gridLpcCandidates = activeSub
    ? activeLpcCandidates.filter((c) => activeSub.test(c.item))
    : activeLpcCandidates;
  const gridTotal = gridShopItems.length + gridLpcCandidates.length;
  const gridPages = Math.max(1, Math.ceil(gridTotal / GRID_PAGE_SIZE));
  const gridPageSafe = Math.min(gridPage, gridPages);
  const gridStart = (gridPageSafe - 1) * GRID_PAGE_SIZE;
  const gridEnd = gridStart + GRID_PAGE_SIZE;
  const pagedShopItems = gridShopItems.slice(gridStart, gridEnd);
  const pagedLpcCandidates = gridLpcCandidates.slice(
    Math.max(0, gridStart - gridShopItems.length),
    Math.max(0, gridEnd - gridShopItems.length),
  );
  const equippedRodId = me.appearance.rod ? normalizeRodId(me.appearance.rod) : null;
  const allRodsList = useMemo(() => Object.values(FISHING_RODS), []);
  const ownedRodIds = useMemo(() => {
    const set = new Set<string>(['rod_twig']);
    for (const it of ownedClothing) {
      if (it.slot === 'rod' || it.type === 'rod') {
        set.add(normalizeRodId(it.id));
        if (it.sprite) set.add(normalizeRodId(it.sprite));
      }
    }
    return set;
  }, [ownedClothing]);
  const ownedRodsList = useMemo(() => {
    return allRodsList.filter((rod) => ownedRodIds.has(rod.id));
  }, [allRodsList, ownedRodIds]);
  const discoveredCount = journalQuery.data?.length ?? 0;
  /**
   * M2: switching body keeps every worn layer (LPC sheets map per body); only an unpicked
   * default face follows the new body so the draft never wears the other gender's head.
   */
  const switchBody = (body: LpcLook['body']) =>
    setDraft({
      ...draft,
      lpc: {
        ...draft.lpc,
        body,
        head: LPC_DEFAULT_HEAD_IDS.includes(draft.lpc.head) ? defaultLpcHead(body) : draft.lpc.head,
        // The 3D character changes cut with the body, unless the player picked another one.
        hair: draft.lpc.hair === HERO_HAIR_IDS[draft.lpc.body] ? HERO_HAIR_IDS[body] : draft.lpc.hair,
      },
    });
  const heroLook = draft.lpc.head === HERO_HEAD_ID;
  /** Swaps the character only; every piece of clothing and gear stays on. */
  const chooseCharacter = (hero: boolean) =>
    setDraft({
      ...draft,
      lpc: {
        ...draft.lpc,
        head: hero ? HERO_HEAD_ID : defaultLpcHead(draft.lpc.body),
        hair: hero
          ? HERO_HAIR_IDS[draft.lpc.body]
          : draft.lpc.hair?.startsWith('hero/')
            ? DEFAULT_LPC.hair
            : draft.lpc.hair,
      },
    });
  /**
   * M1: equipping/clearing one LPC layer. Clearing the face goes back to this body's default
   * head (not null), so the draft stays canonical and the renderer never sees an empty head.
   */
  const applyLpcLayer = (layerKey: keyof LpcLook, id: string | null) => {
    // Stage the competing shop-slot clear locally; do not mutate server equipment until Save.
    if (id !== null) {
      const shopSlot = shopSlotForLpcLayer(layerKey);
      if (shopSlot) setShopDraft((current) => ({ ...current, [shopSlot]: null }));
    }
    // Task 60 — the `weapon` layer and the shop-sword slot are ONE main hand: clicking an LPC
    // weapon (or clearing the layer) immediately unequips the shop sword, because rods/swords
    // persist through `/inventory/equip` right away instead of the staged Save flow.
    if (layerKey === 'weapon' && me.appearance.sword) {
      equipItem.mutate({ itemId: null, slot: 'sword' });
    }
    const lpc: LpcLook = {
      ...draft.lpc,
      [layerKey]: id === null && layerKey === 'head' ? defaultLpcHead(draft.lpc.body) : id,
    };
    // Task 63 — one main hand: clicking a field tool hides/stages-out any packed weapon (and
    // immediately unequips the shop sword — swords persist through /inventory/equip), while
    // clicking a weapon stages out the tool; the server enforces the same rules on write.
    if (layerKey === 'tool' && id !== null) {
      lpc.weapon = null;
      if (me.appearance.sword) equipItem.mutate({ itemId: null, slot: 'sword' });
    }
    if (layerKey === 'weapon' && id !== null) lpc.tool = null;
    // Combinable wings fuse their companion sheets (Monarch's dots+edge, Dragonfly/Pixie's
    // transparent overlay). The server keeps the flag only when the base set is owned, so a
    // base-only purchase stays a plain base wing.
    if (layerKey === 'back') lpc.combineWings = combinableWingSet(id) !== null;
    setDraft({ ...draft, lpc });
  };
  /**
   * Flip multi-layer fusion on the combinable wing the player is wearing, so "Khung đơn" and
   * "Ghép đa tầng" can be compared instantly in the mirror before saving.
   */
  const setWingFusion = (id: string, fused: boolean) =>
    setDraft((current) => ({ ...current, lpc: { ...current.lpc, back: id, combineWings: fused } }));
  /**
   * Shop equips route through here so the matching LPC layer is cleared in the same click. The
   * server flag and the local draft then agree that the slot holds exactly one item.
   */
  const equipShopItem = (slot: 'hat' | 'top' | 'face' | 'back' | 'rod' | 'sword', itemId: string | null) => {
    if (
      slot === 'hat' ||
      slot === 'top' ||
      slot === 'face' ||
      slot === 'back' ||
      slot === 'rod' ||
      slot === 'sword'
    ) {
      const item = itemId ? ownedClothing.find((candidate) => candidate.id === itemId) : null;
      setShopDraft((current) => ({ ...current, [slot]: item?.sprite ?? null }));
      if (slot === 'rod' || slot === 'sword') {
        if (slot === 'sword') {
          // Task 60/63 — the shop sword presents through the pack's own sheets: stage the mapped
          // LPC weapon so the mirror previews the authentic carry before the server roundtrip
          // (the server keeps the inventory item authoritative and drops any packed weapon or
          // held tool — one main hand).
          setDraft((current) => ({
            ...current,
            lpc: {
              ...current.lpc,
              weapon: itemId ? lpcWeaponForSword(item?.sprite ?? itemId) : null,
              tool: null,
            },
          }));
        }
        // Rods/swords persist immediately (no Save needed); the staged sprite is preview only.
        equipItem.mutate({ itemId, slot });
        return;
      }
      if (itemId !== null) {
        const layerKey = lpcLayerForShopSlot(slot);
        if (layerKey && draft.lpc[layerKey]) {
          setDraft((current) => ({ ...current, lpc: { ...current.lpc, [layerKey]: null } }));
        }
      }
      return;
    }
    equipItem.mutate({ itemId, slot });
  };

  return (
    <Panel
      icon={<Package size={20} />}
      eyebrow="Túi Đồ Cá Nhân"
      title="Balo, Tủ Đồ & Hồ Sơ"
      onClose={onClose}
    >
      <div className="stack" style={{ gap: 16 }}>
        {/* Navigation Tabs */}
        <div className="bp-tabs-bar" role="tablist" aria-label="Danh mục Balo">
          <button
            type="button"
            role="tab"
            className="bp-tab-btn"
            aria-selected={activeTab === 'backpack'}
            onClick={() => {
              setActiveTab('backpack');
              play('click');
            }}
          >
            <Package size={15} />
            Balo & Ngư Sản (<span className="tabular">{fishList.length}</span>)
          </button>
          <button
            type="button"
            role="tab"
            className="bp-tab-btn"
            aria-selected={activeTab === 'tackle'}
            onClick={() => {
              setActiveTab('tackle');
              play('click');
            }}
          >
            <Zap size={15} />
            Tủ Cần Câu (<span className="tabular">{ownedRodIds.size}</span>)
          </button>
          <button
            type="button"
            role="tab"
            className="bp-tab-btn"
            aria-selected={activeTab === 'wardrobe'}
            onClick={() => {
              setActiveTab('wardrobe');
              play('click');
            }}
          >
            <Shirt size={15} />
            Tủ Đồ Thời Trang
          </button>
          <button
            type="button"
            role="tab"
            className="bp-tab-btn"
            aria-selected={activeTab === 'profile'}
            onClick={() => {
              setActiveTab('profile');
              play('click');
            }}
          >
            <User size={15} />
            Hồ Sơ & Danh Hiệu
          </button>
        </div>

        {/* TAB 1: BACKPACK & FISH */}
        {activeTab === 'backpack' ? (
          <div className="stack" style={{ gap: 16 }}>
            {/* Summary Bar */}
            <div
              style={{
                background: 'linear-gradient(135deg, #f0f9ff 0%, #f5f3ff 100%)',
                border: '1px solid #bae6fd',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div className="stack" style={{ gap: 2 }}>
                <div className="tabular" style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink-info)' }}>
                  Kho Cá Trong Balo: {fishList.length} con
                </div>
                <div className="muted tabular" style={{ fontSize: 12.5 }}>
                  Tổng giá trị ước tính: ~{num(totalBackpackCoin)} Xu
                </div>
              </div>

              <div className="row wrap" style={{ gap: 8 }}>
                <Button variant="secondary" size="sm" onClick={() => setPanel('fishdex')}>
                  <BookOpen size={14} /> Từ Điển Cá ({discoveredCount}/{FISH.length})
                </Button>
                {sellableFish.length > 0 ? (
                  <Button
                    variant="reward"
                    size="sm"
                    loading={sellAllFishMutation.isPending}
                    onClick={() => setConfirmSellAll(true)}
                  >
                    <CircleDollarSign size={14} /> Bán tất cả (+{num(totalBackpackCoin)} Xu)
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Cave Minerals / Ores Bag (Sellable directly from Backpack!) */}
            <div
              style={{
                background: oresQuery.isError
                  ? 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)'
                  : 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                border: oresQuery.isError ? '1px solid #fca5a5' : '1px solid #fcd34d',
                borderRadius: 14,
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              {oresQuery.isError ? (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div className="stack" style={{ gap: 2 }}>
                    <div
                      className="row"
                      style={{ gap: 6, fontWeight: 700, fontSize: 14.5, color: '#991b1b' }}
                    >
                      <CircleAlert size={15} aria-hidden="true" />
                      <span>Không tải được túi khoáng sản</span>
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {oresQuery.error instanceof ApiError
                        ? oresQuery.error.message
                        : 'Không thể đồng bộ quặng Hang Ngọc lúc này. Vui lòng thử lại.'}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={oresQuery.isFetching}
                    onClick={() => void oresQuery.refetch()}
                  >
                    <RotateCcw size={13} /> Thử lại
                  </Button>
                </div>
              ) : oresQuery.isPending ? (
                <div
                  role="status"
                  aria-live="polite"
                  aria-busy="true"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div className="stack" style={{ gap: 2 }}>
                    <div
                      className="row"
                      style={{ gap: 6, fontWeight: 700, fontSize: 14.5, color: '#92400e' }}
                    >
                      <Gem size={15} aria-hidden="true" />
                      <span>Đang tải khoáng sản...</span>
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Đang đồng bộ số lượng quặng Hang Ngọc từ máy chủ…
                    </div>
                  </div>
                  <Button variant="reward" size="sm" loading disabled>
                    Đang tải…
                  </Button>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div className="stack" style={{ gap: 2 }}>
                      <div
                        className="row tabular"
                        style={{ gap: 6, fontWeight: 700, fontSize: 14.5, color: '#92400e' }}
                      >
                        <Gem size={15} aria-hidden="true" />
                        <span>Khoáng Sản Hang Ngọc: {totalOreCount} quặng</span>
                      </div>
                      <div className="muted tabular" style={{ fontSize: 12 }}>
                        Giá trị quy đổi: ~{num(totalOreCoin)} Xu (có thể bán trực tiếp tại đây hoặc tại Lò Rèn
                        Hang Ngọc)
                      </div>
                    </div>
                    <Button
                      variant="reward"
                      size="sm"
                      disabled={totalOreCoin <= 0 || sellAllOresMutation.isPending}
                      loading={sellAllOresMutation.isPending}
                      onClick={() => sellAllOresMutation.mutate()}
                    >
                      <CircleDollarSign size={14} />{' '}
                      {totalOreCoin > 0 ? `Bán khoáng sản (+${num(totalOreCoin)} Xu)` : 'Chưa có khoáng sản'}
                    </Button>
                  </div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    {CAVE_RESOURCES.map((r) => {
                      const qty = oreResources?.[r.id] ?? 0;
                      return (
                        <span
                          key={r.id}
                          className="pill tabular"
                          style={{
                            background: qty > 0 ? '#ffffff' : 'rgba(255,255,255,0.55)',
                            border: '1px solid rgba(180, 83, 9, 0.25)',
                            color: qty > 0 ? '#1e293b' : '#78716c',
                            fontSize: 12,
                            gap: 5,
                          }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 99,
                              background: `#${r.color.toString(16).padStart(6, '0')}`,
                              display: 'inline-block',
                            }}
                          />
                          <span>{r.name}:</span>
                          <strong>×{qty}</strong>
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Active Held Fish Showcase */}
            {me.appearance.heldFish ? (
              <div
                style={{
                  background: 'linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%)',
                  border: '1.5px solid var(--primary)',
                  borderRadius: 14,
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div className="row" style={{ gap: 14, alignItems: 'center' }}>
                  <div
                    style={{
                      width: 92,
                      height: 108,
                      borderRadius: 10,
                      background: 'var(--surface)',
                      display: 'grid',
                      placeItems: 'center',
                      overflow: 'hidden',
                      border: '1px solid var(--line)',
                      padding: 4,
                    }}
                  >
                    <LiveAvatar appearance={me.appearance} width={92} height={108} label="Nhân vật cầm cá" />
                  </div>
                  <div className="stack" style={{ gap: 3 }}>
                    <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
                      <span className="pill pill-primary" style={{ fontSize: 11, fontWeight: 700 }}>
                        ĐANG CẦM TRÊN TAY
                      </span>
                      <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>
                        {heldFishInfo?.name ?? me.appearance.heldFish.speciesId}
                      </strong>
                    </div>
                    <div className="muted tabular" style={{ fontSize: 12.5 }}>
                      Kích thước:{' '}
                      <strong style={{ color: 'var(--ink)' }}>{me.appearance.heldFish.sizeCm} cm</strong> ·
                      Mọi người trên phố đều nhìn thấy!
                    </div>
                  </div>
                </div>

                <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={unholdFishMutation.isPending}
                    onClick={() => unholdFishMutation.mutate()}
                    title="Cất cá vào túi đồ (Phím tắt F)"
                  >
                    <Package size={13} /> Cất vào balo (F)
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Fish List */}
            {fishQuery.isLoading ? (
              <LoadingState rows={3} />
            ) : fishList.length === 0 ? (
              <EmptyState
                icon={<Package size={28} />}
                title="Balo hiện chưa có cá"
                body="Hãy ghé Cầu Tàu (Wobbly Pier) để thả cần câu! Cá bắt được sẽ nằm an toàn trong balo, bạn có thể chọn cầm trên tay khoe người chơi khác hoặc mang tới cửa hàng bán lấy Xu."
              />
            ) : (
              <div className="bp-fish-grid">
                {fishList.map((fish) => {
                  const rarityColor = RARITY_COLORS[fish.rarity] ?? '#57534e';
                  return (
                    <article
                      key={fish.id}
                      className={`bp-fish-card ${fish.isHeld ? 'bp-fish-card--held' : ''}`}
                    >
                      <div className="bp-fish-card-head">
                        <div
                          className={`bp-fish-thumb fish-3d-pedestal ${FISH_EFFECT_CLASS[fish.speciesId] ?? ''}`}
                        >
                          <img
                            src={fishIcon(fish.speciesId, 3)}
                            alt={fish.name}
                            className="fish-3d-float"
                            loading="lazy"
                            decoding="async"
                          />
                        </div>

                        <div className="bp-fish-meta">
                          {fish.isHeld ? <span className="bp-held-pill">Đang cầm trên tay</span> : null}
                          <strong className="bp-fish-name" title={fish.name}>
                            {fish.name}
                          </strong>
                          <div className="row tabular" style={{ gap: 5, fontSize: 11.5 }}>
                            <span style={{ color: rarityColor, fontWeight: 700 }}>
                              {RARITY_LABELS[fish.rarity as Rarity] ?? fish.rarity}
                            </span>
                            <span className="muted">·</span>
                            <span style={{ color: 'var(--ink-info)', fontWeight: 600 }}>
                              {fish.sizeCm} cm
                            </span>
                          </div>
                          <div className="muted tabular" style={{ fontSize: 11.5 }}>
                            Nặng: {fish.weightKg} kg
                          </div>
                        </div>
                      </div>

                      <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
                        {fish.isHeld ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            style={{ flex: 1 }}
                            loading={unholdFishMutation.isPending}
                            onClick={() => unholdFishMutation.mutate()}
                            title="Cất cá vào túi đồ (Phím tắt F)"
                          >
                            Cất vào balo (F)
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="primary"
                            style={{ flex: 1 }}
                            loading={holdFishMutation.isPending}
                            onClick={() => holdFishMutation.mutate(fish.id)}
                          >
                            <Hand size={13} /> Cầm trên tay
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant="reward"
                          disabled={fish.favorite || fish.aquariumSlot !== null || fish.isHeld}
                          loading={sellFishMutation.isPending}
                          onClick={() => sellFishMutation.mutate(fish.id)}
                        >
                          <CoinIcon size={12} /> +{num(fish.coinValue)}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* TAB 2: FISHING TACKLE CLOSET (TỦ DỤNG CỤ CÂU CÁ) */}
        {activeTab === 'tackle' ? (
          <div className="stack" style={{ gap: 16 }}>
            {/* Guide & Tip Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #ecfeff 0%, #f0f9ff 100%)',
                border: '1px solid #a5f3fc',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 14,
              }}
            >
              <div className="stack" style={{ gap: 2, flex: 1, minWidth: 220 }}>
                <div
                  className="tabular"
                  style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink-info)' }}
                >
                  Tủ Cần Câu Cá Của Bạn ({ownedRodsList.length} chiếc)
                </div>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Chỉ hiển thị các cần câu bạn đã sở hữu. Cầm cần trên tay để tự do di chuyển (WASD) khắp thị
                  trấn tới hồ câu.
                </div>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <Button variant="secondary" size="sm" onClick={() => setPanel('fishdex')}>
                  <BookOpen size={14} /> Từ Điển Cá
                </Button>
              </div>
            </div>

            {/* Currently Equipped Rod Showcase */}
            {equippedRodId && FISHING_RODS[equippedRodId] ? (
              <div
                style={{
                  background: 'linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%)',
                  border: '1.5px solid var(--primary)',
                  borderRadius: 14,
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div className="row" style={{ gap: 14, alignItems: 'center' }}>
                  <div
                    className={ROD_EFFECT_CLASS[equippedRodId] ?? ''}
                    style={{
                      width: 60,
                      height: 60,
                      borderRadius: 12,
                      background: 'var(--surface)',
                      display: 'grid',
                      placeItems: 'center',
                      border: '1px solid var(--line)',
                      padding: 4,
                    }}
                  >
                    <img
                      src={itemIcon(equippedRodId, 'rod', { w: 1, h: 1 }, 4)}
                      alt={FISHING_RODS[equippedRodId].name}
                      style={{ maxHeight: '85%', maxWidth: '85%', objectFit: 'contain' }}
                    />
                  </div>
                  <div className="stack" style={{ gap: 3 }}>
                    <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
                      <span className="pill pill-primary" style={{ fontSize: 11, fontWeight: 700 }}>
                        ĐANG CẦM TRÊN TAY
                      </span>
                      <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>
                        {FISHING_RODS[equippedRodId].name}
                      </strong>
                    </div>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {FISHING_RODS[equippedRodId].description}
                    </div>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  loading={equipItem.isPending && equipItem.variables?.slot === 'rod'}
                  onClick={() => equipShopItem('rod', null)}
                  title="Cất cần câu vào tủ/túi đồ (Phím tắt F)"
                >
                  Tháo
                </Button>
              </div>
            ) : null}

            {/* Owned Rods Grid */}
            {ownedRodsList.length === 0 ? (
              <EmptyState
                icon={<Package size={26} />}
                title="Chưa có cần câu nào trong tủ đồ"
                body="Hãy di chuyển đến Tiệm Ngư Cụ ở khu vực phía đông thị trấn để trang bị chiếc cần câu đầu tiên nhé!"
              />
            ) : (
              <div className="fshop-grid">
                {ownedRodsList.map((rod) => {
                  const isEquipped = equippedRodId === rod.id;
                  const rarityColor = RARITY_COLORS[rod.rarity] ?? '#57534e';
                  const fxClass = ROD_EFFECT_CLASS[rod.id] ?? '';
                  const prestige = prestigeClassForRarity(rod.rarity, 'card');

                  return (
                    <div
                      key={rod.id}
                      className={`fshop-card ${isEquipped ? 'fshop-card--equipped' : ''} ${fxClass} ${prestige}`}
                      style={{ borderColor: rarityBorder(rod.rarity) }}
                    >
                      <div className="row" style={{ gap: 12, alignItems: 'center' }}>
                        <div
                          style={{
                            width: 60,
                            height: 60,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'var(--surface-2)',
                            borderRadius: 10,
                            padding: 4,
                            border: '1px solid var(--line)',
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={itemIcon(rod.id, 'rod', { w: 1, h: 1 }, 4)}
                            alt={rod.name}
                            loading="lazy"
                            decoding="async"
                            style={{ maxWidth: '88%', maxHeight: '88%', objectFit: 'contain' }}
                          />
                        </div>

                        <div className="stack" style={{ gap: 3, flex: 1, minWidth: 0 }}>
                          <div className="row between" style={{ gap: 6, alignItems: 'center' }}>
                            <strong
                              style={{
                                fontSize: 14,
                                color: 'var(--ink)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {rod.name}
                            </strong>
                            {isEquipped ? (
                              <span
                                className="pill pill-success"
                                style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px' }}
                              >
                                ✓ Đang cầm
                              </span>
                            ) : null}
                          </div>
                          <span style={{ color: rarityColor, fontSize: 11.5, fontWeight: 700 }}>
                            {RARITY_LABELS[rod.rarity]}
                          </span>
                        </div>
                      </div>

                      <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
                        {rod.description}
                      </p>

                      {/* Stat Badges */}
                      <div className="row wrap tabular" style={{ gap: 6, fontSize: 11 }}>
                        <span className="pill pill-info" style={{ fontSize: 11, padding: '2px 8px' }}>
                          <Sparkles size={11} /> Bóng lớn +{(rod.shadowBonus * 100).toFixed(0)}%
                        </span>
                        <span className="pill pill-warn" style={{ fontSize: 11, padding: '2px 8px' }}>
                          <Zap size={11} /> Phản xạ +{rod.reactionBonusMs}ms
                        </span>
                        <span className="pill pill-primary" style={{ fontSize: 11, padding: '2px 8px' }}>
                          Cắn mồi +{(rod.biteSpeedBonus * 100).toFixed(0)}%
                        </span>
                      </div>

                      <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                        {isEquipped ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            block
                            loading={equipItem.isPending && equipItem.variables?.slot === 'rod'}
                            onClick={() => equipShopItem('rod', null)}
                          >
                            Tháo
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            block
                            loading={equipItem.isPending && equipItem.variables?.itemId === rod.id}
                            onClick={() => equipShopItem('rod', rod.id)}
                          >
                            Cầm cần trên tay
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* TAB 3: WARDROBE & APPEARANCE STUDIO */}
        {activeTab === 'wardrobe' ? (
          <div className="split" style={{ alignItems: 'flex-start' }}>
            {/* LEFT COLUMN: DRESSING ROOM & INTERACTIVE PREVIEW */}
            {/* Locked 280px rail. Without maxWidth/flex the auto grid track of `.stack` sizes to
                the widest child, so the save/undo action row used to stretch the mirror stage
                past the column and over the item grid. */}
            <div
              className="sticky stack"
              style={{
                width: 280,
                minWidth: 280,
                maxWidth: 280,
                flex: '0 0 280px',
                boxSizing: 'border-box',
                gap: 14,
              }}
            >
              {/* Preview Mirror Frame */}
              <div
                style={{
                  // Belt and braces with the column's maxWidth: the mirror can never exceed its rail.
                  width: '100%',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                  background:
                    'linear-gradient(180deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.85) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: 14,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                }}
              >
                <span className="pill pill-primary" style={{ fontSize: 11, alignSelf: 'center' }}>
                  {me.title}
                </span>
                <div
                  style={{
                    width: '100%',
                    height: 240,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: 10,
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.08) 0%, transparent 70%)',
                  }}
                >
                  <div
                    className={getAppearanceAuraClass(preview)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '100%',
                      height: '100%',
                      maxHeight: '100%',
                      maxWidth: '100%',
                      minHeight: 0,
                      minWidth: 0,
                      padding: 0,
                      boxSizing: 'border-box',
                    }}
                  >
                    <LiveAvatar
                      appearance={preview}
                      dir={previewDir}
                      width={236}
                      height={236}
                      label="Xem trước diện mạo, giống hệt nhân vật ngoài phố"
                    />
                  </div>

                  {/* Sleek floating rotate control: one tap cycles the avatar through
                      front → left → back → right (0 → 1 → 3 → 2), replacing the three bulky
                      "Chính diện / Nghiêng / Sau lưng" buttons that ate the mirror's height. */}
                  <IconButton
                    label="Xoay nhân vật (360°)"
                    onClick={() =>
                      setPreviewDir((current) =>
                        current === 0 ? 1 : current === 1 ? 3 : current === 3 ? 2 : 0,
                      )
                    }
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 2,
                      width: 32,
                      height: 32,
                      background: 'rgba(15, 23, 42, 0.55)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      backdropFilter: 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      color: '#f1f5f9',
                    }}
                  >
                    <RotateCw size={15} />
                  </IconButton>
                </div>

                {/* Save/undo sit on their own row: sharing a line with the title pill needed
                    ~330px of min-content and dragged the whole mirror stage wider than 280px. */}
                {wardrobeDirty || status !== me.statusText ? (
                  <div className="row wrap" style={{ width: '100%', gap: 6 }}>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={saveProfile.isPending}
                      onClick={() => saveProfile.mutate()}
                      title="Lưu diện mạo hiện tại lên server"
                    >
                      <Save size={13} /> Lưu diện mạo
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saveProfile.isPending}
                      onClick={() => {
                        setDraft(draftFrom(me.appearance));
                        setShopDraft({
                          hat: me.appearance.hat ?? null,
                          top: me.appearance.top ?? null,
                          face: me.appearance.face ?? null,
                          back: me.appearance.back ?? null,
                          rod: me.appearance.rod ?? null,
                          sword: me.appearance.sword ?? null,
                        });
                        setStatus(me.statusText);
                      }}
                      title="Khôi phục diện mạo đã lưu trên server"
                    >
                      <RotateCcw size={13} /> Hoàn tác
                    </Button>
                  </div>
                ) : null}
              </div>

              {/* Currently Equipped Slots Summary */}
              <div
                style={{
                  background: 'var(--surface-1)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="row between" style={{ alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                    ĐANG TRANG BỊ
                  </span>
                  <span className="muted" style={{ fontSize: 10 }}>
                    Nhấn slot để xem đồ
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {MERGED_SLOTS.map((def) => {
                    const stagedSlot =
                      def.shopSlot === 'hat' ||
                      def.shopSlot === 'top' ||
                      def.shopSlot === 'face' ||
                      def.shopSlot === 'back';
                    const shopItem = def.shopSlot
                      ? ownedClothing.find(
                          (i) =>
                            i.slot === def.shopSlot &&
                            (stagedSlot
                              ? i.sprite === shopDraft[def.shopSlot as keyof typeof shopDraft]
                              : i.equipped),
                        )
                      : undefined;
                    const lpcLayer = def.layers.find((l) => {
                      const val = draft.lpc[l.key] as string | null;
                      if (!val) return false;
                      if (l.key === 'head' && LPC_DEFAULT_HEAD_IDS.includes(val)) return false;
                      return true;
                    });
                    const lpcId = lpcLayer ? (draft.lpc[lpcLayer.key] as string | null) : null;
                    const lpcItem = lpcId ? (lpcItems.find((i) => i.id === lpcId) ?? null) : null;
                    // Shop wins visually over the LPC layer, so the cell mirrors that.
                    const showShop = Boolean(shopItem);
                    const showLpc = !shopItem && Boolean(lpcItem) && Boolean(lpcLayer);
                    const filled = showShop || showLpc;
                    return (
                      <div
                        key={def.key}
                        style={{
                          background: filled ? 'rgba(56, 189, 248, 0.08)' : 'var(--surface-2)',
                          border: filled ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid var(--border)',
                          borderRadius: 8,
                          padding: '6px 4px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 3,
                          position: 'relative',
                          cursor: 'pointer',
                        }}
                        onClick={() => {
                          setMergedSlot(def.key);
                          setSubKey('all');
                          setGridPage(1);
                          play('click');
                        }}
                        title={
                          filled
                            ? `Đang mang ${def.label}. Nhấn để xem slot này.`
                            : `Chưa trang bị ${def.label}. Nhấn để xem slot này.`
                        }
                      >
                        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{def.barLabel}</span>
                        <div
                          className={spritePrestigeClass(shopItem?.sprite, 'card')}
                          style={{
                            width: 44,
                            height: 44,
                            padding: 2,
                            boxSizing: 'border-box',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                          }}
                        >
                          {shopItem ? (
                            <ShopThumb
                              item={shopItem}
                              look={draft.lpc}
                              skin={draft.skin}
                              hairColor={draft.hairColor}
                              byId={lpcById}
                            />
                          ) : lpcItem && lpcLayer ? (
                            <LpcThumb
                              item={lpcItem}
                              layerKey={String(lpcLayer.key)}
                              look={draft.lpc}
                              skin={draft.skin}
                              hairColor={draft.hairColor}
                              clothTint={clothTintFor(lpcLayer.key)}
                            />
                          ) : (
                            <span style={{ fontSize: 11, color: '#64748b' }}>—</span>
                          )}
                        </div>
                        {filled ? (
                          <button
                            type="button"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#ef4444',
                              fontSize: 9,
                              cursor: 'pointer',
                              padding: 0,
                              textDecoration: 'underline',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (shopItem && def.shopSlot) {
                                equipShopItem(def.shopSlot, null);
                              } else if (lpcLayer) {
                                setDraft({
                                  ...draft,
                                  lpc: clearLpcLayers(draft.lpc, [lpcLayer]),
                                });
                              }
                            }}
                          >
                            Tháo
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: UNIFIED WARDROBE */}
            <div className="stack" style={{ gap: 16, flex: 1 }}>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {import.meta.env.DEV ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={grantAllWardrobe.isPending}
                    onClick={() => grantAllWardrobe.mutate()}
                    title="Chỉ dùng trong môi trường phát triển"
                  >
                    🔓 Mở khóa tất cả để test
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setPanel('shop-fashion')}>
                  👗 Tiệm thời trang
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPanel('shop-rods')}>
                  🎣 Tiệm cần câu
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPanel('shop-swords')}>
                  ⚔ Tiệm vũ khí
                </Button>
              </div>

              {/* Compact identity row: body shape + the skin palette. Colours of *clothing* are
                  handled by the dye shop, but the character's own skin tone always lives here. */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  background: 'var(--surface-1)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: '8px 12px',
                }}
              >
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${draft.lpc.body === 'male' ? 'btn-primary' : 'btn-secondary'}`}
                    aria-pressed={draft.lpc.body === 'male'}
                    onClick={() => switchBody('male')}
                  >
                    👨 Nam
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${draft.lpc.body === 'female' ? 'btn-primary' : 'btn-secondary'}`}
                    aria-pressed={draft.lpc.body === 'female'}
                    onClick={() => switchBody('female')}
                  >
                    👩 Nữ
                  </button>
                </div>
                <div className="row" style={{ gap: 6 }} role="group" aria-label="Kiểu nhân vật">
                  <button
                    type="button"
                    className={`btn btn-sm ${heroLook ? 'btn-secondary' : 'btn-primary'}`}
                    aria-pressed={!heroLook}
                    onClick={() => chooseCharacter(false)}
                  >
                    Cổ điển
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${heroLook ? 'btn-primary' : 'btn-secondary'}`}
                    aria-pressed={heroLook}
                    onClick={() => chooseCharacter(true)}
                  >
                    ✨ Anime 3D
                  </button>
                </div>

                {/* Skin tone palette: always visible at the top of the wardrobe so the character's
                    complexion is never buried inside a slot. */}
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Màu da:</span>
                  <div className="swatches" role="radiogroup" aria-label="Màu da">
                    {SKIN_TONES.map((color, idx) => {
                      const active = draft.skin === idx;
                      return (
                        <button
                          key={color}
                          type="button"
                          className="swatch"
                          style={{
                            background: color,
                            border: '2px solid #fff',
                            boxShadow: active
                              ? '0 0 0 2px #fff, 0 0 0 4px var(--primary)'
                              : '0 0 0 1px var(--line-2)',
                            transform: active ? 'scale(1.08)' : undefined,
                          }}
                          aria-pressed={active}
                          aria-label={`Màu da ${idx + 1}`}
                          title={`Màu da ${idx + 1}`}
                          onClick={() => {
                            setDraft((d) => ({ ...d, skin: idx }));
                            play('click');
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Slot selector bar: 2 balanced rows of tabs so labels are never truncated */}
              <div
                className="tabs"
                role="tablist"
                aria-label="Chọn slot trang phục"
                style={{
                  margin: 0,
                  display: 'grid',
                  // 14 slots: two balanced rows of 7 + 7.
                  gridTemplateColumns: 'repeat(7, 1fr)',
                  gap: 4,
                  padding: '4px',
                }}
              >
                {MERGED_SLOTS.map((def) => {
                  const count = slotCounts.get(def.key);
                  return (
                    <button
                      key={def.key}
                      type="button"
                      role="tab"
                      className="tab"
                      aria-selected={mergedSlot === def.key}
                      title={`${def.label}: ${count?.total ?? 0} món${count?.detail ? ` (gộp ${count.detail} đầu + phụ kiện mặt)` : ''}`}
                      style={{
                        padding: '6px 4px',
                        fontSize: 11.5,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                      }}
                      onClick={() => {
                        setMergedSlot(def.key);
                        setSubKey('all');
                        setGridPage(1);
                        play('click');
                      }}
                    >
                      {def.barLabel} {count?.total ?? 0}
                    </button>
                  );
                })}
              </div>

              {/* Unified item grid for the selected slot */}
              <section className="stack" style={{ gap: 12 }} aria-label={`Tủ đồ slot ${activeDef.label}`}>
                {/* Sub-category chips (pack-creator style): same-slot items share this filter row */}
                {activeDef.subs?.length ? (
                  <div className="row wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${subKey === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                      aria-pressed={subKey === 'all'}
                      onClick={() => {
                        setSubKey('all');
                        setGridPage(1);
                      }}
                    >
                      Tất cả ({activeShopItems.length + activeLpcCandidates.length})
                    </button>
                    {activeDef.subs.map((sub) => {
                      const subCount = activeLpcCandidates.filter((c) => sub.test(c.item)).length;
                      if (subCount === 0) return null;
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          className={`btn btn-sm ${subKey === sub.key ? 'btn-primary' : 'btn-secondary'}`}
                          aria-pressed={subKey === sub.key}
                          onClick={() => {
                            setSubKey(sub.key);
                            setGridPage(1);
                          }}
                        >
                          {sub.label} ({subCount})
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {/* Merged source grid: owned shop items + LPC layers for this slot, 60 cards/page */}
                {gridShopItems.length === 0 && gridLpcCandidates.length === 0 ? (
                  <EmptyState
                    icon={<Shirt size={26} />}
                    title={`Chưa có món nào cho slot ${activeDef.label}`}
                    body="Ghé các cửa hàng trong thị trấn để sắm thêm đồ cho slot này."
                  />
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))',
                      gap: 12,
                    }}
                  >
                    {pagedShopItems.map((item) => {
                      const isEquipped =
                        item.slot === 'hat' ||
                        item.slot === 'top' ||
                        item.slot === 'face' ||
                        item.slot === 'back'
                          ? shopDraft[item.slot] === item.sprite
                          : item.equipped;
                      const rarityColor = RARITY_COLORS[item.rarity] ?? '#94a3b8';
                      // Neutral hairline until equipped; the rarity glow is an equipped reward.
                      const frame = wardrobeCardFrame(isEquipped, item.rarity);
                      return (
                        <div
                          key={item.id}
                          className={`card ${frame.fx}`.trim()}
                          style={{
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            position: 'relative',
                            border: frame.border,
                            background: frame.background,
                          }}
                        >
                          <span
                            className="pill"
                            style={{
                              position: 'absolute',
                              top: 8,
                              left: 8,
                              fontSize: 9,
                              fontWeight: 700,
                              padding: '2px 6px',
                              zIndex: 3,
                              background: 'var(--surface)',
                              color: rarityColor,
                              border: `1px solid ${rarityColor}66`,
                            }}
                          >
                            {RARITY_LABELS[item.rarity as Rarity] ?? item.rarity}
                          </span>
                          {isEquipped ? (
                            <span
                              className="pill pill-primary"
                              style={{
                                position: 'absolute',
                                top: 8,
                                right: 8,
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                zIndex: 3,
                              }}
                            >
                              ✓ Đang mặc
                            </span>
                          ) : null}

                          <div
                            style={{
                              height: 110,
                              display: 'grid',
                              placeItems: 'center',
                              background: 'var(--surface-2)',
                              border: '1px solid var(--line)',
                              borderRadius: 10,
                              overflow: 'hidden',
                              padding: 6,
                            }}
                          >
                            <ShopThumb
                              item={item}
                              look={draft.lpc}
                              skin={draft.skin}
                              hairColor={draft.hairColor}
                              byId={lpcById}
                            />
                          </div>

                          <div className="stack" style={{ gap: 2 }}>
                            <strong
                              style={{
                                fontSize: 13,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {item.name}
                            </strong>
                          </div>

                          <Button
                            size="sm"
                            variant={isEquipped ? 'secondary' : 'primary'}
                            block
                            style={{ marginTop: 'auto' }}
                            loading={equipItem.isPending && equipItem.variables?.itemId === item.id}
                            onClick={() => {
                              equipShopItem(
                                item.slot as 'hat' | 'top' | 'face' | 'back' | 'rod' | 'sword',
                                isEquipped ? null : item.id,
                              );
                            }}
                          >
                            {equipLabel(item, isEquipped)}
                          </Button>
                        </div>
                      );
                    })}

                    {pagedLpcCandidates.map(({ item, layerKey, layerLabel }) => {
                      const isWorn = (draft.lpc[layerKey] as string | null) === item.id;
                      // Canonical rarity comes straight from the shop item, so the badge can never
                      // disagree with the shop card or the in-world prestige aura.
                      const lpcRarity = LPC_SHOP_BY_ID[item.id]?.rarity ?? 'common';
                      const lpcRarityColor = RARITY_COLORS[lpcRarity] ?? '#94a3b8';
                      // Combinable wing sets advertise their fusion (Monarch dots+edge, etc.).
                      const wing = combinableWingSet(item.id);
                      const fused = draft.lpc.combineWings === true;
                      const wingChips = combinableWingLayerChips(item.id, fused);
                      // Same rule as the shop cards: neutral hairline until the layer is worn.
                      const frame = wardrobeCardFrame(isWorn, lpcRarity);
                      return (
                        <div
                          key={`lpc:${item.id}`}
                          className={`card ${frame.fx}`.trim()}
                          style={{
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            position: 'relative',
                            border: frame.border,
                            background: frame.background,
                          }}
                        >
                          <span
                            className="pill"
                            style={{
                              position: 'absolute',
                              top: 8,
                              left: 8,
                              fontSize: 9,
                              fontWeight: 700,
                              padding: '2px 6px',
                              zIndex: 3,
                              background: 'var(--surface)',
                              color: lpcRarityColor,
                              border: `1px solid ${lpcRarityColor}66`,
                            }}
                          >
                            {RARITY_LABELS[lpcRarity as Rarity] ?? lpcRarity}
                          </span>
                          {isWorn ? (
                            <span
                              className="pill pill-primary"
                              style={{
                                position: 'absolute',
                                top: 8,
                                right: 8,
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '2px 6px',
                                zIndex: 3,
                              }}
                            >
                              ✓ Đang mặc
                            </span>
                          ) : null}
                          <div
                            style={{
                              height: 110,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'var(--surface-2)',
                              border: '1px solid var(--line)',
                              borderRadius: 10,
                              overflow: 'hidden',
                            }}
                          >
                            <LpcThumb
                              item={item}
                              layerKey={String(layerKey)}
                              look={draft.lpc}
                              skin={draft.skin}
                              hairColor={draft.hairColor}
                              clothTint={clothTintFor(layerKey)}
                            />
                          </div>

                          <div className="stack" style={{ gap: 2 }}>
                            <strong
                              style={{
                                fontSize: 13,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                              title={item.name}
                            >
                              {item.name}
                            </strong>
                            <span className="muted" style={{ fontSize: 11 }}>
                              Lớp {layerLabel}
                            </span>
                          </div>

                          {wing ? (
                            <div className="stack" style={{ gap: 5 }}>
                              <span
                                className="pill"
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '3px 7px',
                                  alignSelf: 'flex-start',
                                  color: '#fbbf24',
                                  background: 'rgba(251, 191, 36, 0.12)',
                                  border: '1px solid rgba(251, 191, 36, 0.45)',
                                }}
                              >
                                {COMBINABLE_WING_BADGE}
                              </span>
                              <div className="row wrap" style={{ gap: 4 }}>
                                {wingChips.map((chip) => (
                                  <span
                                    key={chip.label}
                                    className="pill"
                                    style={{
                                      fontSize: 9,
                                      fontWeight: 600,
                                      padding: '2px 5px',
                                      opacity: chip.active ? 1 : 0.5,
                                      color: chip.active ? '#fde68a' : 'var(--text-muted)',
                                      background: chip.active
                                        ? 'rgba(251, 191, 36, 0.14)'
                                        : 'rgba(255, 255, 255, 0.04)',
                                      border: `1px solid ${
                                        chip.active ? 'rgba(251, 191, 36, 0.5)' : 'var(--border)'
                                      }`,
                                    }}
                                  >
                                    {chip.active ? '✓ ' : ''}
                                    {chip.label}
                                  </span>
                                ))}
                              </div>
                              {isWorn ? (
                                <Button
                                  size="sm"
                                  variant={fused ? 'primary' : 'secondary'}
                                  block
                                  onClick={() => setWingFusion(item.id, !fused)}
                                >
                                  {fused ? '✨ Đang ghép đa tầng' : 'Chỉ khung đơn'}
                                </Button>
                              ) : null}
                            </div>
                          ) : null}

                          <Button
                            size="sm"
                            variant={isWorn ? 'secondary' : 'primary'}
                            block
                            style={{ marginTop: 'auto' }}
                            onClick={() => applyLpcLayer(layerKey, isWorn ? null : item.id)}
                          >
                            {isWorn ? 'Tháo' : 'Mặc'}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pagination: prev/next + x/y, shown only when the slot spans multiple pages */}
                {gridPages > 1 ? (
                  <div className="row" style={{ gap: 10, alignItems: 'center', justifyContent: 'center' }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={gridPageSafe <= 1}
                      onClick={() => setGridPage(gridPageSafe - 1)}
                    >
                      ← Trước
                    </Button>
                    <span className="muted" style={{ fontSize: 12 }}>
                      Trang {gridPageSafe}/{gridPages} · {gridTotal} món
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={gridPageSafe >= gridPages}
                      onClick={() => setGridPage(gridPageSafe + 1)}
                    >
                      Sau →
                    </Button>
                  </div>
                ) : null}
              </section>

              {/* Shop navigation + boat note (zero-dead-ends) */}
              <div
                style={{
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  borderRadius: 10,
                  padding: 10,
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  💡 Tủ đồ này gộp đồ shop và trang phục miễn phí theo slot. Hàng trăm trang phục cao cấp mở
                  khoá ở Tiệm Thời Trang; thuyền bè được trang bị ở Tiệm Ngư Cụ.
                </span>
                <Button size="sm" variant="primary" onClick={() => setPanel('shop-fashion')}>
                  Đến cửa hàng
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {/* TAB 4: PROFILE & RECORDS */}
        {activeTab === 'profile' ? (
          <div className="stack" style={{ gap: 16 }}>
            <div
              style={{
                display: 'flex',
                gap: 18,
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: 14,
                padding: 18,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <div
                className={getAppearanceAuraClass(me.appearance)}
                style={{
                  width: 112,
                  height: 132,
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--surface-2)',
                  border: '1px solid var(--line)',
                  borderRadius: 12,
                  position: 'relative',
                  overflow: 'hidden',
                  padding: 4,
                }}
              >
                <LiveAvatar appearance={me.appearance} width={112} height={132} label={me.displayName} />
              </div>

              <div className="stack" style={{ gap: 6, flex: 1, minWidth: 200 }}>
                <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                  <h2 style={{ margin: 0 }}>{me.displayName}</h2>
                  <span className="pill pill-primary">{me.title}</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Gia nhập Cozy Town: {formatDateSafe(me.createdAt)}
                </div>
                <div className="row wrap tabular" style={{ gap: 16, marginTop: 4 }}>
                  <span
                    className="row"
                    style={{ gap: 6, fontSize: 14, fontWeight: 700, color: 'var(--ink-warn)' }}
                  >
                    <CoinIcon size={16} /> {num(me.balances.coin)} Xu
                  </span>
                  <span
                    className="row"
                    style={{ gap: 6, fontSize: 14, fontWeight: 700, color: 'var(--reward)' }}
                  >
                    <Trophy size={16} /> {num(me.balances.fame)} Danh tiếng
                  </span>
                </div>
              </div>
            </div>

            {/* Custom Status Text */}
            <section className="stack" style={{ gap: 6 }}>
              <label htmlFor="profile-status" style={{ fontWeight: 600, fontSize: 14 }}>
                Trạng thái hoạt động
              </label>
              <div className="row wrap" style={{ gap: 8 }}>
                <input
                  id="profile-status"
                  className="input"
                  type="text"
                  maxLength={60}
                  placeholder="Ví dụ: Đang đi câu cá ngoài bến tàu…"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  style={{ flex: 1, minWidth: 200 }}
                />
                <Button
                  variant="primary"
                  disabled={status === me.statusText}
                  loading={saveProfile.isPending}
                  onClick={() => saveProfile.mutate()}
                >
                  Cập nhật
                </Button>
              </div>
            </section>

            {/* Fish Compendium Card */}
            <div
              style={{
                background: 'linear-gradient(135deg, #f0f9ff 0%, #f5f3ff 100%)',
                border: '1px solid #bae6fd',
                borderRadius: 14,
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div className="stack" style={{ gap: 4 }}>
                <span
                  className="row"
                  style={{ gap: 8, fontWeight: 700, fontSize: 16, color: 'var(--ink-info)' }}
                >
                  <BookOpen size={20} style={{ color: '#b45309' }} />
                  Bách Khoa Thủy Cung
                </span>
                <span className="muted tabular" style={{ fontSize: 13 }}>
                  Bạn đã thu phục {discoveredCount} / {FISH.length} loài cá bí ẩn!
                </span>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  setPanel('fishdex');
                }}
              >
                Mở Từ Điển Cá Chi Tiết
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Confirm Sell All Dialog */}
      {confirmSellAll ? (
        <ConfirmDialog
          title="Bán tất cả cá trong balo?"
          body={`Bán ${sellableFish.length} con cá chưa được giữ hoặc trưng bày để nhận +${num(totalBackpackCoin)} Xu? Cá yêu thích, cá trong bể và cá đang cầm được giữ lại.`}
          confirmLabel={`Bán tất cả (+${num(totalBackpackCoin)} Xu)`}
          loading={sellAllFishMutation.isPending}
          onConfirm={() => sellAllFishMutation.mutate()}
          onClose={() => setConfirmSellAll(false)}
        />
      ) : null}
    </Panel>
  );
}
