import { useQuery } from '@tanstack/react-query';
import { Receipt } from 'lucide-react';
import { useState } from 'react';
import { api, num, usd } from '../../lib/api';
import { qk } from '../../lib/queries';
import { EmptyState, ErrorState, LoadingState, Panel } from '../../ui/primitives';

interface Entry {
  id: number;
  currency: 'coin' | 'fame' | 'ai_credit' | (string & {});
  amount: number;
  balance_after: number;
  reason_type: string;
  created_at: string;
}

const REASONS: Record<string, string> = {
  starter_grant: 'Quà tân thủ',
  onboarding_bonus: 'Thưởng danh sách tân thủ',
  fishing: 'Câu cá',
  delivery: 'Giao hàng',
  cafe: 'Làm thêm quán cafe',
  event_reward: 'Thưởng sự kiện',
  traffic_fine: 'Phạt vi phạm giao thông',
  shop_purchase: 'Mua sắm tại cửa hàng',
  ai_mint: 'Thưởng hệ thống',
  ai_key_allocate: 'Phân bổ phần thưởng',
  ai_key_refund: 'Hoàn trả phần thưởng',
};

export function LedgerPanel({ onClose }: { onClose: () => void }) {
  const [currency, setCurrency] = useState<'' | 'coin' | 'fame'>('');
  const ledger = useQuery({
    queryKey: qk.ledger(currency),
    queryFn: () => api<Entry[]>(`/me/ledger${currency ? `?currency=${currency}` : ''}`),
  });
  const fmt = (c: Entry['currency'], v: number) => (c === 'ai_credit' ? usd(v) : num(v));
  const currencyLabel = (c: Entry['currency']) =>
    c === 'coin' ? 'Xu' : c === 'fame' ? 'Danh tiếng' : 'Thưởng hệ thống';

  return (
    <Panel
      icon={<Receipt size={18} />}
      eyebrow="Tài Khoản"
      title="Lịch sử giao dịch"
      onClose={onClose}
      actions={
        <div className="tabs" role="tablist">
          {(
            [
              ['', 'Tất cả'],
              ['coin', 'Xu'],
              ['fame', 'Danh tiếng'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              className="tab"
              aria-selected={currency === id}
              onClick={() => setCurrency(id)}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {ledger.isPending ? (
        <LoadingState />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : ledger.data.length === 0 ? (
        <EmptyState
          icon={<Receipt size={22} />}
          title="Chưa có giao dịch nào"
          body="Mọi biến động Xu và Danh tiếng của bạn sẽ được ghi nhận minh bạch tại đây."
        />
      ) : (
        <div className="table-scroll-wrap" style={{ maxWidth: 920, margin: '0 auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Nội dung</th>
                <th>Loại tiền</th>
                <th className="num">Biến động</th>
                <th className="num">Số dư sau GD</th>
              </tr>
            </thead>
            <tbody>
              {ledger.data.map((e) => (
                <tr key={e.id}>
                  <td className="muted tabular">{new Date(e.created_at).toLocaleString('vi-VN')}</td>
                  <td>{REASONS[e.reason_type] ?? e.reason_type}</td>
                  <td>{currencyLabel(e.currency)}</td>
                  <td className={`num ${e.amount >= 0 ? 'pos' : 'neg'}`}>
                    {e.amount >= 0 ? '+' : '−'}
                    {fmt(e.currency, Math.abs(e.amount))}
                  </td>
                  <td className="num">{fmt(e.currency, e.balance_after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
