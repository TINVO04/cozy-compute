import { accessoryLook, dressed, isWearPlace, personKey, type Appearance } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, RotateCcw, Save, Scissors, Shirt, ShoppingBag, Smile } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { PortraitPanel } from '../../ui/PortraitPanel';
import type { Capture } from '../../art/portrait';
import type { AnimeClip } from '../../art/anime3d';
import { carriedProps } from '../../art/person-prop-key';
import { setLocalAppearance } from '../../game/scenes';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { FREE_WEAR, equippedDraft, closetOf, isOn, type Draft } from '../../lib/closet';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { useUi } from '../../lib/store';
import { PersonFaceTab, PersonHairTab, PersonTabs, type PersonTab } from '../../ui/PersonEditor';
import { PersonStage } from '../../ui/PersonStage';
import { Button, ErrorState, LoadingState, toastError } from '../../ui/primitives';
import { Closet } from './Closet';
import { Outfits } from './Outfits';

const TABS: PersonTab[] = [
  { id: 'closet', label: 'Tủ đồ', icon: <Shirt size={15} aria-hidden="true" /> },
  { id: 'outfits', label: 'Bộ đã cất', icon: <Archive size={15} aria-hidden="true" /> },
  { id: 'hair', label: 'Dáng & tóc', icon: <Scissors size={15} aria-hidden="true" /> },
  { id: 'face', label: 'Khuôn mặt', icon: <Smile size={15} aria-hidden="true" /> },
  { id: 'photo', label: 'Xuất ảnh', icon: null },
];
const POSES: [AnimeClip, string][] = [
  ['idle', 'Đứng'],
  ['walk', 'Đi'],
  ['run', 'Chạy'],
  ['ground', 'Ngồi'],
  ['cheer', 'Nhảy'],
];
/** What has been chosen, and what was in hand at the time. */
interface Chosen {
  draft: Draft;
  from: Pick<Draft, 'sword' | 'rod'>;
}
const same = (a: readonly string[], b: readonly string[]) => [...a].sort().join() === [...b].sort().join();

