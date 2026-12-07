import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, type Apartment } from '../../lib/api';
import { qk } from '../../lib/queries';
import { sanitizeDisplayText } from '../../lib/sanitize';
import { useUi } from '../../lib/store';
import { Button, EmptyState, ErrorState, IconButton, Modal, timeAgo, toastError } from '../../ui/primitives';

export function Guestbook({ apartment, onClose }: { apartment: Apartment; onClose: () => void }) {
  const qc = useQueryClient();
  const inspect = useUi((s) => s.inspect);
  const entries = useQuery({
    queryKey: qk.guestbook(apartment.ownerId),
    queryFn: () =>
      api<{ id: string; message: string; createdAt: string; authorId: string; authorName: string }[]>(
        `/apartments/${apartment.ownerId}/guestbook`,
      ),
  });
  const [message, setMessage] = useState('');
  const lastSignAt = useRef(0);
  const sign = useMutation({
    mutationFn: () =>
      api(`/apartments/${apartment.ownerId}/guestbook`, {
        body: { message: sanitizeDisplayText(message, { maxLen: 200 }) },
      }),
    onSuccess: () => {
      setMessage('');
      void qc.invalidateQueries({ queryKey: qk.guestbook(apartment.ownerId) });
    },
    onError: (err) => toastError(err, 'Không thể gửi lời nhắn'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/apartments/me/guestbook/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.guestbook(apartment.ownerId) }),
    onError: (err) => toastError(err),
  });
  return (
    <Modal
      title={`${apartment.name} — Sổ lưu bút`}
      description={
        apartment.isOwner
          ? 'Lời nhắn từ những vị khách ghé thăm căn hộ của bạn.'
          : `Để lại lời nhắn cho ${apartment.ownerName}.`
      }
      onClose={onClose}
      width={560}
    >
      {!apartment.isOwner ? (
        <form
          className="row wrap"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            const now = Date.now();
            if (now - lastSignAt.current < 1500) return;
            if (sanitizeDisplayText(message, { maxLen: 200 })) {
              lastSignAt.current = now;
              sign.mutate();
            }
          }}
        >
          <input
            className="input"
            placeholder="Gửi lời chào ấm áp hoặc một câu thú vị nào…"
            maxLength={200}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-label="Nội dung lưu bút"
            style={{ flex: 1, minWidth: 200 }}
          />
          <Button type="submit" variant="primary" loading={sign.isPending} disabled={!message.trim()}>
            Gửi lời nhắn
          </Button>
        </form>
      ) : null}
      {entries.isPending ? (
        <div className="skeleton" style={{ height: 120 }} />
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : entries.data.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={22} />}
          title="Chưa có lời nhắn nào"
          body={
            apartment.isOwner
              ? 'Hãy mở công khai căn hộ để khách có thể tìm thấy và ghé thăm.'
              : 'Hãy là người đầu tiên để lại lời nhắn.'
          }
        />
      ) : (
        <div className="stack" style={{ gap: 8, maxHeight: 360, overflow: 'auto' }}>
          {entries.data.map((g) => (
            <div key={g.id} className="card" style={{ padding: 12, display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    className="btn-ghost"
                    style={{
                      border: 0,
                      background: 'none',
                      padding: 0,
                      fontWeight: 700,
                      color: 'var(--primary)',
                      cursor: 'pointer',
                    }}
                    onClick={() => inspect(g.authorId)}
                  >
                    {sanitizeDisplayText(g.authorName, { maxLen: 32 })}
                  </button>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {timeAgo(g.createdAt)}
                  </span>
                </div>
                <p style={{ fontSize: 14 }}>{sanitizeDisplayText(g.message, { maxLen: 200 })}</p>
              </div>
              {apartment.isOwner ? (
                <IconButton label="Xóa lời nhắn" onClick={() => remove.mutate(g.id)}>
                  <Trash2 size={15} />
                </IconButton>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
