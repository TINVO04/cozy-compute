import {
  CAVE_RESOURCES,
  FISHING_RODS,
  FISH,
  RARITY_LABELS,
  caveSaleValue,
  normalizeRodId,
  type Appearance,
  type CaveResource,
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
  Shirt,
  Sparkles,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { net } from '../../game/net';
import { setLocalAppearance, setLocalHeldFish } from '../../game/scenes';

import { LiveAvatar } from '../../ui/LiveAvatar';
import { fishIcon, FISH_EFFECT_CLASS, ROD_EFFECT_CLASS } from '../../art/fish';
import { getAppearanceAuraClass, prestigeClassForRarity, rarityBorder } from '../../art/prestige';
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
  LoadingState,
  Panel,
  toastError,
} from '../../ui/primitives';
import { WardrobeTab } from './WardrobeTab';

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

  const [status, setStatus] = useState(me.statusText);
  const [confirmSellAll, setConfirmSellAll] = useState(false);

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

  const saveProfile = useMutation({
    mutationFn: () =>
      api<Me>('/me/profile', { method: 'PUT', body: { appearance: me.appearance, statusText: status } }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      useUi.getState().toast({ kind: 'success', title: 'Đã cập nhật trạng thái' });
    },
    onError: (err) => toastError(err, 'Không thể lưu'),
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
                  onClick={() => equipItem.mutate({ slot: 'rod', itemId: null })}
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
                            onClick={() => equipItem.mutate({ slot: 'rod', itemId: null })}
                          >
                            Tháo
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            block
                            loading={equipItem.isPending && equipItem.variables?.itemId === rod.id}
                            onClick={() => equipItem.mutate({ slot: 'rod', itemId: rod.id })}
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
        {activeTab === 'wardrobe' ? <WardrobeTab me={me} /> : null}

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
