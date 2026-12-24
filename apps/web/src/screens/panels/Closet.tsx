import {
  dressed,
  changeWear,
  ITEM_THEMES,
  RARITY_LABELS,
  WEAR_PLACES,
  wornInstead,
  type ItemTheme,
  type Rarity,
} from '@cozy/game-data';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { itemIcon } from '../../art/items';
import { num } from '../../lib/api';
import {
  ALL,
  DRAWERS,
  isOn,
  matches,
  type ClosetItem,
  type Draft,
  type Drawer,
  type Having,
  type Search as Wanted,
} from '../../lib/closet';
import { PickCard } from '../../ui/PersonEditor';
import './closet.css';

const HAVING: [Having, string][] = [
  ['mine', 'Đã có'],
  ['on', 'Đang mặc'],
  ['new', 'Chưa có'],
  ['all', 'Tất cả'],
];
/** Cards drawn at once; a wardrobe of hundreds opens as fast as one of ten. */
const PAGE = 48;
const RARITIES: Rarity[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'defiant',
  'sovereign',
  'divine',
  'eternal',
];

const iconOf = (i: ClosetItem) =>
  itemIcon(i.sprite, i.drawer === 'sword' || i.drawer === 'rod' ? i.drawer : 'clothing');

/** What the draft becomes when this is picked: put on, with whatever is in its way taken off, or taken off. */
export function pick(d: Draft, i: ClosetItem, all: readonly ClosetItem[]): Draft {
  if (i.garment)
    return { ...d, look: { ...d.look, wear: dressed(d.look.build, changeWear(d.look.wear, i.garment)) } };
  const on = isOn(i, d);
  if (i.drawer === 'sword') return { ...d, sword: on ? null : i.id };
  if (i.drawer === 'rod') return { ...d, rod: on ? null : i.id };
  if (on) return { ...d, items: d.items.filter((id) => id !== i.id) };
  const stay = d.items.filter((id) => {
    const other = all.find((o) => o.id === id);
    return other && !wornInstead(i, other);
  });
  return { ...d, items: [...stay, i.id] };
}

