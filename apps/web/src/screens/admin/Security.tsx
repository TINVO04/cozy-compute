import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquareOff,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Unlock,
  UserX,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  api,
  num,
  type SecurityBlockItem,
  type SecurityBlockTargetType,
  type SecurityEventItem,
  type SecurityOverview,
} from '../../lib/api';
import { formatCooldownVi, jitteredPollInterval } from '../../lib/cooldown';
import { sanitizeDisplayText } from '../../lib/sanitize';
import { useUi } from '../../lib/store';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  Progress,
  Switch,
  toastError,
} from '../../ui/primitives';

type SecurityWindow = '15m' | '1h' | '24h';
type SecurityTab = 'blocks' | 'events' | 'telemetry';
type BlockFilter = 'all' | SecurityBlockTargetType;
type BlockCreateTarget = 'ip' | 'user' | 'mute';

const WINDOW_OPTIONS: readonly [SecurityWindow, string][] = [
  ['15m', '15 phút'],
  ['1h', '1 giờ'],
  ['24h', '24 giờ'],
];

const BLOCK_TYPE_LABELS: Record<SecurityBlockTargetType, string> = {
  ip: 'Chặn IP',
  user: 'Khóa tài khoản',
  lockout: 'Khóa đăng nhập',
  mute: 'Tắt chat WS',
};

const DURATION_PRESETS: readonly [number, string][] = [
  [900, '15 phút'],
  [3600, '1 giờ'],
  [86_400, '24 giờ'],
  [604_800, '7 ngày'],
];

const REASON_PRESETS = [
  'Tấn công flood / DDoS',
  'Spam chat hoặc gói tin WebSocket',
  'Dò mật khẩu / OTP trái phép',
  'Gian lận / Anti-cheat',
];

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN');
};

const whenParts = (iso: string): { time: string; date: string; full: string } => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { time: '—', date: '', full: '—' };
  return {
    time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    date: d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
    full: d.toLocaleString('vi-VN'),
  };
};

function statusBadge(status: SecurityOverview['status']) {
  if (status === 'under_attack') {
    return { cls: 'pill pill-danger', label: 'Đang chặn tấn công DDoS' };
  }
  if (status === 'elevated') {
    return { cls: 'pill pill-warn', label: 'Lưu lượng tăng cao' };
  }
  return { cls: 'pill pill-success', label: 'Bảo vệ bình thường' };
}

function severityBadge(severity: string) {
  const s = severity.toLowerCase();
  if (s === 'critical' || s === 'high')
    return { cls: 'pill pill-danger', label: s === 'critical' ? 'Nghiêm trọng' : 'Cao' };
  if (s === 'medium') return { cls: 'pill pill-warn', label: 'Trung bình' };
  return { cls: 'pill', label: 'Thấp' };
}

function formatDetailPreview(detail: unknown): string {
  if (detail === null || detail === undefined) return '—';
  if (typeof detail === 'string') return sanitizeDisplayText(detail, { maxLen: 160 }) || '—';
  try {
    return sanitizeDisplayText(JSON.stringify(detail), { maxLen: 180 }) || '—';
  } catch {
    return '—';
  }
}

