import { BOATS, FISHING_RODS, RARITY_LABELS, type BoatConfig, type RodConfig } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Anchor, Check, Compass, Navigation, Ship, Sparkles, Trophy, Waves, Zap } from 'lucide-react';
import { useState } from 'react';
import { rodIcon, boatIcon } from '../../art/items';
import { ROD_EFFECT_CLASS } from '../../art/fish';
import { api, newIdempotencyKey, num, type Appearance, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, ConfirmDialog, LoadingState, Panel, toastError } from '../../ui/primitives';
import { setLocalAppearance } from '../../game/scenes';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';

const RARITY_COLORS: Record<string, { bg: string; border: string; text: string; bar: string }> = {
  common: { bg: '#f1f5f9', border: '#cbd5e1', text: '#475569', bar: '#94a3b8' },
  rare: { bg: '#e0f2fe', border: '#7dd3fc', text: '#0369a1', bar: '#0284c7' },
  epic: { bg: '#f3e8ff', border: '#d8b4fe', text: '#6d28d9', bar: '#7c3aed' },
  legendary: { bg: '#fef3c7', border: '#fcd34d', text: '#b45309', bar: '#d97706' },
  defiant: { bg: '#ffe4e6', border: '#fda4af', text: '#be123c', bar: '#e11d48' },
  sovereign: { bg: '#cffafe', border: '#67e8f9', text: '#0e7490', bar: '#0891b2' },
  divine: { bg: '#fef9c3', border: '#facc15', text: '#854d0e', bar: '#ca8a04' },
  eternal: { bg: '#fae8ff', border: '#e879f9', text: '#86198f', bar: '#a21caf' },
};

const SEA_ZONE_LABELS: Record<string, { title: string; desc: string; color: string }> = {
  shallows: { title: 'Đầm Lầy & Ven Bờ', desc: 'Vùng nước nông ven thị trấn', color: '#475569' },
  coastal: { title: 'Rạn San Hô Nông', desc: 'Vùng rạn san hô phát quang', color: '#0369a1' },
  open_sea: { title: 'Vịnh Biển Lộng', desc: 'Vùng nước sâu đón gió lớn', color: '#6d28d9' },
  abyss: { title: 'Rãnh Biển Sâu (Abyss)', desc: 'Vực thẳm đáy biển thần bí', color: '#b45309' },
};

type ShopEntry = { kind: 'rod'; item: RodConfig } | { kind: 'boat'; item: BoatConfig };

const BOAT_DISPLAY_OVERRIDES: Partial<Record<string, Pick<BoatConfig, 'name' | 'description'>>> = {
  boat_coracle: {
    name: 'Kayak Thám Hiểm Ven Bờ',
    description: 'Chiếc thuyền thúng đan tre nhỏ gọn, chòng chành lướt êm qua đầm lầy và cửa sông ven bờ.',
  },
};

function boatDisplayName(boat: BoatConfig) {
  return BOAT_DISPLAY_OVERRIDES[boat.id]?.name ?? boat.name;
}

function boatDisplayDescription(boat: BoatConfig) {
  return BOAT_DISPLAY_OVERRIDES[boat.id]?.description ?? boat.description;
}

function shopEntryDisplayName(entry: ShopEntry) {
  return entry.kind === 'boat' ? boatDisplayName(entry.item) : entry.item.name;
}

