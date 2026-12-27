import { accessoryLook, isWearPlace, PERSON_HAIR, RARITY_LABELS, type PersonLook } from '@cozy/game-data';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Heart, RotateCcw, Scissors, SlidersHorizontal, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { itemIcon } from '../../art/items';
import { carriedProps } from '../../art/person-prop-key';
import { setLocalAppearance } from '../../game/scenes';
import { api, num, type Me, type ShopItem } from '../../lib/api';
import {
  atCounter,
  COUNTERS,
  fitting,
  stockFor,
  viewFor,
  type Boutique,
  type Counter,
  type View,
} from '../../lib/boutique';
import {
  ALL,
  DRAWERS,
  FREE_WEAR,
  closetOf,
  equippedDraft,
  isOn,
  matches,
  pick,
  plain,
  type Draft,
  type Search,
  type ClosetItem,
} from '../../lib/closet';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { HairStyles, Tint } from '../../ui/PersonEditor';
import { PersonStage } from '../../ui/PersonStage';
import { CoinIcon, toastError } from '../../ui/primitives';
import { FashionFilters } from './Closet';
import { SdvShopBtn } from './SdvShopShell';
import './fashion-shop.css';

const START: Search = { ...ALL, having: 'all' };
const VIEWS = [
  ['full', 'Toàn thân'],
  ['face', 'Cận mặt'],
  ['feet', 'Chân'],
  ['back', 'Sau'],
] as const;
const POSES = [
  ['idle', 'Đứng'],
  ['walk', 'Đi'],
  ['run', 'Chạy'],
] as const;
const PAGE = 48;

function action(i: ClosetItem, on: boolean) {
  if (i.garment) return on ? 'Cởi' : 'Mặc';
  if (on) return 'Tháo';
  return i.drawer === 'hat' ? 'Đội' : i.drawer === 'hair' ? 'Cài' : 'Đeo';
}