function useDebounced(value: string, ms = 250): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export function SecurityPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);

  const [windowRange, setWindowRange] = useState<SecurityWindow>('1h');
  const [tab, setTab] = useState<SecurityTab>('blocks');
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Filters
  const [blockType, setBlockType] = useState<BlockFilter>('all');
  const [blockSearch, setBlockSearch] = useState('');
  const debouncedBlockSearch = useDebounced(blockSearch);

  const [eventCategory, setEventCategory] = useState('');
  const [eventSeverity, setEventSeverity] = useState('');

  // Action modals
  const [unblockTarget, setUnblockTarget] = useState<SecurityBlockItem | null>(null);
  const [createDraft, setCreateDraft] = useState<{
    targetType: BlockCreateTarget;
    target: string;
    reason: string;
  } | null>(null);

  const pollOpt = useMemo(
    () => (autoRefresh ? jitteredPollInterval(10_000, 'http:admin') : false),
    [autoRefresh],
  );

  const overview = useQuery({
    queryKey: ['admin', 'security', 'overview', windowRange],
    queryFn: () => api<SecurityOverview>(`/admin/security/overview?window=${windowRange}`),
    refetchInterval: pollOpt,
  });

  const blocks = useQuery({
    queryKey: ['admin', 'security', 'blocks', blockType, debouncedBlockSearch],
    queryFn: () =>
      api<{ items: SecurityBlockItem[] }>(
        `/admin/security/blocks?type=${blockType}&q=${encodeURIComponent(debouncedBlockSearch)}`,
      ),
    enabled: tab === 'blocks',
    refetchInterval: pollOpt,
  });

  const events = useQuery({
    queryKey: ['admin', 'security', 'events', eventCategory, eventSeverity],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '100' });
      if (eventCategory) params.set('category', eventCategory);
      if (eventSeverity) params.set('severity', eventSeverity);
      return api<{ events: SecurityEventItem[] }>(`/admin/security/events?${params.toString()}`);
    },
    enabled: tab === 'events',
    refetchInterval: pollOpt,
  });

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'security'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    ]);
  };

  const unblockMutation = useMutation({
    mutationFn: (item: SecurityBlockItem) =>
      api<{ ok: boolean; removed: boolean }>(
        `/admin/security/blocks/${encodeURIComponent(item.targetType)}/${encodeURIComponent(item.target)}`,
        { method: 'DELETE' },
      ),
    onSuccess: (res, item) => {
      toast({
        kind: 'success',
        title: res.removed ? 'Đã gỡ lệnh hạn chế' : 'Lệnh hạn chế đã hết hiệu lực',
        body: `${BLOCK_TYPE_LABELS[item.targetType]}: ${item.label || item.target}`,
      });
      setUnblockTarget(null);
      void refreshAll();
    },
    onError: (err) => toastError(err, 'Không thể gỡ lệnh hạn chế'),
  });

  const totals = overview.data?.totals;
  const activeTotalBlocks = totals
    ? totals.activeIpBlocks + totals.activeUserBlocks + totals.activeLockouts + totals.activeMutes
    : 0;
  const totalRateAndWs = totals ? totals.rateLimitHits + totals.wsDrops : 0;
  const badge = overview.data ? statusBadge(overview.data.status) : null;
  const maxBucketHits = Math.max(1, ...(overview.data?.buckets.map((b) => b.hits) ?? [1]));

  return (
    <div className="stack-lg">
      <header className="admin-head sec-head">
        <div>
          <h1>Bảo mật &amp; Chống DDoS</h1>
          <p className="muted">
            Giám sát trực tiếp giới hạn tốc độ HTTP/WebSocket, khóa brute-force, cảnh báo anti-cheat và thao
            tác chặn/gỡ nhanh.
          </p>
        </div>
        <div className="sec-head-actions">
          {badge ? (
            <span className={badge.cls} role="status" aria-live="polite">
              <ShieldCheck size={13} aria-hidden="true" /> {badge.label}
            </span>
          ) : null}
          <div className="tabs" role="tablist" aria-label="Khung thời gian thống kê">
            {WINDOW_OPTIONS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="tab"
                aria-selected={windowRange === id}
                onClick={() => setWindowRange(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <Switch checked={autoRefresh} onChange={setAutoRefresh} label="Tự làm mới 10s" />
          <Button
            size="sm"
            variant="secondary"
            disabled={overview.isFetching}
            onClick={() => void refreshAll()}
            aria-label="Làm mới dữ liệu bảo mật"
          >
            <RefreshCw
              size={14}
              style={overview.isFetching ? { animation: 'spin .7s linear infinite' } : undefined}
            />
            Làm mới
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setCreateDraft({ targetType: 'ip', target: '', reason: REASON_PRESETS[0]! })}
          >
            <Ban size={14} /> Chặn IP / Tài khoản
          </Button>
        </div>
      </header>

      {/* Live KPI Cards */}
      {overview.isPending ? (
        <LoadingState rows={2} />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <section className="kpis" aria-label="Chỉ số bảo mật trực tiếp">
          <div className="card stat">
            <div className="stat-label">Chặn Rate-Limit &amp; WS</div>
            <div className="stat-value tabular" style={{ fontSize: 24 }}>
              {num(totalRateAndWs)}
            </div>
            <div className="stat-sub">
              HTTP 429: {num(totals!.rateLimitHits)} · WS drop: {num(totals!.wsDrops)}
            </div>
          </div>
          <div className="card stat">
            <div className="stat-label">Lệnh khóa đang hiệu lực</div>
            <div className="stat-value tabular" style={{ fontSize: 24 }}>
              {num(activeTotalBlocks)}
            </div>
            <div className="stat-sub">
              {totals!.activeIpBlocks} IP · {totals!.activeUserBlocks} TK · {totals!.activeLockouts} lockout ·{' '}
              {totals!.activeMutes} mute
            </div>
          </div>
          <div className="card stat">
            <div className="stat-label">Đăng nhập / OTP thất bại</div>
            <div className="stat-value tabular" style={{ fontSize: 24 }}>
              {num(totals!.authFailures)}
            </div>
            <div className="stat-sub">{num(totals!.activeLockouts)} tài khoản/IP đang lockout</div>
          </div>
          <div className="card stat">
            <div className="stat-label">Cảnh báo Anti-Cheat</div>
            <div className="stat-value tabular" style={{ fontSize: 24 }}>
              {num(totals!.antiCheatAlerts)}
            </div>
            <div className="stat-sub">{num(totals!.openAbuseFlags)} cờ vi phạm chờ duyệt</div>
          </div>
        </section>
      )}

      {/* Operations Tabs */}
      <div className="sec-tab-bar">
        <div className="tabs" role="tablist" aria-label="Danh mục giám sát bảo mật">
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === 'blocks'}
            onClick={() => setTab('blocks')}
          >
            <Lock size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Khóa đang hiệu lực ({num(activeTotalBlocks)})
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === 'events'}
            onClick={() => setTab('events')}
          >
            <ShieldAlert size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Sự kiện bảo mật gần đây
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === 'telemetry'}
            onClick={() => setTab('telemetry')}
          >
            <Activity size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Bucket Rate-Limit &amp; Top vi phạm
          </button>
        </div>
      </div>

      {/* TAB 1: ACTIVE BLOCKS */}
      {tab === 'blocks' ? (
        <section className="stack" aria-label="Danh sách lệnh khóa đang hiệu lực">
          <div className="sec-toolbar">
            <div className="tabs" role="tablist" aria-label="Lọc loại khóa">
              {(
                [
                  ['all', 'Tất cả'],
                  ['ip', 'Chặn IP'],
                  ['user', 'Khóa TK'],
                  ['lockout', 'Lockout ĐN'],
                  ['mute', 'Tắt chat'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  className="tab"
                  aria-selected={blockType === id}
                  onClick={() => setBlockType(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="sec-search">
              <Search size={15} className="sec-search-icon" aria-hidden="true" />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Tìm IP, User ID hoặc lý do…"
                value={blockSearch}
                onChange={(e) => setBlockSearch(e.target.value)}
                aria-label="Tìm kiếm lệnh khóa theo IP, tài khoản hoặc lý do"
              />
            </div>
          </div>

          {blocks.isPending ? (
            <LoadingState rows={3} />
          ) : blocks.isError ? (
            <ErrorState error={blocks.error} onRetry={() => void blocks.refetch()} />
          ) : !blocks.data.items.length ? (
            <div className="card">
              <EmptyState
                icon={<CheckCircle2 size={22} />}
                title="Không có lệnh chặn hoặc khóa nào đang hiệu lực"
                body="Các địa chỉ IP bị chặn tự động, tài khoản bị khóa hoặc bị tắt chat sẽ hiển thị tại đây để quản trị viên gỡ nhanh bằng 1 cú nhấp."
              />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table sec-table">
                <thead>
                  <tr>
                    <th style={{ width: 112 }}>Loại</th>
                    <th style={{ width: 205 }}>Đối tượng</th>
                    <th>Lý do</th>
                    <th style={{ width: 145 }}>Nguồn tạo</th>
                    <th style={{ width: 116 }}>Còn lại</th>
                    <th className="num" style={{ width: 112 }}>
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.data.items.map((item) => {
                    const labelText = sanitizeDisplayText(item.label || item.target, { maxLen: 120 });
                    const reasonText = sanitizeDisplayText(item.reason, { maxLen: 180 }) || '—';
                    return (
                      <tr key={`${item.targetType}:${item.target}:${item.id}`}>
                        <td>
                          <span
                            className={`pill ${
                              item.targetType === 'ip' || item.targetType === 'user'
                                ? 'pill-danger'
                                : 'pill-warn'
                            }`}
                          >
                            {BLOCK_TYPE_LABELS[item.targetType] ?? item.targetType}
                          </span>
                        </td>
                        <td>
                          <div
                            className="sec-ellipsis"
                            style={{ fontWeight: 600, maxWidth: 195 }}
                            title={labelText}
                          >
                            {labelText}
                          </div>
                          {item.label && item.label !== item.target ? (
                            <div
                              className="muted sec-ellipsis"
                              style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', maxWidth: 195 }}
                              title={item.target}
                            >
                              {item.target}
                            </div>
                          ) : null}
                        </td>
                        <td className="sec-wrap-cell" title={reasonText}>
                          {reasonText}
                        </td>
                        <td>
                          <div
                            className="muted sec-ellipsis"
                            style={{ fontSize: 12, maxWidth: 135 }}
                            title={item.createdBy || 'system'}
                          >
                            {sanitizeDisplayText(item.createdBy, { maxLen: 48 }) || 'system'}
                          </div>
                          <div className="muted" style={{ fontSize: 11 }}>
                            {when(item.createdAt)}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="row" style={{ gap: 4, fontSize: 12.5 }}>
                            <Clock size={13} aria-hidden="true" />
                            <span className="tabular">
                              {item.remainingSec > 0 ? formatCooldownVi(item.remainingSec) : 'Sắp hết'}
                            </span>
                          </span>
                        </td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="sec-quick-btn"
                            onClick={() => setUnblockTarget(item)}
                            aria-label={`Gỡ khóa ${item.label || item.target}`}
                          >
                            <Unlock size={13} /> Gỡ khóa
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: SECURITY EVENTS */}
      {tab === 'events' ? (
        <section className="stack" aria-label="Nhật ký sự kiện bảo mật">
          <div className="sec-toolbar">
            <div className="row wrap" style={{ gap: 8 }}>
              <select
                className="select"
                style={{ width: 220 }}
                value={eventCategory}
                onChange={(e) => setEventCategory(e.target.value)}
                aria-label="Lọc phân loại sự kiện"
              >
                <option value="">Tất cả phân loại</option>
                <option value="rate_limit">Rate Limit (HTTP 429)</option>
                <option value="auth_lockout">Khóa đăng nhập (Lockout)</option>
                <option value="auth_failure">Đăng nhập / OTP thất bại</option>
                <option value="otp_locked">Khóa mã OTP</option>
                <option value="ws_flood">WebSocket Flood</option>
                <option value="chat_spam">Spam Chat WS</option>
                <option value="malformed_packet">Gói tin WS lỗi</option>
                <option value="anti_cheat">Anti-Cheat</option>
                <option value="block">Thao tác Chặn / Gỡ</option>
                <option value="internal_auth_fail">Lỗi xác thực nội bộ</option>
              </select>
              <select
                className="select"
                style={{ width: 165 }}
                value={eventSeverity}
                onChange={(e) => setEventSeverity(e.target.value)}
                aria-label="Lọc mức độ nghiêm trọng"
              >
                <option value="">Tất cả mức độ</option>
                <option value="critical">Nghiêm trọng</option>
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>
              Hiển thị tối đa 100 sự kiện mới nhất từ HTTP API &amp; Realtime WS.
            </span>
          </div>

          {events.isPending ? (
            <LoadingState rows={3} />
          ) : events.isError ? (
            <ErrorState error={events.error} onRetry={() => void events.refetch()} />
          ) : !events.data.events.length ? (
            <div className="card">
              <EmptyState
                icon={<ShieldCheck size={22} />}
                title="Chưa ghi nhận sự kiện bảo mật nào"
                body="Các lần vượt ngưỡng 429, khóa đăng nhập, ngắt WS chống flood hoặc thao tác chặn/gỡ của quản trị viên sẽ hiển thị tại đây."
              />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table sec-table">
                <thead>
                  <tr>
                    <th style={{ width: 84 }}>Thời gian</th>
                    <th style={{ width: 92 }}>Mức độ</th>
                    <th style={{ width: 144 }}>Sự kiện</th>
                    <th style={{ width: 132 }}>IP / Tài khoản</th>
                    <th style={{ width: 118 }}>Route / Phòng</th>
                    <th>Chi tiết</th>
                    <th className="num" style={{ width: 164 }}>
                      Xử lý nhanh
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.events.map((ev) => {
                    const sev = severityBadge(ev.severity);
                    const ts = whenParts(ev.createdAt);
                    const routeText = sanitizeDisplayText(ev.routeOrRoom || ev.bucket || '—', { maxLen: 80 });
                    const detailText = formatDetailPreview(ev.detail);
                    const userLabel = sanitizeDisplayText(ev.displayName || ev.userId, { maxLen: 64 });
                    return (
                      <tr key={ev.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 11.5 }} title={ts.full}>
                          <div className="tabular" style={{ fontWeight: 600 }}>
                            {ts.time}
                          </div>
                          {ts.date ? <div className="muted">{ts.date}</div> : null}
                        </td>
                        <td>
                          <span className={sev.cls}>{sev.label}</span>
                        </td>
                        <td>
                          <div
                            className="sec-ellipsis"
                            style={{
                              fontWeight: 600,
                              fontFamily: 'var(--font-mono)',
                              fontSize: 12,
                              maxWidth: 140,
                            }}
                            title={ev.category}
                          >
                            {ev.category}
                          </div>
                          <div
                            className="muted sec-ellipsis"
                            style={{ fontSize: 11.5, maxWidth: 140 }}
                            title={`${ev.source} · ${ev.action}`}
                          >
                            {ev.source} · {ev.action}
                          </div>
                        </td>
                        <td>
                          {ev.ip ? (
                            <div
                              className="sec-ellipsis"
                              style={{ fontFamily: 'var(--font-mono)', fontSize: 12, maxWidth: 124 }}
                              title={ev.ip}
                            >
                              {ev.ip}
                            </div>
                          ) : null}
                          {userLabel ? (
                            <div
                              className="muted sec-ellipsis"
                              style={{ fontSize: 11.5, maxWidth: 124 }}
                              title={ev.userId ? `${userLabel} (${ev.userId})` : userLabel}
                            >
                              {userLabel}
                            </div>
                          ) : !ev.ip ? (
                            <span className="muted">—</span>
                          ) : null}
                        </td>
                        <td>
                          <div
                            className="sec-ellipsis"
                            style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, maxWidth: 112 }}
                            title={routeText}
                          >
                            {routeText}
                          </div>
                        </td>
                        <td>
                          <code className="sec-detail-code" title={detailText}>
                            {detailText}
                          </code>
                        </td>
                        <td className="num">
                          <div className="sec-quick-actions">
                            {ev.ip ? (
                              <Button
                                size="sm"
                                variant="danger"
                                className="sec-quick-btn"
                                onClick={() =>
                                  setCreateDraft({
                                    targetType: 'ip',
                                    target: ev.ip!,
                                    reason: `Chặn từ sự kiện ${ev.category} (${ev.action})`,
                                  })
                                }
                              >
                                <ShieldOff size={12} /> Chặn IP
                              </Button>
                            ) : null}
                            {ev.userId ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="sec-quick-btn"
                                onClick={() =>
                                  setCreateDraft({
                                    targetType: 'user',
                                    target: ev.userId!,
                                    reason: `Khóa từ sự kiện ${ev.category} (${ev.action})`,
                                  })
                                }
                              >
                                <UserX size={12} /> Khóa TK
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: RATE-LIMIT BUCKETS & TOP OFFENDERS */}
      {tab === 'telemetry' ? (
        overview.isPending ? (
          <LoadingState rows={3} />
        ) : overview.isError ? (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        ) : (
          <section className="stack" aria-label="Thống kê bucket và nguồn vi phạm nhiều nhất">
            <div className="sec-grid-2">
              <article className="card" style={{ padding: 20 }}>
                <div className="section-title">
                  <h3>Lưu lượng bị chặn theo Bucket ({windowRange})</h3>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {overview.data.buckets.length} bucket
                  </span>
                </div>
                {overview.data.buckets.length === 0 ? (
                  <p className="muted" style={{ fontSize: 13 }}>
                    Chưa có lượt chạm ngưỡng rate-limit nào trong khung thời gian này.
                  </p>
                ) : (
                  <div className="stack" style={{ gap: 12 }}>
                    {overview.data.buckets.map((b) => (
                      <div key={b.bucket} className="stack" style={{ gap: 4 }}>
                        <div className="row between" style={{ fontSize: 12.5 }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{b.bucket}</span>
                          <strong className="tabular">{num(b.hits)} lượt</strong>
                        </div>
                        <Progress value={b.hits} max={maxBucketHits} />
                      </div>
                    ))}
                  </div>
                )}
              </article>

              <article className="card" style={{ padding: 20 }}>
                <div className="section-title">
                  <h3>Top địa chỉ IP vượt ngưỡng</h3>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {overview.data.topIps.length} IP
                  </span>
                </div>
                {overview.data.topIps.length === 0 ? (
                  <p className="muted" style={{ fontSize: 13 }}>
                    Không có địa chỉ IP nào vượt giới hạn trong khung thời gian đã chọn.
                  </p>
                ) : (
                  <div className="stack" style={{ gap: 8 }}>
                    {overview.data.topIps.map((row) => (
                      <div key={row.ip} className="sec-offender-row">
                        <div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: 13 }}>
                            {row.ip}
                          </div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {num(row.hits)} lượt vi phạm
                          </div>
                        </div>
                        <div className="row" style={{ gap: 6 }}>
                          {row.blocked ? (
                            <span className="pill pill-danger">Đang bị chặn</span>
                          ) : (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setCreateDraft({
                                  targetType: 'ip',
                                  target: row.ip,
                                  reason: `Chặn IP vượt ngưỡng (${row.hits} lượt trong ${windowRange})`,
                                })
                              }
                            >
                              <Ban size={13} /> Chặn IP
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </div>

            <article className="card" style={{ padding: 20 }}>
              <div className="section-title">
                <h3>Tài khoản có hoạt động bất thường</h3>
                <span className="muted" style={{ fontSize: 12 }}>
                  {overview.data.topUsers.length} tài khoản
                </span>
              </div>
              {overview.data.topUsers.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>
                  Chưa có tài khoản nào phát sinh cảnh báo đáng chú ý trong khung thời gian này.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="table sec-table">
                    <thead>
                      <tr>
                        <th>Người chơi</th>
                        <th className="num" style={{ width: 110 }}>
                          Lượt vi phạm
                        </th>
                        <th className="num" style={{ width: 110 }}>
                          Điểm tin cậy
                        </th>
                        <th style={{ width: 120 }}>Trạng thái</th>
                        <th className="num" style={{ width: 205 }}>
                          Hành động
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.data.topUsers.map((u) => (
                        <tr key={u.userId}>
                          <td>
                            <div
                              className="sec-ellipsis"
                              style={{ fontWeight: 600, maxWidth: 220 }}
                              title={u.displayName || u.userId}
                            >
                              {sanitizeDisplayText(u.displayName, { maxLen: 40 }) || u.userId}
                            </div>
                            <div
                              className="muted sec-ellipsis"
                              style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: 220 }}
                              title={u.userId}
                            >
                              {u.userId}
                            </div>
                          </td>
                          <td className="num tabular">{num(u.hits)}</td>
                          <td className="num tabular">{u.trustScore}</td>
                          <td>
                            <span className={`pill ${u.blocked ? 'pill-danger' : 'pill-success'}`}>
                              {u.blocked ? 'Đang bị khóa' : 'Bình thường'}
                            </span>
                          </td>
                          <td className="num">
                            <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setCreateDraft({
                                    targetType: 'mute',
                                    target: u.userId,
                                    reason: `Tắt chat do vượt ngưỡng chống spam (${u.hits} lượt)`,
                                  })
                                }
                              >
                                <MessageSquareOff size={13} /> Tắt chat
                              </Button>
                              {!u.blocked ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    setCreateDraft({
                                      targetType: 'user',
                                      target: u.userId,
                                      reason: `Tạm khóa tài khoản bất thường (${u.hits} lượt vi phạm)`,
                                    })
                                  }
                                >
                                  <UserX size={13} /> Khóa TK
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            {overview.data.policy && Object.keys(overview.data.policy).length > 0 ? (
              <article className="card" style={{ padding: 20 }}>
                <div className="section-title">
                  <h3>Cấu hình lá chắn đang kích hoạt</h3>
                </div>
                <dl className="detail-list">
                  {Object.entries(overview.data.policy).map(([k, v]) => (
                    <div key={k} className="detail-row">
                      <dt style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{k}</dt>
                      <dd style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            ) : null}
          </section>
        )
      ) : null}

      {/* Confirm 1-Click Unblock */}
      {unblockTarget ? (
        <ConfirmDialog
          title={`Gỡ ${BLOCK_TYPE_LABELS[unblockTarget.targetType].toLowerCase()}?`}
          body={`Đối tượng "${sanitizeDisplayText(unblockTarget.label || unblockTarget.target, { maxLen: 80 })}" sẽ được khôi phục quyền truy cập ngay lập tức và ghi vào nhật ký kiểm toán.`}
          confirmLabel="Xác nhận gỡ khóa"
          loading={unblockMutation.isPending}
          onConfirm={() => unblockMutation.mutate(unblockTarget)}
          onClose={() => setUnblockTarget(null)}
        />
      ) : null}

      {/* Create Block Modal */}
      {createDraft ? (
        <CreateBlockModal
          initial={createDraft}
          onClose={() => setCreateDraft(null)}
          onCreated={() => {
            setCreateDraft(null);
            setTab('blocks');
            void refreshAll();
          }}
        />
      ) : null}
    </div>
  );
}

function CreateBlockModal({
  initial,
  onClose,
  onCreated,
}: {
  initial: { targetType: BlockCreateTarget; target: string; reason: string };
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useUi((s) => s.toast);
  const [targetType, setTargetType] = useState<BlockCreateTarget>(initial.targetType);
  const [target, setTarget] = useState(initial.target);
  const [durationSec, setDurationSec] = useState<number>(3600);
  const [reason, setReason] = useState(initial.reason);
  const [kickSessions, setKickSessions] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () => {
      const cleanTarget = target.trim();
      if (!cleanTarget) {
        throw new Error('Vui lòng nhập địa chỉ IP hoặc User ID cần hạn chế.');
      }
      if (targetType === 'ip' && !/^[0-9a-fA-F:.]{3,45}$/.test(cleanTarget)) {
        throw new Error('Địa chỉ IP không hợp lệ (hỗ trợ IPv4 hoặc IPv6).');
      }
      if (!Number.isFinite(durationSec) || durationSec < 60 || durationSec > 2_592_000) {
        throw new Error('Thời lượng phải từ 60 giây (1 phút) đến 2.592.000 giây (30 ngày).');
      }
      return api<{ block: SecurityBlockItem }>('/admin/security/blocks', {
        method: 'POST',
        body: {
          targetType,
          target: cleanTarget,
          durationSec: Math.round(durationSec),
          reason: sanitizeDisplayText(reason, { maxLen: 200 }) || 'Quản trị viên áp dụng chặn bảo mật',
          kickSessions,
        },
      });
    },
    onSuccess: (res) => {
      toast({
        kind: 'success',
        title: 'Đã áp dụng lệnh chặn bảo mật',
        body: `${BLOCK_TYPE_LABELS[targetType]}: ${res.block?.target ?? target.trim()} (${formatCooldownVi(durationSec)})`,
      });
      onCreated();
    },
    onError: (err) => {
      setValidationError(err instanceof Error ? err.message : 'Không thể tạo lệnh chặn.');
      toastError(err, 'Không thể tạo lệnh chặn');
    },
  });

  return (
    <Modal
      title="Áp dụng lệnh chặn bảo mật"
      description="Lệnh chặn được đồng bộ ngay qua Redis tới cả HTTP API và Realtime WebSocket."
      onClose={onClose}
      width={540}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button variant="danger" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            <Ban size={15} /> Xác nhận chặn
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <div className="field">
          <label>Loại hạn chế</label>
          <div className="tabs" role="tablist" aria-label="Loại lệnh chặn">
            {(
              [
                ['ip', 'Chặn IP'],
                ['user', 'Khóa tài khoản'],
                ['mute', 'Tắt chat WS'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="tab"
                style={{ flex: 1 }}
                aria-selected={targetType === id}
                onClick={() => {
                  setTargetType(id);
                  setValidationError(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="sec-block-target">
            {targetType === 'ip' ? 'Địa chỉ IP (IPv4 / IPv6)' : 'User ID người chơi'}
          </label>
          <input
            id="sec-block-target"
            className="input"
            style={{ fontFamily: 'var(--font-mono)' }}
            placeholder={targetType === 'ip' ? 'Ví dụ: 203.0.113.42' : 'Ví dụ: UUID người chơi'}
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setValidationError(null);
            }}
            maxLength={128}
            autoFocus
          />
        </div>

        <div className="field">
          <label htmlFor="sec-block-duration">Thời lượng (giây)</label>
          <input
            id="sec-block-duration"
            className="input tabular"
            type="number"
            min={60}
            max={2_592_000}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
          />
          <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
            {DURATION_PRESETS.map(([secs, label]) => (
              <button
                key={secs}
                type="button"
                className={`btn btn-sm ${durationSec === secs ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setDurationSec(secs)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="sec-block-reason">Lý do (lưu vào nhật ký kiểm toán)</label>
          <input
            id="sec-block-reason"
            className="input"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do chặn…"
          />
          <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
            {REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 11.5 }}
                onClick={() => setReason(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {targetType !== 'mute' ? (
          <Switch
            checked={kickSessions}
            onChange={setKickSessions}
            label="Ngắt kết nối WebSocket & thu hồi phiên đang hoạt động ngay lập tức"
          />
        ) : null}

        {validationError ? (
          <div className="callout callout-danger" role="alert">
            {validationError}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