/** Wardrobe: anything may be tried on in front of the mirror, and one button makes it so. */
export function WardrobeTab({ me }: { me: Me }) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const [tab, setTab] = useState('closet');
  const capture = useRef<Capture | null>(null);
  const [paused, setPaused] = useState(false);
  const [clip, setClip] = useState<AnimeClip>('idle');
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop'), staleTime: 30_000 });
  const items = useMemo(() => closetOf(shop.data ?? [], FREE_WEAR), [shop.data]);

  const saved = useMemo(
    () => equippedDraft({ id: me.id, appearance: me.appearance }, shop.data ?? []),
    [shop.data, me.appearance, me.id],
  );
  /** What has been chosen since; null as long as nothing has. */
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const draft: Draft = useMemo(
    () =>
      chosen
        ? {
            ...chosen.draft,
            // Weapon and rod may change elsewhere meanwhile: only what was changed here differs from what is in hand.
            sword: chosen.draft.sword === chosen.from.sword ? saved.sword : chosen.draft.sword,
            rod: chosen.draft.rod === chosen.from.rod ? saved.rod : chosen.draft.rod,
          }
        : saved,
    [chosen, saved],
  );
  const choose = (next: Draft) => setChosen({ draft: next, from: saved });
  const changed =
    personKey(draft.look) !== personKey(saved.look) ||
    !same(draft.items, saved.items) ||
    draft.sword !== saved.sword ||
    draft.rod !== saved.rod;
  const dirty = changed || !me.appearance.person;

  const missing = items.filter((i) => i.price !== null && isOn(i, draft));
  const elsewhere = missing.filter((i) => i.only);
  const bill = missing.reduce((sum, i) => sum + (i.only ? 0 : i.price!), 0);
  /** The draft as the town would see it. */
  const appearance: Appearance = useMemo(() => {
    const worn = items.filter((i) => draft.items.includes(i.id));
    return {
      ...me.appearance,
      ...accessoryLook(worn),
      person: draft.look,
      sword: draft.sword,
      rod: draft.rod,
    };
  }, [items, draft, me.appearance]);

  /**
   * An outfit has been put on: everything here works from that at once, without waiting for the shop. It takes the
   * place of the clothes and accessories being tried on; hair, face, weapon and rod stay as they were chosen.
   */
  const worn = (a: Appearance, on: string[]) => {
    setChosen(
      (now) =>
        now && {
          ...now,
          draft: {
            ...now.draft,
            look: { ...now.draft.look, wear: dressed(now.draft.look.build, a.person?.wear ?? []) },
            items: on,
          },
        },
    );
    setLocalAppearance(a);
    qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: a } : old));
    qc.setQueryData(qk.shop, (old: ShopItem[] | undefined) =>
      old?.map((i) => (isWearPlace(i.slot) ? { ...i, equipped: on.includes(i.id) } : i)),
    );
    void qc.invalidateQueries({ queryKey: qk.shop });
  };
  const save = useMutation({
    mutationFn: async ({ put }: { put: Draft; of: Chosen | null }) => {
      for (const item of items.filter((i) => i.price !== null && !i.only && isOn(i, put)))
        await api('/shop/buy', {
          body: { itemId: item.id, quantity: 1 },
          idempotencyKey: newIdempotencyKey(),
        });
      const now = await api<Me>('/me/look', {
        method: 'PUT',
        body: {
          person: put.look,
          items: put.items,
          ...(put.sword === saved.sword ? {} : { sword: put.sword }),
          ...(put.rod === saved.rod ? {} : { rod: put.rod }),
        },
      });
      // The shop knows what is on; until it has answered, the choice stays as it is.
      await qc.invalidateQueries({ queryKey: qk.shop });
      return now;
    },
    onSuccess: (data, { of }) => {
      qc.setQueryData(qk.me, data);
      setLocalAppearance(data.appearance);
      // What was chosen while this was on its way stays chosen.
      setChosen((now) => (now === of ? null : now));
    },
    onError: (err) => toastError(err, 'Không thể lưu nhân vật'),
    // Something may have been bought even when saving failed.
    onSettled: () => refresh(),
  });
  // The face is looked at up close and standing still.
  const near = tab === 'face';
  const setLook = (look: Draft['look']) => choose({ ...draft, look });

  return (
    <div className="person-room">
      <div className="person-side">
        <div className={near ? 'person-card is-near' : 'person-card'}>
          <PersonStage
            capture={capture}
            paused={tab === 'photo' && paused}
            look={draft.look}
            clip={near ? 'idle' : clip}
            near={near}
            things={near ? [] : carriedProps(appearance)}
            width={340}
            height={390}
          />
          <div className="person-poses" role="group" aria-label="Xem động tác" hidden={near}>
            {POSES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={clip === id} onClick={() => setClip(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="person-save">
          <Button
            variant="primary"
            disabled={!dirty || elsewhere.length > 0 || bill > me.balances.coin || !shop.data}
            loading={save.isPending}
            title={missing.map((i) => i.name).join(', ')}
            onClick={() =>
              save.mutate(
                { put: draft, of: chosen },
                {
                  onSuccess: () =>
                    useUi
                      .getState()
                      .toast({ kind: 'success', title: 'Đã lưu nhân vật', body: 'Cả phố thấy ngay.' }),
                },
              )
            }
          >
            {bill > me.balances.coin ? (
              <>
                <ShoppingBag size={15} /> Thiếu {num(bill - me.balances.coin)} Xu
              </>
            ) : bill ? (
              <>
                <ShoppingBag size={15} /> Mua & lưu · {num(bill)} Xu
              </>
            ) : (
              <>
                <Save size={15} /> {dirty ? 'Lưu nhân vật' : 'Đã lưu'}
              </>
            )}
          </Button>
          <Button variant="secondary" disabled={!changed || save.isPending} onClick={() => setChosen(null)}>
            <RotateCcw size={14} /> Hoàn tác
          </Button>
          {elsewhere.length ? (
            <p role="status">
              Đang thử{' '}
              {elsewhere
                .map((i) => `${i.name} (${i.only!.charAt(0).toLowerCase()}${i.only!.slice(1)})`)
                .join(', ')}
              . Bỏ ra thì mới lưu được.
            </p>
          ) : null}
        </div>
      </div>
      <div className="person-main">
        <PersonTabs tabs={TABS} tab={tab} onTab={setTab} />
        <div role="tabpanel" id="person-tab-panel" aria-labelledby={`person-tab-${tab}`}>
          {tab === 'photo' ? (
            <PortraitPanel capture={capture} paused={paused} onPause={setPaused} />
          ) : tab === 'hair' ? (
            <PersonHairTab look={draft.look} onChange={setLook} />
          ) : tab === 'face' ? (
            <PersonFaceTab look={draft.look} onChange={setLook} />
          ) : shop.isPending ? (
            <LoadingState rows={3} />
          ) : shop.isError ? (
            <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
          ) : tab === 'closet' ? (
            <Closet items={items} draft={draft} onDraft={choose} />
          ) : (
            <Outfits
              key={me.id}
              userId={me.id}
              preview={(outfit) =>
                choose({
                  ...draft,
                  look: { ...draft.look, wear: dressed(draft.look.build, outfit.wear) },
                  items: outfit.items.filter((id) => items.some((i) => i.id === id)),
                })
              }
              items={items}
              ready={missing.length === 0}
              beforeKeep={async () => (dirty ? save.mutateAsync({ put: draft, of: chosen }) : undefined)}
              onWorn={worn}
            />
          )}
        </div>
      </div>
    </div>
  );
}
