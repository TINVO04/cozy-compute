import { personKey, personOf, type Appearance, type ClothingSlot } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { itemIcon } from '../../art/items';
import { setLocalAppearance } from '../../game/scenes';
import { api, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { useUi, type Panel as PanelName } from '../../lib/store';
import { LiveAvatar } from '../../ui/LiveAvatar';
import { PersonEditor } from '../../ui/PersonEditor';
import { PersonStage } from '../../ui/PersonStage';
import { Button, ErrorState, LoadingState, toastError } from '../../ui/primitives';

const CARRIED: [ClothingSlot, string, PanelName][] = [
  ['sword', 'Kiếm', 'shop-swords'],
  ['rod', 'Cần câu', 'shop-rods'],
  ['back', 'Cánh & hào quang', 'shop-fashion'],
];

/** Wardrobe: the character is saved on demand, carried things change the moment they are picked. */
export function WardrobeTab({ me }: { me: Me }) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const saved = personOf(me.appearance.person, me.id);
  const [look, setLook] = useState(saved);
  const [near, setNear] = useState(false);
  const [dir, setDir] = useState(0);
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop'), staleTime: 30_000 });
  const dirty = !me.appearance.person || personKey(look) !== personKey(saved);

  const save = useMutation({
    mutationFn: () =>
      api<Me>('/me/profile', {
        method: 'PUT',
        body: { appearance: { ...me.appearance, person: look }, statusText: me.statusText },
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      setLocalAppearance(data.appearance);
      useUi.getState().toast({
        kind: 'success',
        title: 'Đã lưu nhân vật',
        body: 'Mọi người trong phố thấy diện mạo mới của bạn ngay bây giờ.',
      });
    },
    onError: (err) => toastError(err, 'Không thể lưu nhân vật'),
  });
  const carry = useMutation({
    mutationFn: (v: { slot: ClothingSlot; itemId: string | null }) =>
      api<{ appearance: Appearance }>('/inventory/equip', { body: v }),
    onSuccess: (data) => {
      setLocalAppearance(data.appearance);
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: data.appearance } : old));
      refresh();
    },
    onError: (err) => toastError(err, 'Không thể thay đổi trang bị'),
  });

  return (
    <div className="person-room">
      <div className="stack" style={{ gap: 12 }}>
        <PersonStage look={look} near={near} width={320} height={420} />
        <div className="row" style={{ gap: 12, justifyContent: 'center' }}>
          <LiveAvatar
            appearance={{ ...me.appearance, person: look }}
            dir={dir}
            width={96}
            height={128}
            label="Nhân vật ở đúng cỡ trong phố"
          />
          <div className="stack" style={{ gap: 6 }}>
            <strong style={{ fontSize: 13 }}>Trong phố</strong>
            <Button size="sm" variant="secondary" onClick={() => setDir([1, 3, 0, 2][dir]!)}>
              Xoay
            </Button>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>
          <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
            <Save size={14} /> Lưu nhân vật
          </Button>
          <Button variant="secondary" disabled={!dirty || save.isPending} onClick={() => setLook(saved)}>
            <RotateCcw size={14} /> Hoàn tác
          </Button>
        </div>
      </div>
      <div className="stack" style={{ gap: 18 }}>
        <PersonEditor look={look} onChange={setLook} near={near} onNear={setNear} />
        <section className="person-editor" aria-label="Đồ mang theo">
          {shop.isPending ? (
            <LoadingState rows={2} />
          ) : shop.isError ? (
            <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
          ) : (
            CARRIED.map(([slot, label, where]) => {
              const owned = shop.data.filter((i) => i.slot === slot && i.owned > 0);
              return (
                <div key={slot} role="group" aria-label={label}>
                  <span>{label}</span>
                  <button
                    type="button"
                    aria-pressed={!owned.some((i) => i.equipped)}
                    disabled={carry.isPending}
                    onClick={() => carry.mutate({ slot, itemId: null })}
                  >
                    Không
                  </button>
                  {owned.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={item.equipped}
                      disabled={carry.isPending}
                      onClick={() => carry.mutate({ slot, itemId: item.equipped ? null : item.id })}
                    >
                      <img
                        src={itemIcon(item.sprite, item.type, item.size, 2)}
                        alt=""
                        style={{ height: 22, marginRight: 6, verticalAlign: 'middle' }}
                      />
                      {item.name}
                    </button>
                  ))}
                  <button type="button" onClick={() => useUi.getState().setPanel(where)}>
                    + Mua thêm
                  </button>
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
