import { GEN_Z_FURNITURE_IDS } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Armchair, Check, Heart, PackageOpen, Shirt, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { itemIcon } from '../../art/items';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { plain } from '../../lib/closet';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { CoinIcon, ConfirmDialog, ErrorState, LoadingState, toastError } from '../../ui/primitives';
import { FashionShop } from './FashionShop';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';

type Kind = 'clothing' | 'furniture' | 'mystic';
const FURNITURE = [
  ['all', 'Tất cả'],
  ['genz', 'Góc Gen Z'],
  ['common', 'Phổ thông'],
  ['rare', 'Hiếm có'],
  ['epic', 'Sử thi+'],
] as const;
const NAMES: Record<Kind, string> = {
  clothing: 'Tiệm Thời Trang Threadbare',
  furniture: 'Nội Thất Sofa So Good',
  mystic: 'Tiệm Huyền Huyễn',
};
const ICONS = { clothing: Shirt, furniture: Armchair, mystic: Sparkles };
export function ShopPanel({ kind, me }: { kind: Kind; me: Me }) {
  const setPanel = useUi((s) => s.setPanel);
  const qc = useQueryClient();
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop') });
  const [filter, setFilter] = useState<string>('all');
  const [text, setText] = useState('');
  const [onlyWished, setOnlyWished] = useState(false);
  const [confirm, setConfirm] = useState<ShopItem | null>(null);
  const refresh = useRefreshEconomy();
  const coin = me.balances.coin;

  const items = useMemo(() => {
    if (kind !== 'furniture') return [];
    const list = (shop.data ?? []).filter((i) => !onlyWished || i.wished);
    const words = plain(text).split(/\s+/).filter(Boolean);
    return list.filter(
      (i) =>
        i.type === 'furniture' &&
        words.every((w) => plain(i.name).includes(w)) &&
        (filter === 'all' ||
          (filter === 'genz'
            ? GEN_Z_FURNITURE_IDS.has(i.id)
            : filter === 'epic'
              ? i.rarity === 'epic' || i.rarity === 'legendary'
              : i.rarity === filter)),
    );
  }, [shop.data, kind, filter, onlyWished, text]);

  const buy = useMutation({
    mutationFn: (item: ShopItem) =>
      api<{ coin: number }>('/shop/buy', {
        body: { itemId: item.id, quantity: 1 },
        idempotencyKey: newIdempotencyKey(),
      }),
    onSuccess: (result, item) => {
      const clothing = item.type === 'clothing';
      qc.setQueryData(qk.me, (old: Me | undefined) =>
        old ? { ...old, balances: { ...old.balances, coin: result.coin } } : old,
      );
      if (clothing)
        qc.setQueryData(qk.shop, (old: ShopItem[] | undefined) =>
          old?.map((i) => (i.id === item.id ? { ...i, owned: 1 } : i)),
        );
      play('coin');
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mua ${item.name}`,
        body: clothing
          ? `Chọn Áp dụng để mặc bộ đang thử, hoặc đổi sau trong tủ đồ.`
          : 'Vật phẩm đã sẵn sàng đặt trong căn hộ.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          kind === 'mystic'
            ? `"${item.name}" chọn ngươi rồi đấy. Mang theo cẩn thận nhé.`
            : clothing
              ? `Quá xuất sắc! "${item.name}" lên dáng cưng chắc chắn nổi bật nhất Quảng Trường Biên Hòa luôn!`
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

  const wish = useMutation({
    mutationFn: (item: ShopItem) =>
      api('/shop/wishlist', { body: { itemId: item.id, wished: !item.wished } }),
    onSuccess: () => refresh(),
    onError: (err) => toastError(err),
  });

  const list = shop.isPending ? (
    <LoadingState rows={4} />
  ) : shop.isError ? (
    <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
  ) : kind !== 'furniture' ? (
    <FashionShop kind={kind} me={me} shop={shop.data} onBuy={setConfirm} onWish={wish.mutate} />
  ) : items.length === 0 ? (
    <div className="sdv-empty">
      <PackageOpen size={22} />
      <strong>{onlyWished ? 'Danh sách thích đang trống' : 'Chưa có vật phẩm nào'}</strong>
      <span style={{ fontSize: 12 }}>
        {onlyWished ? 'Nhấn vào hình trái tim trên món đồ để lưu lại sau.' : 'Hãy thử chọn bộ lọc khác.'}
      </span>
    </div>
  ) : (
    <div className="sdv-grid-2">
      {items.map((item) => {
        const owned = item.owned > 0;

        const affordable = coin >= item.price;
        const picture = <img src={itemIcon(item.sprite, item.type, item.size, 4)} alt="" loading="lazy" />;
        return (
          <article key={item.id} className={`sdv-tile ${owned ? 'is-owned' : ''}`}>
            <div className={`sdv-slot is-lg r-${item.rarity}`}>{picture}</div>
            <div className="sdv-tile-body">
              <div className="sdv-tile-head">
                <div className="sdv-tags">
                  <span className="sdv-tag is-neutral">{item.rarityLabel}</span>
                  {owned ? (
                    <span className="sdv-tag is-equipped">
                      <Check size={10} /> {`Đã có ×${item.owned}`}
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
                <SdvShopBtn
                  size="xs"
                  variant={affordable ? 'buy' : 'ghost'}
                  disabled={!affordable}
                  title={affordable ? undefined : 'Không đủ Xu'}
                  onClick={() => setConfirm(item)}
                >
                  {affordable ? 'Mua' : 'Thiếu Xu'}
                </SdvShopBtn>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );

  const Icon = ICONS[kind];
  return (
    <>
      <SdvShopFrame
        icon={<Icon size={16} />}
        title={NAMES[kind]}
        headTabs={
          kind === 'mystic' ? undefined : (
            <div className="sdv-head-tabs" role="tablist" aria-label="Cửa hàng">
              <button
                type="button"
                role="tab"
                className="sdv-head-tab"
                aria-selected={kind === 'clothing'}
                onClick={() => setPanel('shop-fashion')}
              >
                <Shirt size={13} /> Trang phục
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
          )
        }
        wallets={
          <span className="sdv-wallet-pill tabular">
            <CoinIcon size={13} /> {num(coin)} Xu
          </span>
        }
        subBar={
          kind !== 'furniture' ? undefined : (
            <>
              <div className="sdv-chips" role="tablist" aria-label="Bộ lọc">
                {FURNITURE.map(([id, label]) => (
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
              <input
                type="search"
                className="sdv-search"
                value={text}
                placeholder="Tìm món đồ"
                aria-label="Tìm trong cửa hàng"
                onChange={(e) => setText(e.target.value)}
              />
              <button
                type="button"
                className="sdv-chip"
                aria-pressed={onlyWished}
                onClick={() => setOnlyWished((v) => !v)}
              >
                <Heart size={12} fill={onlyWished ? 'currentColor' : 'none'} /> Yêu thích
              </button>
            </>
          )
        }
      >
        {list}
      </SdvShopFrame>
      {confirm ? (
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
      ) : null}
    </>
  );
}