export function Closet({
  items,
  draft,
  onDraft,
}: {
  items: readonly ClosetItem[];
  draft: Draft;
  onDraft: (d: Draft) => void;
}) {
  const [want, setWant] = useState<Wanted>(ALL);
  const [shown, setShown] = useState(PAGE);
  const look = (change: Partial<Wanted>) => {
    setWant((w) => ({ ...w, ...change }));
    setShown(PAGE);
  };
  const found = useMemo(() => matches(items, want, draft), [items, want, draft]);
  const inDrawer = want.drawer === 'all' ? found : found.filter((i) => i.drawer === want.drawer);
  const count = (drawer: Drawer) => found.filter((i) => i.drawer === drawer).length;
  const worn = items.filter((i) => isOn(i, draft));
  const loose = worn.filter((i) => !i.garment);
  const page = inDrawer.slice(0, shown);
  // One heading for each drawer, as long as several are open.
  const groups = (Object.keys(DRAWERS) as Drawer[])
    .map((drawer) => [drawer, page.filter((i) => i.drawer === drawer)] as const)
    .filter(([, list]) => list.length);
  const filtered =
    want.text !== '' ||
    want.drawer !== 'all' ||
    want.rarity !== 'all' ||
    want.theme !== 'all' ||
    want.having !== 'mine';

  return (
    <div className="closet">
      <section className="closet-worn" aria-label="Đang mặc">
        <header>
          <h4>Đang mặc · {worn.length} món</h4>
          <button
            type="button"
            className="person-chip"
            disabled={!loose.some((i) => i.slot && i.slot in WEAR_PLACES)}
            onClick={() => onDraft({ ...draft, items: [] })}
          >
            Tháo hết phụ kiện
          </button>
        </header>
        <ul>
          {worn.map((i) => {
            const picture = <img src={iconOf(i)} alt="" />;
            const about = `${DRAWERS[i.drawer]}: ${i.name}`;
            // Nobody goes without a top and a bottom, so those can only be changed for others.
            return (
              <li key={i.id} title={about}>
                {i.garment && i.drawer !== 'giay' ? (
                  <span role="img" aria-label={about}>
                    {picture}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Tháo ${i.name}`}
                    onClick={() => onDraft(pick(draft, i, items))}
                  >
                    {picture}
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="closet-tools">
        <label className="closet-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={want.text}
            placeholder="Tìm món đồ, ví dụ: mu noel"
            aria-label="Tìm trong tủ đồ"
            onChange={(e) => look({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || !want.text) return;
              e.stopPropagation();
              look({ text: '' });
            }}
          />
        </label>
        <select
          className="select"
          aria-label="Độ hiếm"
          value={want.rarity}
          onChange={(e) => look({ rarity: e.target.value as Rarity | 'all' })}
        >
          <option value="all">Mọi độ hiếm</option>
          {RARITIES.filter((r) => items.some((i) => i.rarity === r)).map((r) => (
            <option key={r} value={r}>
              {RARITY_LABELS[r]}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Chủ đề"
          value={want.theme}
          onChange={(e) => look({ theme: e.target.value as ItemTheme | 'all' })}
        >
          <option value="all">Mọi chủ đề</option>
          {(Object.entries(ITEM_THEMES) as [ItemTheme, string][]).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <div className="closet-having" role="group" aria-label="Hiện những món">
          {HAVING.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={want.having === id}
              onClick={() => look({ having: id })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="closet-body">
        <nav className="closet-drawers" aria-label="Ngăn tủ">
          <button type="button" aria-pressed={want.drawer === 'all'} onClick={() => look({ drawer: 'all' })}>
            Tất cả <span className="tabular">{found.length}</span>
          </button>
          {(Object.keys(DRAWERS) as Drawer[]).map((drawer) => (
            <button
              key={drawer}
              type="button"
              aria-pressed={want.drawer === drawer}
              disabled={!count(drawer) && want.drawer !== drawer}
              onClick={() => look({ drawer })}
            >
              {DRAWERS[drawer]} <span className="tabular">{count(drawer)}</span>
            </button>
          ))}
        </nav>
        <div className="closet-shelves" aria-live="polite">
          {groups.map(([drawer, list]) => (
            <section key={drawer} role="group" aria-label={DRAWERS[drawer]}>
              <h4>{DRAWERS[drawer]}</h4>
              <div className="pick-grid">
                {list.map((i) => (
                  <PickCard
                    key={i.id}
                    name={i.name}
                    className={`rare-${i.rarity}`}
                    title={i.only}
                    note={
                      i.price === null
                        ? undefined
                        : i.only?.startsWith('Phần thưởng')
                          ? 'Phần thưởng'
                          : i.only
                            ? 'Nơi khác bán'
                            : `${num(i.price)} Xu`
                    }
                    picture={
                      <img
                        src={iconOf(i)}
                        alt=""
                        loading="lazy"
                        className={i.garment ? undefined : 'is-item'}
                      />
                    }
                    picked={isOn(i, draft)}
                    onPick={() => onDraft(pick(draft, i, items))}
                  />
                ))}
              </div>
            </section>
          ))}
          {inDrawer.length > page.length ? (
            <button type="button" className="person-chip" onClick={() => setShown((n) => n + PAGE)}>
              Xem thêm {Math.min(PAGE, inDrawer.length - page.length)} món
            </button>
          ) : null}
          {inDrawer.length ? null : (
            <p className="closet-empty">
              {want.having === 'mine' && !want.text ? 'Ngăn này còn trống. ' : 'Không có món nào khớp. '}
              {filtered ? (
                <button type="button" className="person-chip" onClick={() => look({ ...ALL, having: 'all' })}>
                  Xem tất cả
                </button>
              ) : null}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
