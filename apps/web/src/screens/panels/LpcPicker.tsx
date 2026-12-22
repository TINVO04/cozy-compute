import { useEffect, useMemo, useState } from 'react';
import type { LpcLook } from '@cozy/game-data';
import { lpcItemThumb, type CatalogItem } from '../../art/lpc-avatar';
import { useInViewOnce } from '../../lib/use-in-view-once';

const PAGE = 60;

function Thumb({
  item,
  slot,
  look,
  skin,
  hairColor,
  clothTint,
}: {
  item: CatalogItem;
  slot: string;
  look: LpcLook;
  skin: number;
  hairColor: number;
  clothTint: string;
}) {
  const [src, setSrc] = useState('');
  // Defer the canvas render until the card is (nearly) on screen. `lpcItemThumb` already bounds its
  // own concurrency; this keeps off-screen cards from queueing at all, so opening a 60-89 item tab
  // only renders what the player can actually see.
  const { ref, inView } = useInViewOnce<HTMLElement>();
  useEffect(() => {
    if (!inView) return;
    let alive = true;
    lpcItemThumb(item, slot, look, skin, hairColor, clothTint)
      .then((url) => alive && setSrc(url))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [inView, item, slot, look, skin, hairColor, clothTint]);
  return src ? (
    <img ref={ref} className="lpc-thumb" src={src} alt={item.name} />
  ) : (
    <span ref={ref} className="lpc-thumb lpc-thumb-empty" aria-hidden="true" />
  );
}

/**
 * Visual grid picker for one LPC slot: every option is rendered on a small mannequin so the
 * player can see the item instead of reading a name from a dropdown.
 */
export function LpcPicker({
  items,
  slot,
  look,
  skin,
  hairColor,
  clothTint,
  value,
  onSelect,
  emptyLabel = 'Không',
}: {
  items: CatalogItem[];
  slot: string;
  look: LpcLook;
  skin: number;
  hairColor: number;
  clothTint: string;
  value: string | null;
  onSelect: (id: string | null) => void;
  emptyLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const filtered = useMemo(
    () => items.filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase())),
    [items, query],
  );
  const shown = filtered.slice(0, limit);
  return (
    <div className="lpc-picker">
      <input
        className="input"
        type="search"
        placeholder={`Tìm ${items.length} món…`}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(PAGE);
        }}
        aria-label="Tìm vật phẩm"
      />
      <div className="lpc-grid" role="radiogroup" aria-label="Chọn vật phẩm">
        <button
          type="button"
          className={`lpc-cell ${value == null ? 'active' : ''}`}
          aria-checked={value == null}
          role="radio"
          onClick={() => onSelect(null)}
        >
          <span className="lpc-thumb lpc-thumb-none">∅</span>
          <span className="lpc-name">{emptyLabel}</span>
        </button>
        {shown.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`lpc-cell ${value === item.id ? 'active' : ''}`}
            aria-checked={value === item.id}
            role="radio"
            title={item.name}
            onClick={() => onSelect(item.id)}
          >
            <Thumb
              item={item}
              slot={slot}
              look={look}
              skin={skin}
              hairColor={hairColor}
              clothTint={clothTint}
            />
            <span className="lpc-name">{item.name}</span>
          </button>
        ))}
      </div>
      {filtered.length > shown.length ? (
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setLimit(limit + PAGE)}>
          Xem thêm ({filtered.length - shown.length})
        </button>
      ) : null}
      {filtered.length === 0 ? <p className="muted small">Không tìm thấy món nào.</p> : null}
    </div>
  );
}
