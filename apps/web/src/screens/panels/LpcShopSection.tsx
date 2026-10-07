import { LPC_SHOP_ITEMS, LPC_CLOTH_COLORS, type LpcLook } from '@cozy/game-data';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadLpcCatalog, lpcItemThumb, type CatalogItem } from '../../art/lpc-avatar';
import { api, newIdempotencyKey, num, type Me } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, toastError } from '../../ui/primitives';

const SLOT_LABELS: Record<string, string> = {
  head: 'Khuôn mặt',
  hair: 'Tóc',
  top: 'Áo',
  pants: 'Quần / váy',
  shoes: 'Giày',
  hat: 'Mũ',
  face: 'Phụ kiện mặt',
};

function Thumb({ item, look, me }: { item: CatalogItem; look: LpcLook; me: Me }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    const cloth = LPC_CLOTH_COLORS[look.topColor] ?? LPC_CLOTH_COLORS[0];
    lpcItemThumb(
      item,
      item.group === 'headwear' ? 'hat' : (item.id.split('/')[0] ?? 'top'),
      look,
      me.appearance.skin,
      me.appearance.hairColor,
      cloth,
    )
      .then((url) => alive && setSrc(url))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [item, look, me.appearance.skin, me.appearance.hairColor]);
  return src ? (
    <img className="lpc-thumb" src={src} alt="" />
  ) : (
    <span className="lpc-thumb lpc-thumb-empty" />
  );
}

/** Visual, server-authoritative shop for the layered LPC cosmetics that are not free by default. */
export function LpcShopSection({ me }: { me: Me }) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const [slot, setSlot] = useState('all');
  const [catalogById, setCatalogById] = useState<Map<string, CatalogItem>>(new Map());
  const [limit, setLimit] = useState(40);
  const look = me.appearance.lpc ?? null;
  const owned = me.appearance.lpcOwned ?? [];
  const coin = me.balances.coin;

  useEffect(() => {
    let alive = true;
    loadLpcCatalog()
      .then((map) => alive && setCatalogById(map))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const items = useMemo(() => LPC_SHOP_ITEMS.filter((i) => slot === 'all' || i.slot === slot), [slot]);
  const shown = items.slice(0, limit);

  const buy = useMutation({
    mutationFn: (itemId: string) =>
      api<Me>('/lpc/purchase', { body: { itemId }, idempotencyKey: newIdempotencyKey() }),
    onSuccess: (data) => {
      play('coin');
      qc.setQueryData(qk.me, data);
      refresh();
      useUi.getState().toast({ kind: 'success', title: 'Đã mở khoá', body: 'Mở Balo để mặc ngay.' });
    },
    onError: (err) => toastError(err, 'Không thể mua'),
  });

  const equip = useMutation({
    mutationFn: (v: { itemId: string; slot: string }) =>
      api<Me>('/me/profile', {
        method: 'PUT',
        body: {
          appearance: { ...me.appearance, lpc: { ...(look as LpcLook), [v.slot]: v.itemId } },
          statusText: me.statusText,
        },
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      useUi.getState().toast({ kind: 'success', title: 'Đã mặc', body: 'Nhân vật trong thị trấn đã đổi.' });
    },
    onError: (err) => toastError(err, 'Không thể mặc'),
  });

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="tabs" role="tablist" aria-label="Nhóm LPC">
        {['all', 'hair', 'top', 'pants', 'shoes', 'hat', 'face', 'head'].map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            className="tab"
            aria-selected={slot === s}
            onClick={() => {
              setSlot(s);
              setLimit(40);
            }}
          >
            {s === 'all' ? `Tất cả (${LPC_SHOP_ITEMS.length})` : SLOT_LABELS[s]}
          </button>
        ))}
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        {items.length} món mở rộng · mua bằng Xu rồi mặc trực tiếp. Món cơ bản có sẵn miễn phí trong tủ đồ.
      </p>
      <div className="lpc-grid" style={{ maxHeight: 420 }}>
        {shown.map((item) => {
          const isOwned = owned.includes(item.id);
          const isWorn = look ? (look[item.slot as keyof LpcLook] as string | null) === item.id : false;
          const cat = catalogById.get(item.id);
          return (
            <article key={item.id} className={`lpc-shop-card r-${item.rarity}`}>
              <div className="lpc-shop-art">
                {cat ? <Thumb item={cat} look={look ?? ({} as LpcLook)} me={me} /> : null}
              </div>
              <span className="lpc-name" title={item.name}>
                {item.name}
              </span>
              <span className="muted" style={{ fontSize: 10 }}>
                {SLOT_LABELS[item.slot] ?? item.slot}
              </span>
              {isOwned ? (
                <Button
                  size="sm"
                  block
                  variant={isWorn ? 'secondary' : 'primary'}
                  loading={equip.isPending && equip.variables?.itemId === item.id}
                  onClick={() => equip.mutate({ itemId: item.id, slot: item.slot })}
                >
                  {isWorn ? (
                    <>
                      <Check size={13} /> Đang mặc
                    </>
                  ) : (
                    'Mặc vào'
                  )}
                </Button>
              ) : (
                <Button
                  size="sm"
                  block
                  variant="primary"
                  disabled={coin < item.price}
                  loading={buy.isPending && buy.variables === item.id}
                  onClick={() => buy.mutate(item.id)}
                >
                  <CoinIcon /> {num(item.price)}
                </Button>
              )}
            </article>
          );
        })}
      </div>
      {items.length > shown.length ? (
        <Button size="sm" variant="secondary" onClick={() => setLimit(limit + 40)}>
          Xem thêm ({items.length - shown.length})
        </Button>
      ) : null}
    </div>
  );
}