export function FashionShop({
  kind,
  me,
  shop,
  onBuy,
  onWish,
}: {
  kind: Boutique;
  me: Me;
  shop: ShopItem[];
  onBuy: (item: ShopItem) => void;
  onWish: (item: ShopItem) => void;
}) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const all = useMemo(() => closetOf(shop, FREE_WEAR), [shop]);
  const stock = useMemo(() => stockFor(all, kind), [all, kind]);
  const byId = useMemo(() => new Map(shop.map((i) => [i.id, i])), [shop]);
  const saved = equippedDraft(me, shop);
  const [chosen, choose] = useState<Draft | null>(null);
  const draft = chosen ?? saved;
  const { changed, missing, total, canApply } = fitting(saved, draft, all);
  const worn = all.filter((i) => draft.items.includes(i.id));
  const things = carriedProps({ ...me.appearance, ...accessoryLook(worn) });
  const [view, setView] = useState<View>('full');
  const [clip, setClip] = useState<(typeof POSES)[number][0]>('idle');
  const [counter, setCounter] = useState<Counter | 'salon' | 'review'>('all');
  const salon = counter === 'salon';
  const [want, setWant] = useState(START);
  const [wished, setWished] = useState(false);
  const [more, setMore] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const scroller = useRef<HTMLDivElement>(null);
  const filtered =
    Object.keys(START).some((k) => want[k as keyof Search] !== START[k as keyof Search]) || wished;
  const startPage = () => {
    setShown(PAGE);
    if (scroller.current) scroller.current.scrollTop = 0;
  };
  const update = (s: Partial<Search>) => {
    setWant({ ...want, ...s });
    startPage();
  };
  const browse = (id: typeof counter) => {
    if (id === 'salon') setView('face');
    else if (salon) setView('full');
    if (id === 'salon' || salon || id === 'review') {
      setWant(START);
      setWished(false);
      setMore(false);
    }
    setCounter(id);
    startPage();
  };
  const clear = () => {
    browse('all');
    setWant(START);
    setWished(false);
    setMore(false);
  };
  const found =
    counter === 'review'
      ? missing.length
        ? missing
        : stock.filter((i) => isOn(i, draft))
      : counter === 'salon'
        ? []
        : matches(stock, want, saved)
            .filter((i) => atCounter(i, counter) && (!wished || byId.get(i.id)?.wished))
            .sort((a, b) => Number(!byId.has(a.id)) - Number(!byId.has(b.id)));
  const styles = PERSON_HAIR.filter((h) => plain(h.name).includes(plain(want.text.trim())));
  const hairChange = (look: PersonLook) => {
    setView('face');
    choose({ ...draft, look });
  };
  const reset = () => {
    choose(null);
    setView('full');
    if (counter === 'review') clear();
  };
  const apply = useMutation({
    mutationFn: (put: Draft) =>
      api<Me>('/me/look', { method: 'PUT', body: { person: put.look, items: put.items } }),
    onSuccess: (data, put) => {
      qc.setQueryData(qk.me, data);
      qc.setQueryData(qk.shop, (old: ShopItem[] | undefined) =>
        old?.map((i) => (isWearPlace(i.slot) ? { ...i, equipped: put.items.includes(i.id) } : i)),
      );
      setLocalAppearance(data.appearance);
      choose((now) => (now === put ? null : now));
      play('pop');
      useUi
        .getState()
        .toast({ kind: 'success', title: 'Đã áp dụng', body: 'Nhân vật và tủ đồ đã cập nhật.' });
      refresh();
    },
    onError: (err) => toastError(err, 'Không thể lưu nhân vật'),
  });
  const tryOn = (i: ClosetItem, next: Draft) => {
    setView(viewFor(i));
    choose(next);
  };
  const label = PERSON_HAIR.find((h) => h.id === draft.look.hair)?.name;
  return (
    <div className="sdv-fitting">
      <aside className="sdv-mirror" aria-label="Phòng thử đồ">
        <div className="fit-stage" data-view={view}>
          <PersonStage
            look={draft.look}
            things={things}
            width={340}
            height={430}
            near={view === 'face'}
            feet={view === 'feet'}
            rear={view === 'back'}
            clip={clip}
          />
          <div className="fit-poses" role="group" aria-label="Động tác">
            {POSES.map(([id, name]) => (
              <button key={id} type="button" aria-pressed={clip === id} onClick={() => setClip(id)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="fit-views" role="group" aria-label="Góc nhìn">
          {VIEWS.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
              {name}
            </button>
          ))}
        </div>
        <div className="fit-actions">
          <button
            type="button"
            className="sdv-wish-btn"
            title="Hoàn tác thử đồ"
            aria-label="Hoàn tác thử đồ"
            disabled={!changed || apply.isPending}
            onClick={reset}
          >
            <RotateCcw size={15} />
          </button>
          {missing.length ? (
            <SdvShopBtn block title={missing.map((i) => i.name).join(', ')} onClick={() => browse('review')}>
              Xem {missing.length} món · {num(total)} Xu
            </SdvShopBtn>
          ) : (
            <SdvShopBtn
              block
              variant="equip"
              disabled={!canApply}
              loading={apply.isPending}
              onClick={() => apply.mutate(draft)}
            >
              {changed ? 'Áp dụng' : 'Đang mặc'}
            </SdvShopBtn>
          )}
        </div>
      </aside>
      <section className="fit-catalogue" aria-label="Quầy thử đồ">
        <div className="fit-tools">
          <div className="fit-search">
            {kind === 'clothing' && (
              <button
                type="button"
                className="sdv-tab"
                aria-pressed={salon}
                onClick={() => browse(salon ? 'all' : 'salon')}
              >
                <Scissors size={14} />
                Tóc
              </button>
            )}
            {counter === 'review' ? (
              <>
                <strong>
                  {missing.length
                    ? 'Chưa sở hữu · ' + num(total) + ' Xu'
                    : changed
                      ? 'Bộ đang thử'
                      : 'Đang mặc'}
                </strong>
                <button className="sdv-chip" type="button" onClick={clear}>
                  Xem tất cả
                </button>
              </>
            ) : (
              <>
                <input
                  type="search"
                  className="sdv-search"
                  value={want.text}
                  onChange={(e) => update({ text: e.target.value })}
                  aria-label="Tìm trong cửa hàng"
                  placeholder={salon ? 'Tìm kiểu tóc' : 'Tìm món đồ, phong cách…'}
                />
                {!salon && (
                  <>
                    <button
                      className="sdv-chip"
                      type="button"
                      aria-pressed={wished}
                      onClick={() => {
                        setWished(!wished);
                        startPage();
                      }}
                      aria-label="Yêu thích"
                    >
                      <Heart size={14} fill={wished ? 'currentColor' : 'none'} />
                      <span>Yêu thích</span>
                    </button>
                    <button
                      className="sdv-chip"
                      type="button"
                      aria-expanded={more}
                      aria-pressed={more || filtered}
                      onClick={() => setMore(!more)}
                      aria-label="Bộ lọc"
                    >
                      <SlidersHorizontal size={14} />
                      <span>Lọc</span>
                    </button>
                  </>
                )}
                {filtered && (
                  <button
                    type="button"
                    className="sdv-chip"
                    aria-label="Xóa lọc"
                    title="Xóa lọc"
                    onClick={() => {
                      setWant(START);
                      setWished(false);
                      startPage();
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </>
            )}
          </div>
          {!salon && counter !== 'review' && (
            <>
              <div className="sdv-chips" role="group" aria-label="Quầy hàng">
                {COUNTERS[kind].map(([id, name]) => (
                  <button
                    key={id}
                    type="button"
                    className="sdv-chip"
                    aria-pressed={counter === id}
                    onClick={() => browse(id)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {more && (
                <div className="fit-filters">
                  <FashionFilters items={stock} want={want} look={update} />
                  <select
                    className="select"
                    value={want.having}
                    aria-label="Sở hữu"
                    onChange={(e) => update({ having: e.target.value as Search['having'] })}
                  >
                    <option value="all">Sở hữu</option>
                    <option value="mine">Đã có</option>
                    <option value="new">Chưa có</option>
                    <option value="on">Đang mặc</option>
                  </select>
                </div>
              )}
            </>
          )}
        </div>
        <div ref={scroller} className="fit-shelves">
          {salon ? (
            <div className="fit-salon">
              <strong>{label} · Miễn phí</strong>
              <Tint what="hair" label="Màu tóc" look={draft.look} onChange={hairChange} />
              {styles.length ? (
                <HairStyles styles={styles} look={draft.look} onChange={hairChange} />
              ) : (
                <p>Không tìm thấy kiểu tóc.</p>
              )}
            </div>
          ) : !found.length ? (
            <div className="sdv-empty">
              <strong>Không có món nào khớp.</strong>
              <button className="sdv-chip" type="button" onClick={clear}>
                Xem tất cả
              </button>
            </div>
          ) : (
            <>
              <div className="fit-grid">
                {found.slice(0, shown).map((i) => {
                  const item = byId.get(i.id);
                  const active = isOn(i, draft);
                  const on = isOn(i, saved);
                  const affordable = me.balances.coin >= (i.price ?? 0);
                  const next = pick(draft, i, all);
                  const removable = !active || !isOn(i, next);
                  return (
                    <article
                      key={i.id}
                      className={'sdv-tile fit-item' + (active ? ' is-equipped' : '')}
                      aria-label={i.name}
                    >
                      <button
                        type="button"
                        className="fit-try"
                        title={item?.description ?? i.name}
                        aria-pressed={active}
                        aria-label={'Thử ' + i.name}
                        onClick={() => tryOn(i, next)}
                      >
                        <span className={'sdv-slot r-' + i.rarity}>
                          <img src={itemIcon(i.sprite, 'clothing')} loading="lazy" alt="" />
                        </span>
                        <strong>{i.name}</strong>
                      </button>
                      {item && (
                        <button
                          type="button"
                          className="sdv-wish-btn"
                          aria-label={(item.wished ? 'Bỏ thích ' : 'Yêu thích ') + i.name}
                          aria-pressed={item.wished}
                          onClick={() => onWish(item)}
                        >
                          <Heart size={14} fill={item.wished ? 'currentColor' : 'none'} />
                        </button>
                      )}
                      <span className="fit-note">
                        {active ? (
                          <>
                            <Check size={12} />
                            {on ? 'Đang mặc' : 'Đang thử'}
                          </>
                        ) : item ? (
                          RARITY_LABELS[i.rarity]
                        ) : (
                          DRAWERS[i.drawer]
                        )}
                      </span>
                      <div className="fit-price">
                        {i.price !== null && item ? (
                          <>
                            <span className="sdv-price tabular">
                              <CoinIcon size={12} />
                              {num(i.price)} Xu
                            </span>
                            <SdvShopBtn size="xs" disabled={!affordable} onClick={() => onBuy(item)}>
                              {affordable ? 'Mua' : 'Thiếu Xu'}
                            </SdvShopBtn>
                          </>
                        ) : (
                          <>
                            <span>{item ? 'Đã có' : 'Miễn phí'}</span>
                            {removable && (
                              <SdvShopBtn
                                size="xs"
                                variant={active ? 'secondary' : 'equip'}
                                disabled={apply.isPending}
                                onClick={() => {
                                  tryOn(i, next);
                                  if (!changed) apply.mutate(next);
                                }}
                              >
                                {changed ? (active ? 'Bỏ thử' : 'Thử') : action(i, on)}
                              </SdvShopBtn>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {found.length > shown && (
                <button className="sdv-tab" type="button" onClick={() => setShown(shown + PAGE)}>
                  Xem thêm · còn {found.length - shown} món
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
