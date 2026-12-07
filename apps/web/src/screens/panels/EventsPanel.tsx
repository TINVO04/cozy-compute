import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarDays, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { duckGrid } from '../../art/items';
import { api, type EventHub } from '../../lib/api';
import { jitteredPollInterval } from '../../lib/cooldown';
import { qk } from '../../lib/queries';
import { useUi } from '../../lib/store';
import {
  Button,
  CoinIcon,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  timeAgo,
  toastError,
} from '../../ui/primitives';

const duckUrl = (() => {
  let url = '';
  return () => (url ||= duckGrid().toCanvas(6).toDataURL());
})();

export function EventsPanel({ onClose }: { onClose: () => void }) {
  const hub = useQuery({
    queryKey: qk.events,
    queryFn: () => api<EventHub>('/events'),
    refetchInterval: jitteredPollInterval(10_000),
  });
  const join = useMutation({
    mutationFn: (v: { id: string; leave: boolean }) =>
      api(`/events/${v.id}/${v.leave ? 'leave' : 'join'}`, { body: {} }),
    onSuccess: (_r, v) => {
      void hub.refetch();
      if (!v.leave)
        useUi.getState().toast({
          kind: 'success',
          title: 'Đã tham gia!',
          body: 'Hãy ở trong thị trấn khi sự kiện bắt đầu — những chú vịt sẽ xuất hiện khắp bản đồ.',
        });
    },
    onError: (err) => toastError(err, 'Không thể cập nhật đăng ký'),
  });

  return (
    <Panel icon={<CalendarDays size={18} />} eyebrow="Bảng Sự Kiện" title="Sự kiện" onClose={onClose}>
      {hub.isPending ? (
        <LoadingState />
      ) : hub.isError ? (
        <ErrorState error={hub.error} onRetry={() => void hub.refetch()} />
      ) : (
        <div className="ev-split">
          <div className="stack">
            <CurrentEvent
              hub={hub.data}
              fetchedAt={hub.dataUpdatedAt}
              onJoin={(id, leave) => join.mutate({ id, leave })}
              busy={join.isPending}
            />
            <section className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 15, marginBottom: 8 }}>Cách chơi Săn Vịt Vàng</h3>
              <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, color: 'var(--ink-2)' }}>
                {hub.data.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </section>
          </div>
          <section>
            <div className="section-title">
              <h3>Sự kiện gần đây</h3>
            </div>
            {hub.data.history.length === 0 ? (
              <EmptyState
                icon={<Trophy size={22} />}
                title="Chưa có sự kiện nào kết thúc"
                body="Người chiến thắng và kết quả các vòng trước sẽ hiển thị ở đây."
              />
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {hub.data.history.map((h) => (
                  <article key={h.id} className="card" style={{ padding: 14 }}>
                    <div className="row between">
                      <strong>{h.title}</strong>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {timeAgo(h.endedAt)} · {h.participants} người chơi
                      </span>
                    </div>
                    <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>
                      {h.winners.length ? (
                        h.winners.map((w) => (
                          <span key={w.name} className={`pill ${w.placement === 1 ? 'pill-warn' : ''}`}>
                            {['🥇', '🥈', '🥉'][w.placement - 1]} {w.name} · {w.score}
                          </span>
                        ))
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>
                          Không ai tìm thấy chú vịt nào. Đội vịt đã chiến thắng vòng này!
                        </span>
                      )}
                    </div>
                    {h.myPlacement ? (
                      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                        Bạn xếp hạng #{h.myPlacement} với {h.myScore} chú vịt.
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </Panel>
  );
}

function EventCountdown({
  serverTime,
  targetIso,
  fetchedAt,
}: {
  serverTime: string;
  targetIso: string;
  fetchedAt: number;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) tick((x) => x + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);
  const skew = fetchedAt > 0 ? Date.parse(serverTime) - fetchedAt : 0;
  const target = Date.parse(targetIso);
  const left = Math.max(0, target - (Date.now() + skew));
  const mm = Math.floor(left / 60000);
  const ss = String(Math.floor(left / 1000) % 60).padStart(2, '0');
  return (
    <>
      {mm}:{ss}
    </>
  );
}

function CurrentEvent({
  hub,
  fetchedAt,
  onJoin,
  busy,
}: {
  hub: EventHub;
  fetchedAt: number;
  onJoin: (id: string, leave: boolean) => void;
  busy: boolean;
}) {
  const ev = hub.current;
  if (!ev) {
    return (
      <section className="card">
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="Hiện không có sự kiện nào diễn ra"
          body="Sự kiện tiếp theo sẽ được tạo tự động sau vài phút. Hãy quay lại sớm nhé."
        />
      </section>
    );
  }
  const r = hub.rewards;
  const full = ev.participants >= ev.maxPlayers && !ev.joined;
  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <div className="ev-hero-card">
        <div style={{ display: 'grid', gap: 8 }}>
          <span
            className={`pill ${ev.status === 'running' ? 'pill-reward' : 'pill-primary'}`}
            style={{ justifySelf: 'start' }}
          >
            {ev.status === 'running' ? 'Đang diễn ra' : 'Đang mở đăng ký'}
          </span>
          <h3
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: 'var(--ink)',
            }}
          >
            {ev.title === 'Find the Duck' ? 'Truy tìm Vịt vàng' : ev.title}
          </h3>
          <div className="ev-stats-row">
            <div className="ev-stat-cell">
              <div className="stat-label">{ev.status === 'running' ? 'Còn lại' : 'Bắt đầu sau'}</div>
              <div className="stat-val tabular">
                <EventCountdown
                  serverTime={hub.serverTime}
                  targetIso={ev.status === 'running' ? ev.endsAt : ev.startsAt}
                  fetchedAt={fetchedAt}
                />
              </div>
            </div>
            <div className="ev-stat-cell">
              <div className="stat-label">Người chơi</div>
              <div className="stat-val">
                <Users size={18} /> {ev.participants}/{ev.maxPlayers}
              </div>
            </div>
            {ev.status === 'running' && ev.joined ? (
              <div className="ev-stat-cell">
                <div className="stat-label">Vịt của bạn</div>
                <div className="stat-val">{ev.myScore}</div>
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ display: 'grid', placeItems: 'center' }}>
          <img
            src={duckUrl()}
            alt="Biểu tượng vịt vàng"
            className="pixel"
            style={{ width: 96, height: 96, objectFit: 'contain' }}
          />
        </div>
      </div>
      <div style={{ padding: 20, display: 'grid', gap: 14 }}>
        {r ? (
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="pill pill-warn">
              🥇 <CoinIcon size={11} /> {r.placementCoin[0]} + {r.placementFame[0]} Danh tiếng
            </span>
            <span className="pill">
              🥈 <CoinIcon size={11} /> {r.placementCoin[1]}
            </span>
            <span className="pill">
              🥉 <CoinIcon size={11} /> {r.placementCoin[2]}
            </span>
            <span className="pill">
              <CoinIcon size={11} /> {r.coinPerPoint} Xu mỗi chú vịt
            </span>
            <span className="pill pill-success">
              Tất cả: <CoinIcon size={11} /> {r.participationCoin} + {r.fame} Danh tiếng
            </span>
          </div>
        ) : null}
        {ev.status === 'scheduled' ? (
          ev.joined ? (
            <div className="row between">
              <span className="muted">Bạn đã đăng ký. Hãy ở lại thị trấn khi trận đấu bắt đầu.</span>
              <Button variant="ghost" loading={busy} onClick={() => onJoin(ev.id, true)}>
                Hủy đăng ký
              </Button>
            </div>
          ) : (
            <Button
              variant="reward"
              size="lg"
              disabled={full}
              loading={busy}
              onClick={() => onJoin(ev.id, false)}
            >
              {full ? 'Phòng đã đầy' : 'Tham gia sự kiện'}
            </Button>
          )
        ) : ev.joined ? (
          <div className="callout callout-success">
            Nhanh lên! Chạy lại gần các chú vịt xuất hiện trong thị trấn để nhặt!
          </div>
        ) : (
          <div className="callout callout-info">
            Vòng này đã bắt đầu. Hãy chờ và đăng ký ở vòng tiếp theo nhé.
          </div>
        )}
      </div>
    </section>
  );
}