export function FishingShopPanel({
  me,
  onClose,
  embedded = false,
}: {
  me: Me;
  onClose: () => void;
  embedded?: boolean;
}) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const [tab, setTab] = useState<'rods' | 'boats'>('rods');
  const [confirmBuy, setConfirmBuy] = useState<ShopEntry | null>(null);

  // Shop catalog query to know what player owns/equipped
  const shopQuery = useQuery({
    queryKey: qk.shop,
    queryFn: () => api<ShopItem[]>('/shop'),
  });

  const coin = me.balances.coin;
  const items = shopQuery.data ?? [];
  const ownedRods = new Map<string, { owned: boolean; equipped: boolean }>();
  const ownedBoats = new Map<string, { owned: boolean; equipped: boolean }>();

  // Determine ownership from catalog
  for (const it of items) {
    if (it.type === 'rod') {
      ownedRods.set(it.id, {
        owned: (it.owned ?? 0) > 0,
        equipped: Boolean(it.equipped),
      });
    } else if (it.type === 'boat') {
      ownedBoats.set(it.id, {
        owned: (it.owned ?? 0) > 0,
        equipped: Boolean(it.equipped),
      });
    }
  }

  // Fallback: If starter twig rod not explicitly owned in database yet, treat as owned
  if (!ownedRods.has('rod_twig')) {
    ownedRods.set('rod_twig', { owned: true, equipped: false });
  }

  // Currently equipped rod ID from user appearance or catalog
  const equippedRodId =
    items.find((i) => i.type === 'rod' && i.equipped)?.id ??
    (me.appearance.rod ? me.appearance.rod.replace(/^rod:/, 'rod_') : 'rod_twig');

  // Currently equipped boat ID from user appearance or catalog
  const equippedBoatId =
    items.find((i) => i.type === 'boat' && i.equipped)?.id ??
    (me.appearance.boat ? me.appearance.boat.replace(/^boat:/, 'boat_') : null);
  const equippedBoat = equippedBoatId ? BOATS[equippedBoatId] : undefined;

  // Mutation: Buy Item (Rod or Boat)
  const buyMutation = useMutation({
    mutationFn: (entry: ShopEntry) =>
      api<{ coin: number }>('/shop/buy', {
        body: { itemId: entry.item.id, quantity: 1 },
        idempotencyKey: newIdempotencyKey(),
      }),
    onSuccess: (_r, entry) => {
      play('coin');
      const itemName = shopEntryDisplayName(entry);
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mua ${itemName}!`,
        body:
          entry.kind === 'rod'
            ? 'Cần câu đã được thêm vào túi đồ. Hãy bấm "Trang bị" để bắt đầu câu cá.'
            : 'Thuyền đã cập bến! Hãy bấm "Trang bị thuyền" để ra khơi từ cầu tàu bến cá.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          entry.kind === 'rod'
            ? `Chà, cây "${itemName}" này hợp tay con lắm đây! Bấm Trang bị rồi ra Cầu Hóa An thử cần ngay đi con!`
            : `Tuyệt vời! Chiếc "${itemName}" đã cập bến rồi — trang bị thuyền để ra khơi săn Cá Thần sông Đồng Nai nhé!`,
          'excited',
        );
      setConfirmBuy(null);
      refresh();
      qc.invalidateQueries({ queryKey: qk.shop });
    },
    onError: (err) => {
      toastError(err, 'Không thể hoàn tất giao dịch');
      useUi
        .getState()
        .reactNpcDialogue(
          'Khoan đã con, hình như ví Xu chưa đủ hoặc mạng vừa chập chờn. Thử kiểm tra lại giúp bác nhé!',
          'thinking',
        );
      setConfirmBuy(null);
    },
  });

  // Mutation: Equip Rod or Boat
  const equipMutation = useMutation({
    mutationFn: ({ itemId, slot }: { itemId: string; slot: 'rod' | 'boat' }) =>
      api<{ appearance: Appearance }>('/inventory/equip', {
        body: { itemId, slot },
      }),
    onSuccess: (data, { itemId, slot }) => {
      play('click');
      if (data?.appearance) {
        setLocalAppearance(data.appearance);
      }
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: data.appearance } : old));
      refresh();
      qc.invalidateQueries({ queryKey: qk.shop });
      if (slot === 'rod') {
        const rod = FISHING_RODS[itemId];
        useUi.getState().toast({
          kind: 'success',
          title: `Đã trang bị ${rod?.name ?? 'Cần câu'}`,
          body: 'Bạn đã sẵn sàng ra bến tàu săn những chú cá to nhất thị trấn!',
        });
        useUi
          .getState()
          .reactNpcDialogue(
            `Trang bị "${rod?.name ?? 'cần câu'}" gọn gàng rồi! Chúc con hôm nay giật được mẻ cá khổng lồ nhé!`,
            'happy',
          );
      } else {
        const boat = BOATS[itemId];
        useUi.getState().toast({
          kind: 'success',
          title: `Đã trang bị ${boat ? boatDisplayName(boat) : 'Thuyền'}`,
          body: 'Chiếc thuyền đã sẵn sàng tại cầu tàu! Hãy tiến lại mạn cầu để lên thuyền ra khơi.',
        });
        useUi
          .getState()
          .reactNpcDialogue(
            `Thuyền "${boat ? boatDisplayName(boat) : 'mới'}" đã neo sẵn ở bến! Chúc con thuận buồm xuôi gió nhé!`,
            'happy',
          );
      }
    },
    onError: (err) => toastError(err, 'Không thể trang bị'),
  });

  const rodsList = Object.values(FISHING_RODS);
  const boatsList = Object.values(BOATS);

  const confirmDialogNode = confirmBuy ? (
    <ConfirmDialog
      title={`Mua ${shopEntryDisplayName(confirmBuy)}?`}
      body={`Bạn có chắc muốn chi ${num(confirmBuy.item.coinPrice)} Xu để sở hữu ${
        confirmBuy.kind === 'rod' ? 'chiếc cần câu' : 'chiếc thuyền'
      } này không? Sau khi mua, bạn có thể trang bị ngay để chuẩn bị ra khơi.`}
      confirmLabel={`Mua với ${num(confirmBuy.item.coinPrice)} Xu`}
      onConfirm={() => buyMutation.mutate(confirmBuy)}
      onClose={() => setConfirmBuy(null)}
      loading={buyMutation.isPending}
    />
  ) : null;

  if (embedded) {
    return (
      <>
        <SdvShopFrame
          icon={<Anchor size={16} />}
          title="Tiệm Ngư Cụ Bác Ba"
          headTabs={
            <div className="sdv-head-tabs" role="tablist" aria-label="Danh mục ngư cụ">
              <button
                type="button"
                role="tab"
                className="sdv-head-tab"
                aria-selected={tab === 'rods'}
                onClick={() => setTab('rods')}
              >
                <Anchor size={13} /> Cần Câu ({rodsList.length})
              </button>
              <button
                type="button"
                role="tab"
                className="sdv-head-tab"
                aria-selected={tab === 'boats'}
                onClick={() => setTab('boats')}
              >
                <Ship size={13} /> Bến Thuyền ({boatsList.length})
              </button>
            </div>
          }
          wallets={
            <span className="sdv-wallet-pill tabular">
              <CoinIcon size={13} /> {num(coin)} Xu
            </span>
          }
        >
          {shopQuery.isLoading ? (
            <LoadingState rows={4} />
          ) : tab === 'rods' ? (
            rodsList.map((rod) => {
              const status = ownedRods.get(rod.id);
              const isOwned = status?.owned || (rod.id === 'rod_twig' && !status);
              const isEquipped = equippedRodId === rod.id;
              const canAfford = coin >= rod.coinPrice;
              const maxTier =
                rod.id === 'rod_twig'
                  ? 'Bóng 1–2'
                  : rod.id === 'rod_wooden'
                    ? 'Bóng 2–3'
                    : rod.id === 'rod_fiberglass'
                      ? 'Bóng 3–4'
                      : rod.id === 'rod_pro_carbon'
                        ? 'Bóng 4–5'
                        : rod.id === 'rod_golden_legend'
                          ? 'Bóng 5–6 ★'
                          : 'Bóng 6 Tối đa';

              return (
                <article
                  key={rod.id}
                  className={`sdv-row ${isEquipped ? 'is-equipped' : isOwned ? 'is-owned' : ''}`}
                >
                  <div className={`sdv-slot r-${rod.rarity}`}>
                    <img src={rodIcon(rod.id)} alt={rod.name} className="pixel" />
                  </div>
                  <div className="sdv-row-main">
                    <div className="sdv-row-title">
                      <span>{rod.name}</span>
                      <span className="sdv-tag is-neutral">{RARITY_LABELS[rod.rarity]}</span>
                      {isEquipped ? (
                        <span className="sdv-tag is-equipped">
                          <Check size={10} /> Đang dùng
                        </span>
                      ) : null}
                    </div>
                    <p className="sdv-row-desc">{rod.description}</p>
                    <div className="sdv-tags">
                      <span className="sdv-tag is-gold">
                        <Trophy size={10} /> {maxTier}
                      </span>
                      <span className={`sdv-tag ${rod.biteSpeedBonus > 0 ? 'is-sky' : 'is-neutral'}`}>
                        <Zap size={10} />{' '}
                        {rod.biteSpeedBonus > 0
                          ? `Cắn +${Math.round(rod.biteSpeedBonus * 100)}%`
                          : 'Tốc độ cơ bản'}
                      </span>
                      <span className={`sdv-tag ${rod.reactionBonusMs > 0 ? 'is-epic' : 'is-neutral'}`}>
                        <Sparkles size={10} />{' '}
                        {rod.reactionBonusMs > 0 ? `Phản xạ +${rod.reactionBonusMs}ms` : 'Tiêu chuẩn'}
                      </span>
                    </div>
                  </div>
                  <div className="sdv-row-act">
                    <span className="sdv-price tabular">
                      <CoinIcon size={13} />
                      {rod.coinPrice === 0 ? 'Miễn phí' : `${num(rod.coinPrice)} Xu`}
                    </span>
                    {isEquipped ? (
                      <SdvShopBtn variant="ghost" disabled>
                        <Check size={12} /> Đang dùng
                      </SdvShopBtn>
                    ) : isOwned ? (
                      <SdvShopBtn
                        variant="equip"
                        disabled={equipMutation.isPending}
                        onClick={() => equipMutation.mutate({ itemId: rod.id, slot: 'rod' })}
                      >
                        Trang bị cần
                      </SdvShopBtn>
                    ) : (
                      <SdvShopBtn
                        variant={canAfford ? 'buy' : 'ghost'}
                        disabled={!canAfford || buyMutation.isPending}
                        onClick={() => setConfirmBuy({ kind: 'rod', item: rod })}
                      >
                        {canAfford ? 'Mua ngay' : 'Thiếu Xu'}
                      </SdvShopBtn>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            boatsList.map((boat) => {
              const boatName = boatDisplayName(boat);
              const boatDescription = boatDisplayDescription(boat);
              const status = ownedBoats.get(boat.id);
              const isOwned = Boolean(status?.owned);
              const isEquipped = equippedBoatId === boat.id;
              const canAfford = coin >= boat.coinPrice;
              const zoneInfo = SEA_ZONE_LABELS[boat.seaZoneAccess] ?? SEA_ZONE_LABELS.shallows!;

              return (
                <article
                  key={boat.id}
                  className={`sdv-row ${isEquipped ? 'is-equipped' : isOwned ? 'is-owned' : ''}`}
                >
                  <div className={`sdv-slot is-lg r-${boat.rarity}`}>
                    <img src={boatIcon(boat.id)} alt={boatName} className="pixel" />
                  </div>
                  <div className="sdv-row-main">
                    <div className="sdv-row-title">
                      <span>{boatName}</span>
                      <span className="sdv-tag is-neutral">{RARITY_LABELS[boat.rarity]}</span>
                      {isEquipped ? (
                        <span className="sdv-tag is-equipped">
                          <Check size={10} /> Đang trang bị
                        </span>
                      ) : null}
                    </div>
                    <p className="sdv-row-desc">{boatDescription}</p>
                    <div className="sdv-tags">
                      <span className="sdv-tag is-sky">
                        <Navigation size={10} /> {boat.speed} px/s
                      </span>
                      <span className="sdv-tag is-epic">
                        <Waves size={10} /> {zoneInfo.title}
                      </span>
                      <span className="sdv-tag is-neutral">
                        <Compass size={10} /> {zoneInfo.desc}
                      </span>
                    </div>
                  </div>
                  <div className="sdv-row-act">
                    <span className="sdv-price tabular">
                      <CoinIcon size={13} /> {num(boat.coinPrice)} Xu
                    </span>
                    {isEquipped ? (
                      <SdvShopBtn variant="ghost" disabled>
                        <Check size={12} /> Đang dùng
                      </SdvShopBtn>
                    ) : isOwned ? (
                      <SdvShopBtn
                        variant="equip"
                        disabled={equipMutation.isPending}
                        onClick={() => equipMutation.mutate({ itemId: boat.id, slot: 'boat' })}
                      >
                        Trang bị thuyền
                      </SdvShopBtn>
                    ) : (
                      <SdvShopBtn
                        variant={canAfford ? 'buy' : 'ghost'}
                        disabled={!canAfford || buyMutation.isPending}
                        onClick={() => setConfirmBuy({ kind: 'boat', item: boat })}
                      >
                        {canAfford ? 'Mua thuyền' : 'Thiếu Xu'}
                      </SdvShopBtn>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </SdvShopFrame>
        {confirmDialogNode}
      </>
    );
  }

  return (
    <Panel
      embedded={embedded}
      eyebrow="Cầu tàu & Bến cá Biên Hòa"
      title="Tiệm Ngư Cụ Bác Ba"
      icon={<Anchor size={20} color="#0369a1" />}
      actions={
        <span className="pill tabular" style={{ fontWeight: 700, color: 'var(--ink-warn)' }}>
          <CoinIcon size={15} /> {num(coin)} Xu
        </span>
      }
      onClose={onClose}
    >
      <div className="stack" style={{ gap: 16 }}>
        {/* Navigation Tabs Switcher */}
        <div className="tabs" role="tablist" aria-label="Danh mục ngư cụ" style={{ alignSelf: 'flex-start' }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rods'}
            className="tab"
            onClick={() => setTab('rods')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Anchor size={15} /> Cần Câu Cá ({rodsList.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'boats'}
            className="tab"
            onClick={() => setTab('boats')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Ship size={15} /> Bến Thuyền Ra Khơi ({boatsList.length})
          </button>
        </div>

        {/* Tab 1: Cần Câu (Rods) */}
        {tab === 'rods' && (
          <>
            {/* Banner introduction */}
            <div
              style={{
                background: 'linear-gradient(135deg, #f0f9ff 0%, #faf4eb 100%)',
                border: '1px solid #bae6fd',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 14,
              }}
            >
              <div style={{ flex: 1, minWidth: 220 }}>
                <h4
                  style={{
                    margin: '0 0 4px',
                    fontSize: 15,
                    color: 'var(--ink)',
                    fontWeight: 700,
                  }}
                >
                  Ngư Cụ & Cần Câu Sông Đồng Nai
                </h4>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.45 }}>
                  Cần câu xịn giúp thu hút bóng cá to hơn (Bóng 4, 5, 6 Vương miện), cá cắn mồi nhanh hơn và
                  kéo dài thời gian phản xạ.
                </p>
              </div>
              <div
                style={{
                  textAlign: 'right',
                  minWidth: 130,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--surface)',
                  border: '1px solid var(--line)',
                }}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: 'var(--muted)',
                    display: 'block',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  Cần đang dùng
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-info)' }}>
                  {FISHING_RODS[equippedRodId]?.name ?? 'Cần Cành Cây'}
                </span>
              </div>
            </div>

            {/* Rods Grid */}
            {shopQuery.isLoading ? (
              <LoadingState rows={3} />
            ) : (
              <div className="fshop-grid">
                {rodsList.map((rod) => {
                  const status = ownedRods.get(rod.id);
                  const isOwned = status?.owned || (rod.id === 'rod_twig' && !status);
                  const isEquipped = equippedRodId === rod.id;
                  const canAfford = coin >= rod.coinPrice;
                  const rStyle = RARITY_COLORS[rod.rarity] ?? RARITY_COLORS.common!;

                  const maxTier =
                    rod.id === 'rod_twig'
                      ? 'Bóng 1 - 2'
                      : rod.id === 'rod_wooden'
                        ? 'Bóng 2 - 3'
                        : rod.id === 'rod_fiberglass'
                          ? 'Bóng 3 - 4'
                          : rod.id === 'rod_pro_carbon'
                            ? 'Bóng 4 - 5'
                            : rod.id === 'rod_golden_legend'
                              ? 'Bóng 5 - 6 (Vương miện)'
                              : 'Bóng 6 Tối đa (Leviathan)';

                  return (
                    <div
                      key={rod.id}
                      className={`fshop-card ${isEquipped ? 'fshop-card--equipped' : isOwned ? 'fshop-card--owned' : ''} ${ROD_EFFECT_CLASS[rod.id] ?? ''}`}
                    >
                      <div
                        className="fshop-accent-bar"
                        style={{ background: isEquipped ? 'var(--primary)' : rStyle.bar }}
                      />

                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingTop: 4 }}>
                        <div
                          style={{
                            width: 60,
                            height: 60,
                            borderRadius: 12,
                            background: 'var(--surface-2)',
                            border: `1.5px solid ${rStyle.border}`,
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0,
                            padding: 4,
                          }}
                        >
                          <img
                            src={rodIcon(rod.id)}
                            alt={rod.name}
                            className="pixel"
                            style={{ width: 48, height: 48, objectFit: 'contain' }}
                          />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: rStyle.bg,
                                border: `1px solid ${rStyle.border}`,
                                color: rStyle.text,
                                textTransform: 'uppercase',
                              }}
                            >
                              {RARITY_LABELS[rod.rarity]}
                            </span>
                            {isEquipped && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: '#dcfce7',
                                  color: '#166534',
                                  border: '1px solid #86efac',
                                }}
                              >
                                ✓ Đang dùng
                              </span>
                            )}
                          </div>
                          <h4
                            style={{
                              margin: '5px 0 2px',
                              fontSize: 15,
                              color: 'var(--ink)',
                              fontWeight: 700,
                              lineHeight: 1.25,
                            }}
                          >
                            {rod.name}
                          </h4>
                          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>
                            {rod.description}
                          </p>
                        </div>
                      </div>

                      <div className="fshop-stats-box">
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Trophy size={13} color="#b45309" /> Hút bóng cá:
                          </span>
                          <strong style={{ color: rStyle.text }}>{maxTier}</strong>
                        </div>
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Zap size={13} color="#0369a1" /> Tốc độ cắn mồi:
                          </span>
                          <strong
                            style={{ color: rod.biteSpeedBonus > 0 ? 'var(--ink-info)' : 'var(--muted)' }}
                          >
                            {rod.biteSpeedBonus > 0
                              ? `Nhanh +${Math.round(rod.biteSpeedBonus * 100)}%`
                              : 'Cơ bản'}
                          </strong>
                        </div>
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Sparkles size={13} color="#6d28d9" /> Cửa sổ phản xạ:
                          </span>
                          <strong
                            style={{ color: rod.reactionBonusMs > 0 ? 'var(--ink-epic)' : 'var(--muted)' }}
                          >
                            {rod.reactionBonusMs > 0 ? `+${rod.reactionBonusMs}ms` : 'Tiêu chuẩn'}
                          </strong>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginTop: 'auto',
                          paddingTop: 6,
                          borderTop: '1px dashed var(--line)',
                        }}
                      >
                        <div className="fshop-price-val">
                          <CoinIcon size={16} />
                          <span>{rod.coinPrice === 0 ? 'Miễn phí' : `${num(rod.coinPrice)} Xu`}</span>
                        </div>

                        <div>
                          {isEquipped ? (
                            <Button variant="ghost" size="sm" disabled>
                              <Check size={14} /> Đang dùng
                            </Button>
                          ) : isOwned ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => equipMutation.mutate({ itemId: rod.id, slot: 'rod' })}
                              disabled={equipMutation.isPending}
                            >
                              Trang bị cần
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={!canAfford || buyMutation.isPending}
                              onClick={() => setConfirmBuy({ kind: 'rod', item: rod })}
                            >
                              {canAfford ? 'Mua ngay' : 'Thiếu Xu'}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Tab 2: Bến Thuyền (Boats) */}
        {tab === 'boats' && (
          <>
            {/* Boat Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #ecfeff 0%, #faf4eb 100%)',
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
              <div style={{ flex: 1, minWidth: 220 }}>
                <h4
                  style={{
                    margin: '0 0 4px',
                    fontSize: 15,
                    color: 'var(--ink)',
                    fontWeight: 700,
                  }}
                >
                  Bến Thuyền Ra Khơi & Hải Trình Biển Sâu
                </h4>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.45 }}>
                  Trang bị thuyền để xuất bến từ cầu tàu thị trấn. Lái thuyền vượt sóng ra biển khơi, khám phá
                  Rạn san hô, Đảo Thần Ngư và Rãnh Biển Sâu để câu những loài thủy quái cực hiếm.
                </p>
              </div>
              <div
                style={{
                  textAlign: 'right',
                  minWidth: 140,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--surface)',
                  border: '1px solid var(--line)',
                }}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: 'var(--muted)',
                    display: 'block',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  Thuyền đang trang bị
                </span>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: equippedBoatId ? 'var(--ink-info)' : 'var(--muted)',
                  }}
                >
                  {equippedBoatId
                    ? equippedBoat
                      ? boatDisplayName(equippedBoat)
                      : 'Đã trang bị thuyền'
                    : 'Chưa có thuyền'}
                </span>
              </div>
            </div>

            {/* Boats Grid */}
            {shopQuery.isLoading ? (
              <LoadingState rows={3} />
            ) : (
              <div className="fshop-grid">
                {boatsList.map((boat) => {
                  const boatName = boatDisplayName(boat);
                  const boatDescription = boatDisplayDescription(boat);
                  const status = ownedBoats.get(boat.id);
                  const isOwned = Boolean(status?.owned);
                  const isEquipped = equippedBoatId === boat.id;
                  const canAfford = coin >= boat.coinPrice;
                  const rStyle = RARITY_COLORS[boat.rarity] ?? RARITY_COLORS.common!;
                  const zoneInfo = SEA_ZONE_LABELS[boat.seaZoneAccess] ?? SEA_ZONE_LABELS.shallows!;

                  return (
                    <div
                      key={boat.id}
                      className={`fshop-card ${isEquipped ? 'fshop-card--equipped' : isOwned ? 'fshop-card--owned' : ''}`}
                    >
                      <div
                        className="fshop-accent-bar"
                        style={{ background: isEquipped ? 'var(--primary)' : rStyle.bar }}
                      />

                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingTop: 4 }}>
                        <div
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 12,
                            background: 'var(--surface-2)',
                            border: `1.5px solid ${rStyle.border}`,
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0,
                            padding: 4,
                          }}
                        >
                          <img
                            src={boatIcon(boat.id)}
                            alt={boatName}
                            className="pixel"
                            style={{ width: 54, height: 54, objectFit: 'contain' }}
                          />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: rStyle.bg,
                                border: `1px solid ${rStyle.border}`,
                                color: rStyle.text,
                                textTransform: 'uppercase',
                              }}
                            >
                              {RARITY_LABELS[boat.rarity]}
                            </span>
                            {isEquipped && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: '#dcfce7',
                                  color: '#166534',
                                  border: '1px solid #86efac',
                                }}
                              >
                                ✓ Đang trang bị
                              </span>
                            )}
                          </div>
                          <h4
                            style={{
                              margin: '5px 0 2px',
                              fontSize: 15,
                              color: 'var(--ink)',
                              fontWeight: 700,
                              lineHeight: 1.25,
                            }}
                          >
                            {boatName}
                          </h4>
                          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>
                            {boatDescription}
                          </p>
                        </div>
                      </div>

                      {/* Boat Stats */}
                      <div className="fshop-stats-box">
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Navigation size={13} color="#0369a1" /> Tốc độ lướt sóng:
                          </span>
                          <strong style={{ color: 'var(--ink-info)' }}>{boat.speed} px/giây</strong>
                        </div>
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Waves size={13} color={zoneInfo.color} /> Vùng biển:
                          </span>
                          <strong style={{ color: zoneInfo.color }}>{zoneInfo.title}</strong>
                        </div>
                        <div className="fshop-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Compass size={13} color="#b45309" /> Khu vực:
                          </span>
                          <span style={{ color: 'var(--ink-2)', fontSize: 11.5 }}>{zoneInfo.desc}</span>
                        </div>
                      </div>

                      {/* Price & Action */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginTop: 'auto',
                          paddingTop: 6,
                          borderTop: '1px dashed var(--line)',
                        }}
                      >
                        <div className="fshop-price-val">
                          <CoinIcon size={16} />
                          <span>{num(boat.coinPrice)} Xu</span>
                        </div>

                        <div>
                          {isEquipped ? (
                            <Button variant="ghost" size="sm" disabled>
                              <Check size={14} /> Đang dùng
                            </Button>
                          ) : isOwned ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => equipMutation.mutate({ itemId: boat.id, slot: 'boat' })}
                              disabled={equipMutation.isPending}
                            >
                              Trang bị thuyền
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={!canAfford || buyMutation.isPending}
                              onClick={() => setConfirmBuy({ kind: 'boat', item: boat })}
                            >
                              {canAfford ? 'Mua thuyền' : 'Thiếu Xu'}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation Dialog */}
      {confirmBuy && (
        <ConfirmDialog
          title={`Mua ${shopEntryDisplayName(confirmBuy)}?`}
          body={`Bạn có chắc muốn chi ${num(confirmBuy.item.coinPrice)} Xu để sở hữu ${
            confirmBuy.kind === 'rod' ? 'chiếc cần câu' : 'chiếc thuyền'
          } này không? Sau khi mua, bạn có thể trang bị ngay để chuẩn bị ra khơi.`}
          confirmLabel={`Mua với ${num(confirmBuy.item.coinPrice)} Xu`}
          onConfirm={() => buyMutation.mutate(confirmBuy)}
          onClose={() => setConfirmBuy(null)}
          loading={buyMutation.isPending}
        />
      )}
    </Panel>
  );
}
