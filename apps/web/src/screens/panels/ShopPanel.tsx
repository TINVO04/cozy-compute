import {
  changeWear,
  dressed,
  GEN_Z_FURNITURE_IDS,
  isShownOnPerson,
  isStrangeThing,
  personOf,
  type Appearance,
  type ClothingSlot,
} from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Armchair, Check, Heart, PackageOpen, Shirt, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { itemIcon } from '../../art/items';
import { setLocalAppearance } from '../../game/scenes';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { LiveAvatar } from '../../ui/LiveAvatar';
import { CoinIcon, ConfirmDialog, ErrorState, LoadingState, toastError } from '../../ui/primitives';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';

type Shelf = 'wear' | 'hat' | 'face' | 'back';
type Kind = 'clothing' | 'furniture' | 'mystic';
const FILTERS: Record<Kind, readonly (readonly [string, string])[]> = {
  clothing: [
    ['all', 'Tất cả'],
    ['wear', 'Trang phục'],
    ['hat', 'Mũ nón'],
    ['face', 'Kính & mặt'],
  ],
  mystic: [
    ['all', 'Tất cả'],
    ['back', 'Cánh & hào quang'],
    ['other', 'Đồ lạ'],
  ],
  furniture: [
    ['all', 'Tất cả'],
    ['genz', 'Góc Gen Z'],
    ['common', 'Phổ thông'],
    ['rare', 'Hiếm có'],
    ['epic', 'Sử thi+'],
  ],
};
const SHELVES: readonly Shelf[] = ['wear', 'hat', 'face', 'back'];
const NAMES: Record<Kind, string> = {
  clothing: 'Tiệm Thời Trang Threadbare',
  furniture: 'Nội Thất Sofa So Good',
  mystic: 'Tiệm Huyền Huyễn',
};
const ICONS = { clothing: Shirt, furniture: Armchair, mystic: Sparkles };
/** What putting a thing on, having it on, and taking it off are called. */
const WORDS: Record<Shelf, readonly [on: string, worn: string, off: string]> = {
  wear: ['Mặc', 'Đang mặc', 'Cởi'],
  hat: ['Đội', 'Đang đội', 'Bỏ ra'],
  face: ['Đeo', 'Đang đeo', 'Tháo'],
  back: ['Đeo', 'Đang đeo', 'Tháo'],
};
/** The shelf a thing to wear lies on, or null when it is sold elsewhere or not at all. */
const shelfOf = (i: ShopItem): Shelf | null => {
  if (i.type !== 'clothing' || !isShownOnPerson(i.slot)) return null;
  return i.sprite.startsWith('wear:') ? 'wear' : (i.slot as Shelf | null);
};
const garment = (i: ShopItem) => i.sprite.slice('wear:'.length);

