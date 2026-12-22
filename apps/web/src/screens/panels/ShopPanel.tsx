import {
  GEN_Z_FURNITURE_IDS,
  LPC_CLOTH_COLORS,
  LPC_SHOP_ITEMS,
  RARITY_LABELS,
  clothingVariant,
  lpcEntriesForSlot,
  type LpcLook,
  type LpcShopItem,
  type Rarity,
} from '@cozy/game-data';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Armchair, Check, Heart, PackageOpen, Shirt } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadLpcCatalog, lpcItemThumb, type CatalogItem } from '../../art/lpc-avatar';
import { fitsAnyBody } from '../../art/lpc-wardrobe';
import { itemIcon } from '../../art/items';
import { useInViewOnce } from '../../lib/use-in-view-once';
import { prestigeClassForRarity, rarityBorder, spritePrestigeClass } from '../../art/prestige';
import { setLocalAppearance } from '../../game/scenes';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { qk, useQueryClient, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import {
  Button,
  CoinIcon,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  toastError,
} from '../../ui/primitives';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';

const FILTERS = {
  clothing: [
    ['all', 'Tất cả'],
    ['hat', 'Mũ nón'],
    ['top', 'Trang phục'],
    ['hair', 'Tóc'],
    ['face', 'Mặt & Phụ kiện'],
    ['back', 'Cánh & Lưng'],
    ['body', 'Thân'],
    ['belt', 'Thắt lưng'],
    ['weapon', 'Vũ khí'],
    ['tool', 'Công cụ'],
  ],
  furniture: [
    ['all', 'Tất cả'],
    ['genz', 'Góc Gen Z'],
    ['common', 'Phổ thông'],
    ['rare', 'Hiếm có'],
    ['epic', 'Sử thi+'],
  ],
} as const;

/** Human labels for the standard tabs; also used by the extended (LPC) cards. */
const TAB_LABELS: Record<string, string> = {
  hat: 'Mũ nón',
  top: 'Trang phục',
  hair: 'Tóc',
  face: 'Mặt & Phụ kiện',
  back: 'Cánh & Lưng',
  body: 'Thân',
  belt: 'Thắt lưng',
  weapon: 'Vũ khí',
  tool: 'Công cụ lao động',
};

/** How many extended (LPC) cosmetics are mounted at once — each one renders a canvas thumbnail. */
const LPC_PAGE_SIZE = 24;

/** Shop clothing slot → { sprite kind → LPC catalog id } for real-sprite card art. */
const SHOP_LPC_BY_SLOT: Record<string, Record<string, string>> = {
  hat: lpcEntriesForSlot('hat'),
  top: lpcEntriesForSlot('top'),
  face: lpcEntriesForSlot('face'),
  back: lpcEntriesForSlot('back'),
};

/**
 * Isolated LPC thumbnail for the extended cosmetics folded into the standard tabs. Renders an
 * empty placeholder while the catalogue or the canvas is still loading.
 */
function LpcArt({
  catalogItem,
  slot,
  look,
  skin,
  hairColor,
  clothTint,
  variant,
}: {
  catalogItem: CatalogItem | undefined;
  /** Wardrobe/pack slot of the item (`LpcShopItem.slot` / `ShopItem.slot`). */
  slot: string;
  look: LpcLook;
  skin: number;
  hairColor: number;
  clothTint: string;
  variant?: string;
}) {
  const [src, setSrc] = useState('');
  const { ref, inView } = useInViewOnce<HTMLElement>();
  useEffect(() => {
    if (!catalogItem || !inView) {
      setSrc('');
      return;
    }
    let alive = true;
    lpcItemThumb(catalogItem, slot, look, skin, hairColor, clothTint, { variant })
      .then((url) => alive && setSrc(url))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [inView, catalogItem, slot, look, skin, hairColor, clothTint, variant]);
  return src ? (
    <img ref={ref} className="lpc-thumb" src={src} alt="" decoding="async" />
  ) : (
    <span ref={ref} className="lpc-thumb lpc-thumb-empty" aria-hidden="true" />
  );
}

/**
 * Card art for a standard shop item. Apparel with a real LPC twin renders that pack sprite
 * (isolated, no mannequin); everything else keeps its dedicated icon.
 */
function ShopCardArt({
  item,
  catalog,
  look,
  skin,
  hairColor,
  clothTint,
}: {
  item: ShopItem;
  catalog: Map<string, CatalogItem>;
  look: LpcLook;
  skin: number;
  hairColor: number;
  clothTint: string;
}) {
  const kind = item.sprite.split(':')[0] ?? '';
  const catalogId = item.type === 'clothing' && item.slot ? SHOP_LPC_BY_SLOT[item.slot]?.[kind] : undefined;
  if (catalogId) {
    // Tint the featured pack sprite with THIS item's own dye, never the player's current shirt
    // colour. `lpcItemThumb` resolves an un-forced LPC variant by nearest-dye match, so reusing the
    // shirt tint made the shop card pick a different pack sheet than the avatar/portrait — e.g. a
    // mint cap, plum beanie or cosmic-purple witch hat rendered as whatever colour the wearer's
    // top happened to be. The wardrobe card already passes `item.sprite`'s hex; this mirrors it.
    const itemTint = item.sprite.split(':')[1] ?? clothTint;
    return (
      <LpcArt
        catalogItem={catalog.get(catalogId)}
        slot={item.slot ?? 'top'}
        look={look}
        skin={skin}
        hairColor={hairColor}
        clothTint={itemTint}
        variant={clothingVariant(kind)}
      />
    );
  }
  return <img src={itemIcon(item.sprite, item.type, item.size, 4)} alt="" />;
}

export function ShopPanel({
  kind,
  onClose,
  embedded = false,
}: {
  kind: 'clothing' | 'furniture';
  onClose: () => void;
  embedded?: boolean;
}) {
  const setPanel = useUi((s) => s.setPanel);
  const qc = useQueryClient();
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop') });
  const meQuery = useQuery<Me>({ queryKey: qk.me, queryFn: () => api<Me>('/me'), enabled: false });
  const me = meQuery.data;
  const [filter, setFilter] = useState<string>('all');
  const [onlyWished, setOnlyWished] = useState(false);
  const [confirm, setConfirm] = useState<ShopItem | null>(null);
  const [catalog, setCatalog] = useState<Map<string, CatalogItem>>(new Map());
  const [lpcLimit, setLpcLimit] = useState(LPC_PAGE_SIZE);
  const refresh = useRefreshEconomy();
  const coin = me?.balances.coin ?? 0;

  // Layered extended cosmetics live in the shipped LPC catalogue, not in item_definitions.
  useEffect(() => {
    if (kind !== 'clothing') return;
    let alive = true;
    loadLpcCatalog()
      .then((map) => alive && setCatalog(map))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [kind]);

  useEffect(() => {
    setLpcLimit(LPC_PAGE_SIZE);
  }, [filter, kind]);

  const items = useMemo(() => {
    let list = (shop.data ?? []).filter((i) => i.type === kind);
    if (filter !== 'all')
      list = list.filter((i) =>
        kind === 'clothing'
          ? i.slot === filter
          : filter === 'genz'
            ? GEN_Z_FURNITURE_IDS.has(i.id)
            : filter === 'epic'
              ? i.rarity === 'epic' || i.rarity === 'legendary'
              : i.rarity === filter,
      );
    if (onlyWished) list = list.filter((i) => i.wished);
    return list;
  }, [shop.data, kind, filter, onlyWished]);

  /** Extended LPC cosmetics for the active standard tab (no wishlist; ownership is on the profile). */
  const lpcItems = useMemo(() => {
    if (kind !== 'clothing' || !me || onlyWished) return [];
    return LPC_SHOP_ITEMS.filter((i) => {
      const art = catalog.get(i.id);
      return (filter === 'all' || i.tab === filter) && (!art || fitsAnyBody(art));
    });
  }, [kind, me, onlyWished, filter, catalog]);

  const look = me?.appearance.lpc ?? null;
  const ownedLpc = useMemo(() => new Set(me?.appearance.lpcOwned ?? []), [me?.appearance.lpcOwned]);
  const clothTint = look ? (LPC_CLOTH_COLORS[look.topColor] ?? LPC_CLOTH_COLORS[0]!) : LPC_CLOTH_COLORS[0]!;

  const buy = useMutation({
    mutationFn: (item: ShopItem) =>
      api<{ coin: number }>('/shop/buy', {
        body: { itemId: item.id, quantity: 1 },
        idempotencyKey: newIdempotencyKey(),
      }),
    onSuccess: (_r, item) => {
      play('coin');
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mua ${item.name}`,
        body:
          item.type === 'clothing'
            ? 'Đã chuyển vào Balo & Tủ đồ (phím B). Hãy mở Balo để mặc vào nhé!'
            : 'Vật phẩm đã sẵn sàng đặt trong căn hộ.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          item.type === 'clothing'
            ? `Quá xuất sắc! Chiếc "${item.name}" lên dáng cưng chắc chắn nổi bật nhất Quảng Trường Biên Hòa luôn!`
            : `Lựa chọn tinh tế lắm! Đặt "${item.name}" vào góc phòng là chuẩn vibe cozy hết nấc!`,
          'excited',
        );
      setConfirm(null);
      refresh();
    },
    onError: (err) => {
      toastError(err, 'Giao dịch thất bại');
      useUi
        .getState()
        .reactNpcDialogue(
          'Ủa khoan, có vẻ ví Xu hoặc giỏ hàng đang có trục trặc nhẹ. Kiểm tra lại giúp mình nhé!',
          'thinking',
        );
      setConfirm(null);
    },
  });

  // Extended cosmetics are bought through the server-authoritative LPC purchase flow.
  const buyLpc = useMutation({
    mutationFn: (item: LpcShopItem) =>
      api<Me>('/lpc/purchase', { body: { itemId: item.id }, idempotencyKey: newIdempotencyKey() }),
    onSuccess: (data, item) => {
      play('coin');
      if (data?.appearance) setLocalAppearance(data.appearance);
      qc.setQueryData(qk.me, data);
      refresh();
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mở khoá ${item.name}`,
        body: 'Mở Balo & Tủ đồ (phím B) để mặc ngay.',
      });
    },
    onError: (err) => toastError(err, 'Không thể mua'),
  });

  const wish = useMutation({
    mutationFn: (item: ShopItem) =>
      api('/shop/wishlist', { body: { itemId: item.id, wished: !item.wished } }),
    onSuccess: () => refresh(),
    onError: (err) => toastError(err),
  });

  const shownLpc = lpcItems.slice(0, lpcLimit);

  const confirmModal = confirm ? (
    <ConfirmDialog
      title={`Mua ${confirm.name}?`}
      body={
        <>
          Giao dịch này sẽ tiêu tốn <strong>{num(confirm.price)} Xu</strong>. Bạn sẽ còn lại{' '}
          {num(coin - confirm.price)} Xu. Vật phẩm đã mua không thể hoàn lại.
        </>
      }
      confirmLabel={`Mua với giá ${num(confirm.price)}`}
      loading={buy.isPending}
      onConfirm={() => buy.mutate(confirm)}
      onClose={() => setConfirm(null)}
    />
  ) : null;

  if (embedded) {
    return (
      <>
        <SdvShopFrame
          icon={kind === 'clothing' ? <Shirt size={16} /> : <Armchair size={16} />}
          title={kind === 'clothing' ? 'Tiệm Thời Trang Threadbare' : 'Nội Thất Sofa So Good'}
          headTabs={
            <div className="sdv-head-tabs" role="tablist" aria-label="Cửa hàng">
              <button
                type="button"
                role="tab"
                className="sdv-head-tab"
                aria-selected={kind === 'clothing'}
                onClick={() => setPanel('shop-fashion')}
              >
                <Shirt size={13} /> Thời trang
              </button>
              <button
                type="button"
                role="tab"
                className="sdv-head-tab"
                aria-selected={kind === 'furniture'}
                onClick={() => setPanel('shop-furniture')}
              >
                <Armchair size={13} /> Nội thất
              </button>
            </div>
          }
          wallets={
            <span className="sdv-wallet-pill tabular">
              <CoinIcon size={13} /> {num(coin)} Xu
            </span>
          }
          subBar={
            <>
              <div className="sdv-chips" role="tablist" aria-label="Bộ lọc">
                {FILTERS[kind].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    className="sdv-chip"
                    aria-selected={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="sdv-chip"
                aria-pressed={onlyWished}
                onClick={() => setOnlyWished((v) => !v)}
              >
                <Heart size={12} fill={onlyWished ? 'currentColor' : 'none'} /> Yêu thích
              </button>
            </>
          }
        >
          {shop.isPending ? (
            <LoadingState rows={4} />
          ) : shop.isError ? (
            <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
          ) : items.length === 0 && lpcItems.length === 0 ? (
            <div className="sdv-empty">
              <PackageOpen size={22} />
              <strong>{onlyWished ? 'Danh sách thích đang trống' : 'Chưa có vật phẩm nào'}</strong>
              <span style={{ fontSize: 12 }}>
                {onlyWished
                  ? 'Nhấn vào hình trái tim trên món đồ để lưu lại sau.'
                  : 'Hãy thử chọn bộ lọc khác.'}
              </span>
            </div>
          ) : (
            <div className="sdv-grid-2">
              {items.map((item) => {
                const owned = item.owned > 0;
                const clothingOwned = item.type === 'clothing' && owned;
                const affordable = coin >= item.price;
                return (
                  <article
                    key={item.id}
                    className={`sdv-tile ${item.equipped ? 'is-equipped' : owned ? 'is-owned' : ''}`}
                  >
                    <div className={`sdv-slot is-lg r-${item.rarity}`}>
                      <ShopCardArt
                        item={item}
                        catalog={catalog}
                        look={look ?? ({} as LpcLook)}
                        skin={me?.appearance.skin ?? 0}
                        hairColor={me?.appearance.hairColor ?? 0}
                        clothTint={clothTint}
                      />
                    </div>
                    <div className="sdv-tile-body">
                      <div className="sdv-tile-head">
                        <div className="sdv-tags">
                          <span className="sdv-tag is-neutral">{item.rarityLabel}</span>
                          {owned ? (
                            <span className="sdv-tag is-equipped">
                              <Check size={10} />{' '}
                              {item.type === 'furniture'
                                ? `Đã có ×${item.owned}`
                                : item.equipped
                                  ? item.slot === 'back'
                                    ? 'Đang đeo'
                                    : 'Đang mặc'
                                  : 'Đã có'}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="sdv-wish-btn"
                          aria-pressed={item.wished}
                          aria-label={item.wished ? 'Bỏ khỏi danh sách thích' : 'Thêm vào danh sách thích'}
                          onClick={() => wish.mutate(item)}
                        >
                          <Heart size={13} fill={item.wished ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      <strong className="sdv-row-title">{item.name}</strong>
                      <p className="sdv-row-desc">{item.description}</p>
                      <div className="sdv-tile-foot">
                        <span className="sdv-price tabular">
                          <CoinIcon size={12} /> {num(item.price)} Xu
                        </span>
                        {clothingOwned ? (
                          <SdvShopBtn size="xs" variant="equip" onClick={() => setPanel('wardrobe')}>
                            {item.slot === 'back' ? 'Đeo ngay' : 'Mặc ngay'}
                          </SdvShopBtn>
                        ) : (
                          <SdvShopBtn
                            size="xs"
                            variant={affordable ? 'buy' : 'ghost'}
                            disabled={!affordable}
                            title={affordable ? undefined : 'Không đủ Xu'}
                            onClick={() => setConfirm(item)}
                          >
                            {affordable ? 'Mua' : 'Thiếu Xu'}
                          </SdvShopBtn>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
              {shownLpc.map((item) => {
                const owned = ownedLpc.has(item.id);
                const worn = Boolean(look) && look?.[item.slot as keyof LpcLook] === item.id;
                const affordable = coin >= item.price;
                return (
                  <article
                    key={`lpc:${item.id}`}
                    className={`sdv-tile ${worn ? 'is-equipped' : owned ? 'is-owned' : ''}`}
                  >
                    <div className={`sdv-slot is-lg r-${item.rarity}`}>
                      <LpcArt
                        catalogItem={catalog.get(item.id)}
                        slot={item.slot}
                        look={look ?? ({} as LpcLook)}
                        skin={me?.appearance.skin ?? 0}
                        hairColor={me?.appearance.hairColor ?? 0}
                        clothTint={clothTint}
                      />
                    </div>
                    <div className="sdv-tile-body">
                      <div className="sdv-tile-head">
                        <div className="sdv-tags">
                          <span className="sdv-tag is-neutral">
                            {RARITY_LABELS[item.rarity as Rarity] ?? item.rarity}
                          </span>
                          {owned ? (
                            <span className="sdv-tag is-equipped">
                              <Check size={10} /> {worn ? 'Đang mặc' : 'Đã có'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <strong className="sdv-row-title">{item.name}</strong>
                      <p className="sdv-row-desc">Mở rộng · {TAB_LABELS[item.tab] ?? item.tab}</p>
                      <div className="sdv-tile-foot">
                        <span className="sdv-price tabular">
                          <CoinIcon size={12} /> {num(item.price)} Xu
                        </span>
                        {owned ? (
                          <SdvShopBtn size="xs" variant="equip" onClick={() => setPanel('wardrobe')}>
                            {worn ? 'Đang mặc' : 'Mặc ngay'}
                          </SdvShopBtn>
                        ) : (
                          <SdvShopBtn
                            size="xs"
                            variant={affordable ? 'buy' : 'ghost'}
                            disabled={!affordable || buyLpc.isPending}
                            title={affordable ? undefined : 'Không đủ Xu'}
                            onClick={() => buyLpc.mutate(item)}
                          >
                            {affordable ? 'Mua' : 'Thiếu Xu'}
                          </SdvShopBtn>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
              {lpcItems.length > shownLpc.length ? (
                <SdvShopBtn size="xs" variant="ghost" onClick={() => setLpcLimit(lpcLimit + LPC_PAGE_SIZE)}>
                  Xem thêm ({lpcItems.length - shownLpc.length} món)
                </SdvShopBtn>
              ) : null}
            </div>
          )}
        </SdvShopFrame>
        {confirmModal}
      </>
    );
  }

  return (
    <Panel
      embedded={embedded}
      icon={kind === 'clothing' ? <Shirt size={18} /> : <Armchair size={18} />}
      eyebrow={kind === 'clothing' ? 'Tiệm Thời Trang Threadbare' : 'Nội Thất Sofa So Good'}
      title={kind === 'clothing' ? 'Cửa Hàng Thời Trang' : 'Cửa Hàng Nội Thất'}
      onClose={onClose}
      actions={
        <div className="tabs" role="tablist" aria-label="Cửa hàng">
          <button
            role="tab"
            className="tab"
            aria-selected={kind === 'clothing'}
            onClick={() => setPanel('shop-fashion')}
          >
            Thời trang
          </button>
          <button
            role="tab"
            className="tab"
            aria-selected={kind === 'furniture'}
            onClick={() => setPanel('shop-furniture')}
          >
            Nội thất
          </button>
        </div>
      }
    >
      {kind === 'furniture' ? (
        <p className="shop-collection-note">
          Góc chill có cá tính: nội thất pastel, capy không vội và vài món hơi hề. Mua xong, về căn hộ và chọn
          Trang trí để đặt.
        </p>
      ) : null}
      <div className="row between wrap" style={{ marginBottom: 16 }}>
        <div className="tabs" role="tablist" aria-label="Bộ lọc">
          {FILTERS[kind].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              className="tab"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row">
          <label className="checkbox">
            <input type="checkbox" checked={onlyWished} onChange={(e) => setOnlyWished(e.target.checked)} />{' '}
            Danh sách thích
          </label>
          <span className="pill tabular">
            <CoinIcon size={12} /> {num(coin)} khả dụng
          </span>
        </div>
      </div>
      {kind === 'clothing' ? (
        shop.isPending ? (
          <LoadingState rows={4} />
        ) : shop.isError ? (
          <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
        ) : !me ? (
          <LoadingState rows={3} />
        ) : items.length === 0 && lpcItems.length === 0 ? (
          <EmptyState
            icon={<PackageOpen size={22} />}
            title={onlyWished ? 'Danh sách thích đang trống' : 'Chưa có vật phẩm nào'}
            body={
              onlyWished ? 'Nhấn vào hình trái tim trên món đồ để lưu lại sau.' : 'Hãy thử chọn bộ lọc khác.'
            }
          />
        ) : (
          <>
            <div className="grid-cards">
              {items.map((item) => {
                const owned = item.owned > 0;
                const clothingOwned = item.type === 'clothing' && owned;
                const affordable = coin >= item.price;
                // Rarity drives the card FX: legendary/sovereign shimmer, epic violet pulse.
                const prestige = spritePrestigeClass(item.sprite, 'card');
                return (
                  <article
                    key={item.id}
                    className="card item-card"
                    style={item.equipped ? { border: `1.5px solid ${rarityBorder(item.rarity)}` } : undefined}
                  >
                    {owned ? (
                      <span className="pill pill-success owned-tag">
                        <Check size={12} />{' '}
                        {item.type === 'furniture'
                          ? `Đã có ×${item.owned}`
                          : item.equipped
                            ? item.slot === 'back'
                              ? 'Đang đeo'
                              : 'Đang mặc'
                            : 'Đã sở hữu'}
                      </span>
                    ) : null}
                    <button
                      className="wish"
                      aria-pressed={item.wished}
                      aria-label={item.wished ? 'Bỏ khỏi danh sách thích' : 'Thêm vào danh sách thích'}
                      onClick={() => wish.mutate(item)}
                    >
                      <Heart size={16} fill={item.wished ? 'currentColor' : 'none'} />
                    </button>
                    <div className={`item-art r-${item.rarity} ${prestige}`.trim()}>
                      <ShopCardArt
                        item={item}
                        catalog={catalog}
                        look={look ?? ({} as LpcLook)}
                        skin={me.appearance.skin}
                        hairColor={me.appearance.hairColor}
                        clothTint={clothTint}
                      />
                    </div>
                    <div className="item-info">
                      <span className={`item-rarity rarity-${item.rarity}`}>{item.rarityLabel}</span>
                      <span className="item-name">{item.name}</span>
                      <span className="item-desc">{item.description}</span>
                    </div>
                    <div className="item-foot">
                      <span className="price">
                        <CoinIcon /> {num(item.price)}
                      </span>
                      {clothingOwned ? (
                        <Button size="sm" onClick={() => setPanel('wardrobe')}>
                          {item.slot === 'back' ? 'Đeo' : 'Mặc'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!affordable}
                          title={affordable ? undefined : 'Không đủ Xu'}
                          onClick={() => setConfirm(item)}
                        >
                          {affordable ? 'Mua' : 'Thiếu Xu'}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}

              {shownLpc.map((item) => {
                const owned = ownedLpc.has(item.id);
                const worn = look
                  ? ((look[item.slot as keyof LpcLook] as string | null) ?? null) === item.id
                  : false;
                const affordable = coin >= item.price;
                return (
                  <article
                    key={`lpc:${item.id}`}
                    className="card item-card"
                    style={worn ? { border: `1.5px solid ${rarityBorder(item.rarity)}` } : undefined}
                  >
                    {owned ? (
                      <span className="pill pill-success owned-tag">
                        <Check size={12} /> {worn ? 'Đang mặc' : 'Đã sở hữu'}
                      </span>
                    ) : null}
                    <div
                      className={`item-art r-${item.rarity} ${prestigeClassForRarity(item.rarity, 'card')}`.trim()}
                    >
                      <LpcArt
                        catalogItem={catalog.get(item.id)}
                        slot={item.slot}
                        look={look ?? ({} as LpcLook)}
                        skin={me.appearance.skin}
                        hairColor={me.appearance.hairColor}
                        clothTint={clothTint}
                      />
                    </div>
                    <div className="item-info">
                      <span className={`item-rarity rarity-${item.rarity}`}>
                        {RARITY_LABELS[item.rarity as Rarity] ?? item.rarity}
                      </span>
                      <span className="item-name">{item.name}</span>
                      <span className="item-desc">Mở rộng · {TAB_LABELS[item.tab] ?? item.tab}</span>
                    </div>
                    <div className="item-foot">
                      <span className="price">
                        <CoinIcon /> {num(item.price)}
                      </span>
                      {owned ? (
                        <Button size="sm" onClick={() => setPanel('wardrobe')}>
                          {worn ? 'Đang mặc' : 'Mặc'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!affordable}
                          title={affordable ? undefined : 'Không đủ Xu'}
                          loading={buyLpc.isPending && buyLpc.variables?.id === item.id}
                          onClick={() => buyLpc.mutate(item)}
                        >
                          {affordable ? 'Mua' : 'Thiếu Xu'}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            {lpcItems.length > shownLpc.length ? (
              <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
                <Button size="sm" variant="secondary" onClick={() => setLpcLimit(lpcLimit + LPC_PAGE_SIZE)}>
                  Xem thêm ({lpcItems.length - shownLpc.length} món mở rộng)
                </Button>
              </div>
            ) : null}
          </>
        )
      ) : null}
      {kind === 'furniture' ? (
        shop.isPending ? (
          <LoadingState rows={4} />
        ) : shop.isError ? (
          <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<PackageOpen size={22} />}
            title={onlyWished ? 'Danh sách thích đang trống' : 'Chưa có vật phẩm nào'}
            body={
              onlyWished ? 'Nhấn vào hình trái tim trên món đồ để lưu lại sau.' : 'Hãy thử chọn bộ lọc khác.'
            }
          />
        ) : (
          <div className="grid-cards">
            {items.map((item) => {
              const owned = item.owned > 0;
              const affordable = coin >= item.price;
              return (
                <article key={item.id} className="card item-card">
                  {owned ? (
                    <span className="pill pill-success owned-tag">
                      <Check size={12} /> Đã có ×{item.owned}
                    </span>
                  ) : null}
                  <button
                    className="wish"
                    aria-pressed={item.wished}
                    aria-label={item.wished ? 'Bỏ khỏi danh sách thích' : 'Thêm vào danh sách thích'}
                    onClick={() => wish.mutate(item)}
                  >
                    <Heart size={16} fill={item.wished ? 'currentColor' : 'none'} />
                  </button>
                  <div className={`item-art r-${item.rarity}`}>
                    <img src={itemIcon(item.sprite, item.type, item.size, 4)} alt="" />
                  </div>
                  <div className="item-info">
                    <span className={`item-rarity rarity-${item.rarity}`}>{item.rarityLabel}</span>
                    <span className="item-name">{item.name}</span>
                    <span className="item-desc">{item.description}</span>
                  </div>
                  <div className="item-foot">
                    <span className="price">
                      <CoinIcon /> {num(item.price)}
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!affordable}
                      title={affordable ? undefined : 'Không đủ Xu'}
                      onClick={() => setConfirm(item)}
                    >
                      {affordable ? 'Mua' : 'Thiếu Xu'}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}
      {confirmModal}
    </Panel>
  );
}
