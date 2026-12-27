import { ITEM_THEMES, RARITY_LABELS, WEAR_PLACES, type ItemTheme, type Rarity } from '@cozy/game-data';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { itemIcon } from '../../art/items';
import { num } from '../../lib/api';
import {
  ALL,
  DRAWERS,
  isOn,
  matches,
  previewSet,
  studioLooks,
  suggestions,
  pick,
  type ClosetItem,
  type Draft,
  type Drawer,
  type Having,
  type Search as Wanted,
} from '../../lib/closet';
import { PickCard } from '../../ui/PersonEditor';
import { CATEGORIES, GENDERS, SEASONS, STYLES } from '../../lib/fashion';
import './closet.css';

const HAVING: [Having, string][] = [
  ['mine', 'Đã có'],
  ['on', 'Đang mặc'],
  ['new', 'Chưa có'],
  ['all', 'Tất cả'],
];
/** Cards drawn at once; a wardrobe of hundreds opens as fast as one of ten. */
const PAGE = 48;
const FILTERS = [
  ['category', 'Danh mục', CATEGORIES],
  ['season', 'Mùa', SEASONS],
  ['gender', 'Giới tính', GENDERS],
  ['style', 'Phong cách', STYLES],
] as const;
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

export function Closet({
  items,
  trial = false,
  draft,
  onDraft,
}: {
  items: readonly ClosetItem[];
  trial?: boolean;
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
  const loose = worn.filter(
    (i) => i.drawer === 'socks' || i.drawer === 'gloves' || (i.slot && i.slot in WEAR_PLACES),
  );
  const pairs = suggestions(draft, items);
  const page = inDrawer.slice(0, shown);
  const looks =
    (want.category === 'studio' || want.category === 'menswear') && want.drawer === 'all'
      ? studioLooks(found, items)
      : [];
  // One heading for each drawer, as long as several are open.
  const groups = (Object.keys(DRAWERS) as Drawer[])
    .map((drawer) => [drawer, page.filter((i) => i.drawer === drawer)] as const)
    .filter(([, list]) => list.length);
  const filtered =
    FILTERS.some(([key]) => want[key] !== 'all') ||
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
            disabled={!loose.length}
            onClick={() =>
              onDraft({
                ...draft,
                items: [],
                look: {
                  ...draft.look,
                  wear: draft.look.wear.filter((id) => !loose.some((i) => i.garment === id)),
                },
              })
            }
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
                {i.garment && i.drawer !== 'giay' && !loose.includes(i) ? (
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
        {pairs.length ? (
          <div className="closet-pairs" role="group" aria-label="Thử phối đồ">
            {pairs.map(({ label, pieces }) => {
              const names = pieces.map((i) => i.name).join(', ');
              const price = pieces.reduce((sum, i) => sum + (i.price ?? 0), 0);
              const cost = pieces.some((i) => i.only) ? 'Nơi khác bán' : price ? num(price) + ' Xu' : '';
              return (
                <button
                  key={label}
                  className="person-chip closet-pair"
                  type="button"
                  title={names}
                  aria-label={['Thử ' + label, names, cost].filter(Boolean).join(' · ')}
                  onClick={() => onDraft(previewSet(draft, pieces, items))}
                >
                  <span>Thử {label}</span>
                  {pieces.map((i) => (
                    <img key={i.id} width={24} height={24} src={iconOf(i)} alt="" />
                  ))}
                  {cost && <small>{cost}</small>}
                </button>
              );
            })}
          </div>
        ) : null}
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
        <FashionFilters items={items} want={want} look={look} />
        <div className="closet-having" role="group" aria-label="Hiện những món">
          {(trial ? HAVING.slice(0, 2) : HAVING).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={want.having === id}
              onClick={() => look({ having: id })}
            >
              {trial && id === 'mine' ? 'Tất cả' : label}
            </button>
          ))}
        </div>
        {filtered ? (
          <button type="button" className="person-chip" onClick={() => look(ALL)}>
            Xóa lọc
          </button>
        ) : null}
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
          {looks.length > 0 && (
            <section role="group" aria-label="Bộ phối studio">
              <h4>Thử cả bộ · {looks.length} mẫu</h4>
              <div className="pick-grid">
                {looks.map(({ id, label, pieces }) => (
                  <PickCard
                    key={id}
                    name={label}
                    title={pieces.map((item) => item.name).join(' · ')}
                    picture={<img src={`/anime3d/anh/bo-${id}.webp`} alt="" loading="lazy" />}
                    picked={pieces.every((item) => isOn(item, draft))}
                    onPick={() => onDraft(previewSet(draft, pieces, items))}
                  />
                ))}
              </div>
            </section>
          )}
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
                <button
                  type="button"
                  className="person-chip"
                  onClick={() => look({ ...ALL, having: trial ? 'mine' : 'all' })}
                >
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

export function FashionFilters({
  items,
  want,
  look,
}: {
  items: readonly ClosetItem[];
  want: Wanted;
  look: (change: Partial<Wanted>) => void;
}) {
  return (
    <>
      {FILTERS.map(([key, label, options]) => (
        <select
          key={key}
          className="select"
          aria-label={label}
          value={want[key]}
          onChange={(e) => look({ [key]: e.target.value })}
        >
          <option value="all">{label}</option>
          {Object.entries(options).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      ))}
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
    </>
  );
}
