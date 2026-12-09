import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { guardCaveNavigation } from '../../game/cave-state';
import { net } from '../../game/net';
import { api, newIdempotencyKey } from '../../lib/api';
import { jitteredPollInterval } from '../../lib/cooldown';
import { Button, ErrorState } from '../../ui/primitives';
interface Board {
  fishing: { id: string; name: string; weight: number }[];
  homes: { id: string; name: string; score: number; votes: number }[];
  votedFor: string | null;
}
export function CommunityBoard({ userId, onClose }: { userId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const data = useQuery({
    queryKey: ['community'],
    queryFn: () => api<Board>('/api/community'),
    refetchInterval: jitteredPollInterval(20_000),
  });
  async function vote(ownerId: string) {
    setBusy(true);
    setError(null);
    try {
      await api('/api/community/vote', { body: { ownerId }, idempotencyKey: newIdempotencyKey() });
      await qc.invalidateQueries({ queryKey: ['community'] });
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Không thể bình chọn.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <h3 style={{ margin: 0 }}>Ngày hội khu phố · tuần này</h3>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Mỗi tuần ghi nhận cá nặng nhất và những căn nhà được hàng xóm yêu thích. Mỗi cư dân có một phiếu bình
        chọn nhà.
      </p>
      {error || data.error ? <ErrorState error={error ?? data.error} /> : null}
      <h4 style={{ margin: '6px 0 0', fontSize: 14 }}>Kỷ lục cần thủ</h4>
      <ol className="resident-list">
        {data.data?.fishing.map((f, idx) => (
          <li key={f.id}>
            <span>
              <strong>#{idx + 1}</strong> {f.name}
            </span>
            <span className="pill pill-info">{f.weight} kg</span>
          </li>
        ))}
      </ol>
      {!data.data?.fishing.length ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Chưa có lượt câu được ghi nhận trong tuần.
        </p>
      ) : null}
      <h4 style={{ margin: '8px 0 0', fontSize: 14 }}>Nhà mở cửa</h4>
      <div className="resident-grid">
        {data.data?.homes.map((h) => (
          <article key={h.id} className="resident-card">
            <h4 style={{ margin: 0, fontSize: 15 }}>Nhà của {h.name}</h4>
            <p className="tabular muted" style={{ margin: 0, fontSize: 13 }}>
              {h.votes} phiếu · Điểm trang trí {h.score}
            </p>
            <div className="resident-actions">
              <Button
                variant="primary"
                onClick={() => {
                  guardCaveNavigation(
                    () => {
                      onClose();
                      void net.goApartment(h.id, `Nhà của ${h.name}`);
                    },
                    { destinationLabel: `Nhà của ${h.name}` },
                  );
                }}
              >
                Ghé thăm
              </Button>
              <Button
                disabled={busy || h.id === userId || !!data.data?.votedFor}
                onClick={() => void vote(h.id)}
              >
                {data.data?.votedFor === h.id ? 'Đã bình chọn' : 'Bình chọn'}
              </Button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