export function ShopPanel({ kind, me }: { kind: Kind; me: Me }) {
  const setPanel = useUi((s) => s.setPanel);
  const qc = useQueryClient();
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop') });
  const [filter, setFilter] = useState<string>('all');
  const [onlyWished, setOnlyWished] = useState(false);
  const [confirm, setConfirm] = useState<ShopItem | null>(null);
  const [trying, setTrying] = useState<ShopItem | null>(null);
  const refresh = useRefreshEconomy();
  const coin = me.balances.coin;
  const person = personOf(me.appearance.person, me.id);

  const items = useMemo(() => {
    const list = (shop.data ?? []).filter((i) => !onlyWished || i.wished);
    if (kind !== 'furniture')
      return list
        .filter((i) => {
          const shelf = shelfOf(i);
          if (!shelf || isStrangeThing(i) !== (kind === 'mystic')) return false;
          return filter === 'all' || (filter === 'other' ? shelf !== 'back' : shelf === filter);
        })
        .sort((a, b) => SHELVES.indexOf(shelfOf(a)!) - SHELVES.indexOf(shelfOf(b)!) || a.price - b.price);
    return list.filter(
      (i) =>
        i.type === 'furniture' &&
        (filter === 'all' ||
          (filter === 'genz'
            ? GEN_Z_FURNITURE_IDS.has(i.id)
            : filter === 'epic'
              ? i.rarity === 'epic' || i.rarity === 'legendary'
              : i.rarity === filter)),
    );
  }, [shop.data, kind, filter, onlyWished]);

  const isOn = (i: ShopItem) => (shelfOf(i) === 'wear' ? person.wear.includes(garment(i)) : i.equipped);
  /** The player as they would look with this on. */
  const wearing = (i: ShopItem | null): Appearance => {
    const now = { ...me.appearance, person, heldFish: null, isFishing: false };
    const shelf = i && shelfOf(i);
    if (!i || !shelf) return now;
    if (shelf !== 'wear') return { ...now, [shelf]: i.sprite };
    const wear = person.wear.includes(garment(i)) ? person.wear : changeWear(person.wear, garment(i));
    return { ...now, person: { ...person, wear: dressed(person.build, wear) } };
  };

  const buy = useMutation({
    mutationFn: (item: ShopItem) =>
      api<{ coin: number }>('/shop/buy', {
        body: { itemId: item.id, quantity: 1 },
        idempotencyKey: newIdempotencyKey(),
      }),
    onSuccess: (_r, item) => {
      const shelf = shelfOf(item);
      play('coin');
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mua ${item.name}`,
        body: shelf
          ? `Bấm "${WORDS[shelf][0]}" để dùng ngay, hoặc đổi sau trong Balo (phím B).`
          : 'Vật phẩm đã sẵn sàng đặt trong căn hộ.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          kind === 'mystic'
            ? `"${item.name}" chọn ngươi rồi đấy. Mang theo cẩn thận nhé.`
            : shelf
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

  /** Puts a thing on, or takes it off again. Clothes belong to the character, all else is equipped. */
  const change = useMutation({
    mutationFn: async (item: ShopItem): Promise<Appearance> => {
      if (shelfOf(item) === 'wear') {
        const wear = dressed(person.build, changeWear(person.wear, garment(item)));
        const saved = await api<Me>('/me/profile', {
          method: 'PUT',
          body: {
            appearance: { ...me.appearance, person: { ...person, wear } },
            statusText: me.statusText,
          },
        });
        return saved.appearance;
      }
      const body: { slot: ClothingSlot; itemId: string | null } = {
        slot: item.slot!,
        itemId: item.equipped ? null : item.id,
      };
      return (await api<{ appearance: Appearance }>('/inventory/equip', { body })).appearance;
    },
    onSuccess: (appearance) => {
      play('pop');
      setTrying(null);
      setLocalAppearance(appearance);
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance } : old));
      refresh();
    },
    onError: (err) => toastError(err, 'Không thể thay đổi trang bị'),
  });

  const shelfTried = trying && shelfOf(trying);
  const list = shop.isPending ? (
    <LoadingState rows={4} />
  ) : shop.isError ? (
    <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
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
        const shelf = shelfOf(item);
        const owned = item.owned > 0;
        const on = shelf !== null && owned && isOn(item);
        const affordable = coin >= item.price;
        const picture = <img src={itemIcon(item.sprite, item.type, item.size, 4)} alt="" loading="lazy" />;
        return (
          <article key={item.id} className={`sdv-tile ${on ? 'is-equipped' : owned ? 'is-owned' : ''}`}>
            {shelf ? (
              <button
                type="button"
                className={`sdv-slot sdv-try is-lg r-${item.rarity}`}
                aria-pressed={trying?.id === item.id}
                aria-label={`Thử ${item.name}`}
                onClick={() => setTrying(trying?.id === item.id ? null : item)}
              >
                {picture}
                <span aria-hidden="true">Thử</span>
              </button>
            ) : (
              <div className={`sdv-slot is-lg r-${item.rarity}`}>{picture}</div>
            )}
            <div className="sdv-tile-body">
              <div className="sdv-tile-head">
                <div className="sdv-tags">
                  <span className="sdv-tag is-neutral">{item.rarityLabel}</span>
                  {owned ? (
                    <span className="sdv-tag is-equipped">
                      <Check size={10} /> {!shelf ? `Đã có ×${item.owned}` : on ? WORDS[shelf][1] : 'Đã có'}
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
                {shelf && owned ? (
                  <SdvShopBtn
                    size="xs"
                    variant="equip"
                    disabled={change.isPending}
                    onClick={() => change.mutate(item)}
                  >
                    {WORDS[shelf][on ? 2 : 0]}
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
        {kind !== 'furniture' ? (
          <div className="sdv-fitting">
            <aside className="sdv-mirror">
              <LiveAvatar
                appearance={wearing(trying)}
                dir={shelfTried === 'back' ? 3 : 0}
                width={150}
                height={190}
                label={trying ? `Bạn khi dùng thử ${trying.name}` : 'Bạn bây giờ'}
              />
              <p role="status">{trying ? `Đang thử: ${trying.name}` : 'Bấm vào hình để thử'}</p>
            </aside>
            {list}
          </div>
        ) : (
          list
        )}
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
