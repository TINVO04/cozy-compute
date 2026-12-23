import { personKey, personOf, type Appearance, type ClothingSlot } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Backpack, Plus, RotateCcw, RotateCw, Save, Scissors, Shirt, Smile } from 'lucide-react';
import { useState } from 'react';
import type { AnimeClip } from '../../art/anime3d';
import { itemIcon } from '../../art/items';
import { setLocalAppearance } from '../../game/scenes';
import { api, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { useUi, type Panel as PanelName } from '../../lib/store';
import { LiveAvatar } from '../../ui/LiveAvatar';
import {
  PersonFaceTab,
  PersonHairTab,
  PersonTabs,
  PersonWearTab,
  PickCard,
  type PersonTab,
} from '../../ui/PersonEditor';
import { PersonStage } from '../../ui/PersonStage';
import { Button, ErrorState, LoadingState, toastError } from '../../ui/primitives';

const CARRIED: [ClothingSlot, string, PanelName][] = [
  ['sword', 'Kiếm', 'shop-swords'],
  ['rod', 'Cần câu', 'shop-rods'],
  ['back', 'Cánh & hào quang', 'shop-fashion'],
];
const TABS: PersonTab[] = [
  { id: 'hair', label: 'Dáng & tóc', icon: <Scissors size={15} aria-hidden="true" /> },
  { id: 'face', label: 'Khuôn mặt', icon: <Smile size={15} aria-hidden="true" /> },
  { id: 'wear', label: 'Quần áo', icon: <Shirt size={15} aria-hidden="true" /> },
  { id: 'carry', label: 'Mang theo', icon: <Backpack size={15} aria-hidden="true" /> },
];
const POSES: [AnimeClip, string][] = [
  ['idle', 'Đứng'],
  ['walk', 'Đi'],
  ['run', 'Chạy'],
  ['ground', 'Ngồi'],
  ['cheer', 'Nhảy'],
];

/** Wardrobe: the character is saved on demand, carried things change the moment they are picked. */
export function WardrobeTab({ me }: { me: Me }) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const saved = personOf(me.appearance.person, me.id);
  const [look, setLook] = useState(saved);
  const [tab, setTab] = useState('hair');
  const [clip, setClip] = useState<AnimeClip>('idle');
  const [dir, setDir] = useState(0);
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop'), staleTime: 30_000 });
  const changed = personKey(look) !== personKey(saved);
  const dirty = changed || !me.appearance.person;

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

  const carried = shop.isPending ? (
    <LoadingState rows={2} />
  ) : shop.isError ? (
    <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
  ) : (
    <div className="person-editor">
      {CARRIED.map(([slot, label, where]) => {
        const owned = shop.data.filter((i) => i.slot === slot && i.owned > 0);
        return (
          <section key={slot} role="group" aria-label={label}>
            <h4>{label}</h4>
            <div className="pick-grid">
              <PickCard
                name="Không"
                picture={<Ban size={28} aria-hidden="true" />}
                picked={!owned.some((i) => i.equipped)}
                disabled={carry.isPending}
                onPick={() => carry.mutate({ slot, itemId: null })}
              />
              {owned.map((item) => (
                <PickCard
                  key={item.id}
                  name={item.name}
                  picture={
                    <img src={itemIcon(item.sprite, item.type, item.size, 3)} alt="" className="is-item" />
                  }
                  picked={item.equipped}
                  disabled={carry.isPending}
                  onPick={() => carry.mutate({ slot, itemId: item.equipped ? null : item.id })}
                />
              ))}
              <PickCard
                name="Mua thêm"
                picture={<Plus size={28} aria-hidden="true" />}
                picked={false}
                onPick={() => useUi.getState().setPanel(where)}
              />
            </div>
          </section>
        );
      })}
    </div>
  );

  return (
    <div className="person-room">
      <div className="person-side">
        <div className="person-card">
          <PersonStage look={look} clip={clip} near={tab === 'face'} width={340} height={380} />
          <button
            type="button"
            className="person-street"
            aria-label="Xoay nhân vật cỡ trong phố"
            title="Cỡ trong phố · bấm để xoay"
            onClick={() => setDir([1, 3, 0, 2][dir]!)}
          >
            <LiveAvatar
              appearance={{ ...me.appearance, person: look }}
              dir={dir}
              width={72}
              height={104}
              label="Nhân vật ở đúng cỡ trong phố"
            />
            <span>
              Trong phố <RotateCw size={11} aria-hidden="true" />
            </span>
          </button>
          <div className="person-poses" role="group" aria-label="Xem động tác">
            {POSES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={clip === id} onClick={() => setClip(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="person-save">
          <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
            <Save size={15} /> {dirty ? 'Lưu nhân vật' : 'Đã lưu'}
          </Button>
          <Button variant="secondary" disabled={!changed || save.isPending} onClick={() => setLook(saved)}>
            <RotateCcw size={14} /> Hoàn tác
          </Button>
        </div>
      </div>
      <div className="person-main">
        <PersonTabs tabs={TABS} tab={tab} onTab={setTab} />
        <div role="tabpanel" id="person-tab-panel" aria-labelledby={`person-tab-${tab}`}>
          {tab === 'hair' ? (
            <PersonHairTab look={look} onChange={setLook} />
          ) : tab === 'face' ? (
            <PersonFaceTab look={look} onChange={setLook} />
          ) : tab === 'wear' ? (
            <PersonWearTab look={look} onChange={setLook} />
          ) : (
            carried
          )}
        </div>
      </div>
    </div>
  );
}
