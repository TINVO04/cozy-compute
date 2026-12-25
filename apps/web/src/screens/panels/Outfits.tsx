import { MAX_OUTFITS, wearItemId, type Appearance, type Outfit } from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Shirt, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { itemIcon } from '../../art/items';
import { api } from '../../lib/api';
import type { ClosetItem } from '../../lib/closet';
import { useUi } from '../../lib/store';
import { Button, ConfirmDialog, ErrorState, LoadingState, toastError } from '../../ui/primitives';

const OUTFITS = ['outfits'] as const;

/** Whole outfits, put away under a name and taken out again with one press. */
export function Outfits({
  items,
  ready,
  beforeKeep,
  onWorn,
}: {
  items: readonly ClosetItem[];
  /** False while something chosen has still to be bought. */
  ready: boolean;
  /** Saves what is chosen but not saved yet, since what is put away is what is really worn. */
  beforeKeep: () => Promise<unknown>;
  onWorn: (a: Appearance, accessories: readonly string[]) => void;
}) {
  const qc = useQueryClient();
  const kept = useQuery({ queryKey: OUTFITS, queryFn: () => api<Outfit[]>('/outfits') });
  const [name, setName] = useState('');
  const [dropping, setDropping] = useState<Outfit | null>(null);
  const list = kept.data ?? [];
  const free = Array.from({ length: MAX_OUTFITS }, (_, i) => i + 1).find(
    (n) => !list.some((o) => o.slot === n),
  );
  const done = (next: Outfit[]) => qc.setQueryData(OUTFITS, next);

  const keep = useMutation({
    mutationFn: async (v: { slot: number; name: string }) => {
      await beforeKeep();
      return api<Outfit[]>(`/outfits/${v.slot}`, { method: 'PUT', body: { name: v.name } });
    },
    onSuccess: (next, v) => {
      done(next);
      setName('');
      useUi.getState().toast({ kind: 'success', title: `Đã cất "${v.name}" vào tủ` });
    },
    onError: (e) => toastError(e, 'Không cất được bộ đồ'),
  });
  const wear = useMutation({
    mutationFn: (slot: number) =>
      api<{ appearance: Appearance; items: string[] }>(`/outfits/${slot}/wear`, { method: 'POST' }),
    onSuccess: (r) => onWorn(r.appearance, r.items),
    onError: (e) => toastError(e, 'Không thay được bộ đồ'),
  });
  const drop = useMutation({
    mutationFn: (slot: number) => api<Outfit[]>(`/outfits/${slot}`, { method: 'DELETE' }),
    onSuccess: done,
    onError: (e) => toastError(e, 'Không bỏ được bộ đồ'),
    onSettled: () => setDropping(null),
  });
  const busy = keep.isPending || wear.isPending || drop.isPending;

  if (kept.isPending) return <LoadingState rows={2} />;
  if (kept.isError) return <ErrorState error={kept.error} onRetry={() => void kept.refetch()} />;
  return (
    <div>
      <form
        className="outfit-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (free && ready && !busy) keep.mutate({ slot: free, name: name.trim() || `Bộ số ${free}` });
        }}
      >
        <input
          className="input"
          value={name}
          maxLength={24}
          placeholder="Đặt tên cho bộ đang mặc"
          aria-label="Tên bộ đồ"
          disabled={!free}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!free || !ready || busy} loading={keep.isPending}>
          <Archive size={15} aria-hidden="true" /> Cất bộ đang mặc
        </Button>
      </form>
      {ready ? null : <p className="closet-empty">Hãy mua hoặc bỏ những món đang thử trước khi cất cả bộ.</p>}
      {free ? null : <p className="closet-empty">Tủ đã đủ {MAX_OUTFITS} bộ. Bỏ bớt một bộ để cất bộ mới.</p>}
      {list.length ? (
        <div className="outfits">
          {list.map((o) => {
            const parts = [...o.wear.map(wearItemId), ...o.items].flatMap(
              (id) => items.find((i) => i.id === id) ?? [],
            );
            return (
              <article key={o.slot} className="outfit">
                <h4>{o.name}</h4>
                <ul aria-label={parts.map((i) => i.name).join(', ')}>
                  {parts.map((i) => (
                    <li key={i.id} title={i.name}>
                      <img src={itemIcon(i.sprite, 'clothing')} alt="" />
                    </li>
                  ))}
                </ul>
                <footer>
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => wear.mutate(o.slot)}>
                    <Shirt size={14} aria-hidden="true" /> Mặc
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !ready}
                    title="Thay bằng bộ đang mặc"
                    onClick={() => keep.mutate({ slot: o.slot, name: o.name })}
                  >
                    Cập nhật
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Bỏ ${o.name}`}
                    onClick={() => setDropping(o)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="closet-empty">
          Chưa có bộ nào. Phối xong một bộ ưng ý thì cất vào đây để thay cho nhanh.
        </p>
      )}
      {dropping ? (
        <ConfirmDialog
          title={`Bỏ "${dropping.name}"?`}
          body="Chỉ bỏ cách phối này. Quần áo và phụ kiện vẫn còn trong tủ."
          confirmLabel="Bỏ bộ này"
          loading={drop.isPending}
          onConfirm={() => drop.mutate(dropping.slot)}
          onClose={() => setDropping(null)}
        />
      ) : null}
    </div>
  );
}
